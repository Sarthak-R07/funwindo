import { NextResponse } from "next/server";
import { z } from "zod";
import { Prisma } from "@/generated/prisma/client";
import { BookingStatus } from "@/generated/prisma/enums";
import { handleApiError, parseJsonBody } from "@/lib/api-helpers";
import { writeAuditLog } from "@/lib/audit";
import { requirePermission } from "@/lib/auth";
import { releaseExpiredReservations } from "@/lib/availability";
import { sendBookingConfirmationNotifications } from "@/lib/notifications";
import prisma from "@/lib/prisma";
import { createConfirmationAccessToken, hashAccessToken } from "@/lib/qr-token";
import { getClientIp } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    await requirePermission("bookings:view", request);
    await releaseExpiredReservations(prisma);

    const url = new URL(request.url);
    const params = url.searchParams;

    const bookingReference = params.get("bookingReference")?.trim();
    const customerEmail = params.get("customerEmail")?.trim();
    const customerPhone = params.get("customerPhone")?.trim();
    const listingId = params.get("listingId")?.trim();
    const gatewayPaymentId = params.get("gatewayPaymentId")?.trim();
    const statusParam = params.get("status")?.trim();
    const q = params.get("q")?.trim();
    const limitRaw = Number.parseInt(params.get("limit") ?? "50", 10);
    const offsetRaw = Number.parseInt(params.get("offset") ?? "0", 10);
    const limit = Number.isFinite(limitRaw)
      ? Math.min(Math.max(limitRaw, 1), 200)
      : 50;
    const offset = Number.isFinite(offsetRaw) ? Math.max(offsetRaw, 0) : 0;

    const where: Prisma.BookingWhereInput = {};
    if (bookingReference) {
      where.bookingReference = {
        contains: bookingReference,
        mode: "insensitive",
      };
    }
    if (customerEmail) {
      where.customerEmail = { contains: customerEmail, mode: "insensitive" };
    }
    if (customerPhone) {
      where.customerPhone = { contains: customerPhone };
    }
    if (listingId) {
      where.listingId = listingId;
    }
    if (gatewayPaymentId) {
      where.payments = {
        some: {
          OR: [
            { gatewayPaymentId: { contains: gatewayPaymentId, mode: "insensitive" } },
            { gatewayOrderId: { contains: gatewayPaymentId, mode: "insensitive" } },
          ],
        },
      };
    }
    if (
      statusParam &&
      Object.values(BookingStatus).includes(statusParam as BookingStatus)
    ) {
      where.status = statusParam as BookingStatus;
    }
    if (q) {
      where.OR = [
        { bookingReference: { contains: q, mode: "insensitive" } },
        { customerName: { contains: q, mode: "insensitive" } },
        { customerEmail: { contains: q, mode: "insensitive" } },
        { customerPhone: { contains: q } },
        {
          payments: {
            some: {
              OR: [
                { gatewayPaymentId: { contains: q, mode: "insensitive" } },
                { gatewayOrderId: { contains: q, mode: "insensitive" } },
              ],
            },
          },
        },
      ];
    }

    const [total, bookings] = await Promise.all([
      prisma.booking.count({ where }),
      prisma.booking.findMany({
        where,
        orderBy: { createdAt: "desc" },
        take: limit,
        skip: offset,
        include: {
          listing: {
            select: {
              id: true,
              slug: true,
              title: true,
              venueName: true,
              startAt: true,
            },
          },
          organizer: {
            select: { id: true, brandName: true },
          },
          items: {
            select: {
              id: true,
              optionId: true,
              optionNameSnapshot: true,
              unitPricePaise: true,
              unitFeePaise: true,
              unitTaxPaise: true,
              quantity: true,
              lineTotalPaise: true,
            },
          },
          payments: {
            orderBy: { createdAt: "desc" },
            select: {
              id: true,
              gateway: true,
              gatewayOrderId: true,
              gatewayPaymentId: true,
              amountPaise: true,
              currency: true,
              status: true,
              failureReason: true,
              verifiedAt: true,
              createdAt: true,
            },
          },
          tickets: {
            orderBy: { createdAt: "asc" },
            select: {
              id: true,
              ticketCode: true,
              optionId: true,
              entitlementCount: true,
              status: true,
              checkedInAt: true,
              revokedAt: true,
              revokeReason: true,
              createdAt: true,
            },
          },
          refunds: {
            orderBy: { createdAt: "desc" },
            select: {
              id: true,
              gatewayRefundId: true,
              amountPaise: true,
              reason: true,
              status: true,
              processedAt: true,
              createdAt: true,
            },
          },
          notifications: {
            orderBy: { createdAt: "desc" },
            take: 6,
            select: {
              id: true,
              channel: true,
              templateKey: true,
              status: true,
              errorMessage: true,
              createdAt: true,
            },
          },
        },
      }),
    ]);

    return NextResponse.json({
      ok: true,
      total,
      limit,
      offset,
      bookings: bookings.map((b) => ({
        id: b.id,
        bookingReference: b.bookingReference,
        bookingType: b.bookingType,
        status: b.status,
        customerName: b.customerName,
        customerEmail: b.customerEmail,
        customerPhone: b.customerPhone,
        customerOptInWhatsApp: b.customerOptInWhatsApp,
        guestCount: b.guestCount,
        subtotalPaise: b.subtotalPaise,
        feePaise: b.feePaise,
        taxPaise: b.taxPaise,
        discountPaise: b.discountPaise,
        totalPaise: b.totalPaise,
        commissionRateBps: b.commissionRateBps,
        commissionPaise: b.commissionPaise,
        gatewayFeeEstPaise: b.gatewayFeeEstPaise,
        organizerPayablePaise: b.organizerPayablePaise,
        sourceCampaign: b.sourceCampaign,
        expiresAt: b.expiresAt.toISOString(),
        confirmedAt: b.confirmedAt?.toISOString() ?? null,
        createdAt: b.createdAt.toISOString(),
        listing: {
          ...b.listing,
          startAt: b.listing.startAt?.toISOString() ?? null,
        },
        organizer: b.organizer,
        items: b.items,
        payments: b.payments.map((p) => ({
          ...p,
          verifiedAt: p.verifiedAt?.toISOString() ?? null,
          createdAt: p.createdAt.toISOString(),
        })),
        tickets: b.tickets.map((t) => ({
          ...t,
          checkedInAt: t.checkedInAt?.toISOString() ?? null,
          revokedAt: t.revokedAt?.toISOString() ?? null,
          createdAt: t.createdAt.toISOString(),
        })),
        refunds: b.refunds.map((r) => ({
          ...r,
          processedAt: r.processedAt?.toISOString() ?? null,
          createdAt: r.createdAt.toISOString(),
        })),
        notifications: b.notifications.map((n) => ({
          ...n,
          createdAt: n.createdAt.toISOString(),
        })),
      })),
    });
  } catch (error) {
    return handleApiError(error, "api/admin/bookings");
  }
}

