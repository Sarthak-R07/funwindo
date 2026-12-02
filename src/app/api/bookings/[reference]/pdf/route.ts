import { NextResponse } from "next/server";
import { BookingStatus } from "@/generated/prisma/enums";
import {
  extractBookingAccessToken,
  handleApiError,
  rateLimitExceededResponse,
} from "@/lib/api-helpers";
import { isShowcasePreviewMode } from "@/lib/env";
import prisma from "@/lib/prisma";
import { verifyAccessToken } from "@/lib/qr-token";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { generateShowcasePdf } from "@/lib/showcase-server";
import { generateBookingTicketsPdf } from "@/lib/ticket-pdf";

export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  context: { params: Promise<{ reference: string }> },
) {
  const ip = getClientIp(request);
  const rateLimit = checkRateLimit({
    key: `booking_pdf:${ip}`,
    limit: 30,
    windowMs: 60_000,
  });
  if (!rateLimit.allowed) {
    return rateLimitExceededResponse(rateLimit);
  }

  try {
    const { reference } = await context.params;
    const cleanRef = reference?.trim().toUpperCase();
    const rawToken = extractBookingAccessToken(request);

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
      const pdfBytes = await generateShowcasePdf(cleanRef, rawToken);
      if (!pdfBytes) {
        return NextResponse.json(
          {
            ok: false,
            code: "FORBIDDEN",
            error: "Valid booking access token is required",
          },
          { status: 403 },
        );
      }
      const safeFileName = `FunWindo-${cleanRef.replace(/[^A-Z0-9-]/gi, "")}.pdf`;
      return new NextResponse(Buffer.from(pdfBytes), {
        status: 200,
        headers: {
          "Content-Type": "application/pdf",
          "Content-Disposition": `attachment; filename="${safeFileName}"`,
          "Cache-Control": "private, no-store",
        },
      });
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
          error: "PDF passes are available only after payment confirmation",
        },
        { status: 409 },
      );
    }

    const pdfBuffer = await generateBookingTicketsPdf({
      bookingId: booking.id,
    });

    return new NextResponse(new Uint8Array(pdfBuffer), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="FunWindo-${booking.bookingReference}.pdf"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    return handleApiError(error, "api/bookings/[reference]/pdf");
  }
}
