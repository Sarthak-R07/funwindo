import { NextResponse } from "next/server";
import QRCode from "qrcode";
import { BookingStatus, TicketStatus } from "@/generated/prisma/enums";
import {
  extractBookingAccessToken,
  handleApiError,
  maskEmail,
  maskPhone,
  rateLimitExceededResponse,
} from "@/lib/api-helpers";
import { releaseExpiredReservations } from "@/lib/availability";
import { getEnv, isShowcasePreviewMode } from "@/lib/env";
import { buildWhatsAppFallbackUrl } from "@/lib/notifications";
import prisma from "@/lib/prisma";
import { verifyAccessToken } from "@/lib/qr-token";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { getShowcaseConfirmationData } from "@/lib/showcase-server";

export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  context: { params: Promise<{ reference: string }> },
) {
  const ip = getClientIp(request);
  const rateLimit = checkRateLimit({
    key: `booking_lookup:${ip}`,
    limit: 60,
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
      const showcase = await getShowcaseConfirmationData(cleanRef, rawToken);
      if (!showcase) {
        return NextResponse.json(
          {
            ok: false,
            code: "FORBIDDEN",
            error: "Valid booking access token is required",
          },
          { status: 403 },
        );
      }
      return NextResponse.json({
        ok: true,
        booking: showcase.booking,
      });
    }

    await releaseExpiredReservations(prisma);

    const booking = await prisma.booking.findUnique({
      where: { bookingReference: cleanRef },
      include: {
        listing: {
          select: {
            id: true,
            slug: true,
            title: true,
            subtitle: true,
            venueName: true,
            locality: true,
            city: true,
            fullAddress: true,
            mapUrl: true,
            posterUrl: true,
            startAt: true,
            endAt: true,
            rules: true,
            policies: true,
          },
        },
        organizer: {
          select: {
            id: true,
            brandName: true,
            contactName: true,
            contactEmail: true,
            contactPhone: true,
          },
        },
        items: {
          orderBy: { createdAt: "asc" },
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
          take: 1,
          select: {
            gateway: true,
            gatewayOrderId: true,
            gatewayPaymentId: true,
            amountPaise: true,
            currency: true,
            status: true,
            verifiedAt: true,
          },
        },
        tickets: {
          orderBy: { createdAt: "asc" },
          include: {
            option: {
              select: {
                name: true,
                validityNote: true,
              },
            },
            bookingItem: {
              select: {
                optionNameSnapshot: true,
              },
            },
          },
        },
        notifications: {
          orderBy: { createdAt: "desc" },
          take: 10,
          select: {
            id: true,
            channel: true,
            templateKey: true,
            status: true,
            providerRef: true,
            errorMessage: true,
            createdAt: true,
          },
        },
      },
    });

    if (!booking) {
      return NextResponse.json(
        {
          ok: false,
          code: "BOOKING_NOT_FOUND",
          error: "Booking not found",
        },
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

    const isConfirmed = booking.status === BookingStatus.CONFIRMED;
    const tickets = isConfirmed
      ? await Promise.all(
          booking.tickets.map(async (ticket) => {
            const canRenderQr =
              ticket.status === TicketStatus.ISSUED ||
              ticket.status === TicketStatus.CHECKED_IN;
            const qrDataUrl = canRenderQr
              ? await QRCode.toDataURL(ticket.signedToken, {
                  width: 280,
                  margin: 1,
                  errorCorrectionLevel: "M",
                  color: {
                    dark: "#090F24",
                    light: "#FFFFFF",
                  },
                })
              : null;

            return {
              id: ticket.id,
              ticketCode: ticket.ticketCode,
              optionName:
                ticket.bookingItem.optionNameSnapshot || ticket.option.name,
              validityNote: ticket.option.validityNote,
              entitlementCount: ticket.entitlementCount,
              status: ticket.status,
              checkedInAt: ticket.checkedInAt?.toISOString() ?? null,
              qrDataUrl,
            };
          }),
        )
      : [];

    const env = getEnv();
    const supportWhatsappUrl = buildWhatsAppFallbackUrl(
      env.whatsappSupportNumber,
      `Hi FunWindo Support, I need help with booking ${booking.bookingReference} for ${booking.listing.title}.`,
    );

    const latestPayment = booking.payments[0] ?? null;

    return NextResponse.json({
      ok: true,
      booking: {
        id: booking.id,
        bookingReference: booking.bookingReference,
        bookingType: booking.bookingType,
        status: booking.status,
        customerName: booking.customerName,
        customerEmailMasked: maskEmail(booking.customerEmail),
        customerPhoneMasked: maskPhone(booking.customerPhone),
        customerOptInWhatsApp: booking.customerOptInWhatsApp,
        guestCount: booking.guestCount,
        subtotalPaise: booking.subtotalPaise,
        feePaise: booking.feePaise,
        taxPaise: booking.taxPaise,
        discountPaise: booking.discountPaise,
        totalPaise: booking.totalPaise,
        expiresAt: booking.expiresAt.toISOString(),
        confirmedAt: booking.confirmedAt?.toISOString() ?? null,
        createdAt: booking.createdAt.toISOString(),
        listing: {
          ...booking.listing,
          startAt: booking.listing.startAt?.toISOString() ?? null,
          endAt: booking.listing.endAt?.toISOString() ?? null,
        },
        organizer: booking.organizer,
        items: booking.items,
        payment: latestPayment
          ? {
              ...latestPayment,
              verifiedAt: latestPayment.verifiedAt?.toISOString() ?? null,
            }
          : null,
        tickets,
        notifications: booking.notifications.map((n) => ({
          id: n.id,
          channel: n.channel,
          templateKey: n.templateKey,
          status: n.status,
          errorMessage: n.errorMessage,
          createdAt: n.createdAt.toISOString(),
        })),
        pdfDownloadUrl: isConfirmed
          ? `/api/bookings/${encodeURIComponent(booking.bookingReference)}/pdf?token=${encodeURIComponent(rawToken)}`
          : null,
        supportWhatsappUrl,
      },
    });
  } catch (error) {
    return handleApiError(error, "api/bookings/[reference]");
  }
}
