import { NextResponse } from "next/server";
import { BookingStatus } from "@/generated/prisma/enums";
import {
  extractBookingAccessToken,
  handleApiError,
  rateLimitExceededResponse,
} from "@/lib/api-helpers";
import { isShowcasePreviewMode } from "@/lib/env";
import { sendBookingConfirmationNotifications } from "@/lib/notifications";
import prisma from "@/lib/prisma";
import { verifyAccessToken } from "@/lib/qr-token";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

export async function POST(
  request: Request,
  context: { params: Promise<{ reference: string }> },
) {
  const { reference } = await context.params;
  const cleanRef = reference?.trim().toUpperCase() ?? "";
  const ip = getClientIp(request);

  const rateLimit = checkRateLimit({
    key: `booking_resend:${ip}:${cleanRef}`,
    limit: 5,
    windowMs: 60_000,
  });
  if (!rateLimit.allowed) {
    return rateLimitExceededResponse(
      rateLimit,
      "Notification resend limit reached. Please wait a minute before trying again.",
    );
  }

  try {
    let bodyToken: string | null = null;
    const rawText = await request.text();
    if (rawText.trim()) {
      try {
        const parsed = JSON.parse(rawText) as { token?: unknown };
        if (typeof parsed.token === "string") {
          bodyToken = parsed.token;
        }
      } catch {
        return NextResponse.json(
          {
            ok: false,
            code: "INVALID_JSON",
            error: "Request body must be valid JSON",
          },
          { status: 400 },
        );
      }
    }

    const rawToken = extractBookingAccessToken(request, bodyToken);
    if (!cleanRef || !rawToken) {
      return NextResponse.json(
        {
          ok: false,
          code: "FORBIDDEN",
          error: "Valid booking access token is required",
        },
        { status: 403 },
      );
    }

    if (isShowcasePreviewMode()) {
      return NextResponse.json(
        {
          ok: true,
          mode: "showcase",
          message: "Preview passes re-verified for display.",
        },
        { status: 200 },
      );
    }

    const booking = await prisma.booking.findUnique({
      where: { bookingReference: cleanRef },
      select: {
        id: true,
        bookingReference: true,
        accessTokenHash: true,
        status: true,
      },
    });

    if (!booking) {
      return NextResponse.json(
        { ok: false, code: "BOOKING_NOT_FOUND", error: "Booking not found" },
        { status: 404 },
      );
    }

    if (!verifyAccessToken(rawToken, booking.accessTokenHash)) {
      return NextResponse.json(
        {
          ok: false,
          code: "FORBIDDEN",
          error: "Invalid confirmation access token",
        },
        { status: 403 },
      );
    }

    if (booking.status !== BookingStatus.CONFIRMED) {
      return NextResponse.json(
        {
          ok: false,
          code: "BOOKING_NOT_CONFIRMED",
          error: "Notifications can only be resent for confirmed bookings",
        },
        { status: 409 },
      );
    }

    const dispatchResult = await sendBookingConfirmationNotifications({
      bookingId: booking.id,
      accessToken: rawToken,
      templateKey: "BOOKING_RESEND",
    });

    const notifications = await prisma.notificationLog.findMany({
      where: { bookingId: booking.id },
      orderBy: { createdAt: "desc" },
      take: 10,
      select: {
        id: true,
        channel: true,
        templateKey: true,
        status: true,
        errorMessage: true,
        createdAt: true,
      },
    });

    return NextResponse.json({
      ok: true,
      bookingReference: booking.bookingReference,
      dispatch: dispatchResult
        ? {
            emailStatus: dispatchResult.email.status,
            whatsappStatus: dispatchResult.whatsapp.status,
            whatsappFallbackUrl: dispatchResult.whatsapp.fallbackUrl ?? null,
          }
        : null,
      notifications: notifications.map((n) => ({
        ...n,
        createdAt: n.createdAt.toISOString(),
      })),
    });
  } catch (error) {
    return handleApiError(error, "api/bookings/[reference]/resend");
  }
}