const adminResendSchema = z.object({
  bookingId: z.string().trim().min(1).optional(),
  bookingReference: z.string().trim().min(1).optional(),
  rotateAccessToken: z.boolean().optional().default(false),
});

export async function POST(request: Request) {
  try {
    const actor = await requirePermission("bookings:resend", request);
    const parsedJson = await parseJsonBody(request);
    if (!parsedJson.ok) {
      return parsedJson.response;
    }

    const input = adminResendSchema.parse(parsedJson.data);
    if (!input.bookingId && !input.bookingReference) {
      return NextResponse.json(
        {
          ok: false,
          code: "VALIDATION_ERROR",
          error: "bookingId or bookingReference is required",
        },
        { status: 400 },
      );
    }

    const booking = await prisma.booking.findUnique({
      where: input.bookingId
        ? { id: input.bookingId }
        : { bookingReference: input.bookingReference!.trim().toUpperCase() },
      select: {
        id: true,
        bookingReference: true,
        status: true,
      },
    });

    if (!booking) {
      return NextResponse.json(
        { ok: false, code: "BOOKING_NOT_FOUND", error: "Booking not found" },
        { status: 404 },
      );
    }

    if (booking.status !== BookingStatus.CONFIRMED) {
      return NextResponse.json(
        {
          ok: false,
          code: "BOOKING_NOT_CONFIRMED",
          error: "Cannot resend tickets for non-confirmed booking",
        },
        { status: 409 },
      );
    }

    let freshAccessToken: string | undefined;
    if (input.rotateAccessToken) {
      freshAccessToken = createConfirmationAccessToken();
      await prisma.booking.update({
        where: { id: booking.id },
        data: { accessTokenHash: hashAccessToken(freshAccessToken) },
      });
    }

    const dispatch = await sendBookingConfirmationNotifications({
      bookingId: booking.id,
      accessToken: freshAccessToken,
      templateKey: "ADMIN_RESEND",
    });

    await writeAuditLog(prisma, {
      actorUserId: actor.id,
      entityType: "Booking",
      entityId: booking.id,
      action: "BOOKING_NOTIFICATION_RESENT",
      afterJson: {
        bookingReference: booking.bookingReference,
        rotatedAccessToken: input.rotateAccessToken,
        emailStatus: dispatch?.email.status ?? null,
        whatsappStatus: dispatch?.whatsapp.status ?? null,
      },
      ipAddress: getClientIp(request),
    });

    return NextResponse.json({
      ok: true,
      bookingReference: booking.bookingReference,
      dispatch,
    });
  } catch (error) {
    return handleApiError(error, "api/admin/bookings");
  }
}
