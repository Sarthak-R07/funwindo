import type { PrismaClient } from "@/generated/prisma/client";
import {
  BookingStatus,
  CheckInResult,
  TicketStatus,
} from "@/generated/prisma/enums";
import prisma from "./prisma";
import { verifyTicketToken } from "./qr-token";

export interface ScanOrCheckInInput {
  tokenOrCode: string;
  staffUserId: string;
  deviceInfo?: string;
  notes?: string;
  db?: PrismaClient;
}

export interface CheckInTicketSummary {
  id: string;
  ticketCode: string;
  status: TicketStatus;
  entitlementCount: number;
  checkedInAt: string | null;
  revokedAt: string | null;
  revokeReason: string | null;
  optionName: string;
}

export interface CheckInBookingSummary {
  id: string;
  bookingReference: string;
  status: BookingStatus;
  customerName: string;
  guestCount: number;
  listing: {
    id: string;
    slug: string;
    title: string;
    venueName: string;
    startAt: string | null;
  };
}

export type ScanOrCheckInResponse =
  | {
      ok: true;
      statusCode: 200;
      status: "CHECKED_IN";
      code: "CHECKED_IN";
      message: string;
      checkedInAt: string;
      ticket: CheckInTicketSummary;
      booking: CheckInBookingSummary;
    }
  | {
      ok: false;
      statusCode: 400 | 404 | 409 | 422;
      code:
        | "EMPTY_TOKEN_OR_CODE"
        | "INVALID_SIGNATURE"
        | "TICKET_NOT_FOUND"
        | "BOOKING_NOT_CONFIRMED"
        | "ALREADY_CHECKED_IN"
        | "TICKET_INVALID";
      message: string;
      checkedInAt?: string | null;
      ticketStatus?: TicketStatus;
      bookingStatus?: BookingStatus;
      ticket?: CheckInTicketSummary;
      booking?: CheckInBookingSummary;
    };

function serializeTicketSummary(ticket: {
  id: string;
  ticketCode: string;
  status: TicketStatus;
  entitlementCount: number;
  checkedInAt: Date | null;
  revokedAt: Date | null;
  revokeReason: string | null;
  option: { name: string };
  bookingItem: { optionNameSnapshot: string };
}): CheckInTicketSummary {
  return {
    id: ticket.id,
    ticketCode: ticket.ticketCode,
    status: ticket.status,
    entitlementCount: ticket.entitlementCount,
    checkedInAt: ticket.checkedInAt ? ticket.checkedInAt.toISOString() : null,
    revokedAt: ticket.revokedAt ? ticket.revokedAt.toISOString() : null,
    revokeReason: ticket.revokeReason,
    optionName: ticket.bookingItem.optionNameSnapshot || ticket.option.name,
  };
}

function serializeBookingSummary(booking: {
  id: string;
  bookingReference: string;
  status: BookingStatus;
  customerName: string;
  guestCount: number;
  listing: {
    id: string;
    slug: string;
    title: string;
    venueName: string;
    startAt: Date | null;
  };
}): CheckInBookingSummary {
  return {
    id: booking.id,
    bookingReference: booking.bookingReference,
    status: booking.status,
    customerName: booking.customerName,
    guestCount: booking.guestCount,
    listing: {
      id: booking.listing.id,
      slug: booking.listing.slug,
      title: booking.listing.title,
      venueName: booking.listing.venueName,
      startAt: booking.listing.startAt ? booking.listing.startAt.toISOString() : null,
    },
  };
}

/**
 * Verifies an opaque QR pass token (`FW1....`) or manual ticket code (`FWT-...`)
 * inside an atomic row-locked transaction. Admits ISSUED tickets once and
 * rejects duplicates (409) or VOID/REFUNDED/CANCELLED tickets (422).
 */
export async function scanOrCheckInTicket(
  input: ScanOrCheckInInput,
): Promise<ScanOrCheckInResponse> {
  const db = input.db ?? prisma;
  const cleanInput = input.tokenOrCode.trim();
  const auditRef = cleanInput.slice(0, 160);

  if (!cleanInput) {
    return {
      ok: false,
      statusCode: 400,
      code: "EMPTY_TOKEN_OR_CODE",
      message: "QR token or ticket code is required",
    };
  }

  const isSignedToken = cleanInput.startsWith("FW1.");
  let verifiedTicketCode: string | null = null;

  if (isSignedToken) {
    const verification = verifyTicketToken(cleanInput);
    if (!verification.valid) {
      await db.checkIn.create({
        data: {
          ticketId: null,
          scannedTokenOrRef: auditRef,
          staffUserId: input.staffUserId,
          result: CheckInResult.INVALID_REJECTED,
          deviceInfo: input.deviceInfo ?? null,
          notes: input.notes ?? `Invalid QR signature: ${verification.reason}`,
        },
      });
      return {
        ok: false,
        statusCode: 422,
        code: "INVALID_SIGNATURE",
        message: "Invalid or tampered QR pass signature",
      };
    }
    verifiedTicketCode = verification.ticketCode;
  }

  return db.$transaction(async (tx) => {
    const lockedRows = isSignedToken
      ? await tx.$queryRaw<Array<{ id: string }>>`
          SELECT id
          FROM "Ticket"
          WHERE "signedToken" = ${cleanInput}
            AND "ticketCode" = ${verifiedTicketCode!}
          FOR UPDATE
        `
      : await tx.$queryRaw<Array<{ id: string }>>`
          SELECT id
          FROM "Ticket"
          WHERE UPPER("ticketCode") = UPPER(${cleanInput})
          FOR UPDATE
        `;

    if (lockedRows.length === 0) {
      await tx.checkIn.create({
        data: {
          ticketId: null,
          scannedTokenOrRef: auditRef,
          staffUserId: input.staffUserId,
          result: CheckInResult.INVALID_REJECTED,
          deviceInfo: input.deviceInfo ?? null,
          notes: input.notes ?? "Ticket not found",
        },
      });
      return {
        ok: false,
        statusCode: 404,
        code: "TICKET_NOT_FOUND",
        message: "Pass not found in system",
      };
    }

    const ticket = await tx.ticket.findUniqueOrThrow({
      where: { id: lockedRows[0].id },
      include: {
        option: {
          select: { name: true },
        },
        bookingItem: {
          select: { optionNameSnapshot: true },
        },
        booking: {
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
          },
        },
      },
    });

    const ticketSummary = serializeTicketSummary(ticket);
    const bookingSummary = serializeBookingSummary(ticket.booking);

    if (ticket.booking.status !== BookingStatus.CONFIRMED) {
      await tx.checkIn.create({
        data: {
          ticketId: ticket.id,
          scannedTokenOrRef: auditRef,
          staffUserId: input.staffUserId,
          result: CheckInResult.INVALID_REJECTED,
          deviceInfo: input.deviceInfo ?? null,
          notes:
            input.notes ??
            `Booking ${ticket.booking.bookingReference} is ${ticket.booking.status}`,
        },
      });
      return {
        ok: false,
        statusCode: 422,
        code: "BOOKING_NOT_CONFIRMED",
        message: `Cannot admit pass: booking is ${ticket.booking.status}`,
        ticketStatus: ticket.status,
        bookingStatus: ticket.booking.status,
        ticket: ticketSummary,
        booking: bookingSummary,
      };
    }

    if (ticket.status === TicketStatus.ISSUED) {
      const checkedInAt = new Date();
      const updated = await tx.ticket.update({
        where: { id: ticket.id },
        data: {
          status: TicketStatus.CHECKED_IN,
          checkedInAt,
        },
      });

      await tx.checkIn.create({
        data: {
          ticketId: ticket.id,
          scannedTokenOrRef: auditRef,
          staffUserId: input.staffUserId,
          result: CheckInResult.SUCCESS,
          deviceInfo: input.deviceInfo ?? null,
          notes: input.notes ?? null,
        },
      });

      return {
        ok: true,
        statusCode: 200,
        status: "CHECKED_IN",
        code: "CHECKED_IN",
        message: `Admitted ${ticket.booking.customerName} (${ticketSummary.optionName}, Admits ${ticket.entitlementCount})`,
        checkedInAt: checkedInAt.toISOString(),
        ticket: {
          ...ticketSummary,
          status: updated.status,
          checkedInAt: checkedInAt.toISOString(),
        },
        booking: bookingSummary,
      };
    }

    if (ticket.status === TicketStatus.CHECKED_IN) {
      await tx.checkIn.create({
        data: {
          ticketId: ticket.id,
          scannedTokenOrRef: auditRef,
          staffUserId: input.staffUserId,
          result: CheckInResult.DUPLICATE_REJECTED,
          deviceInfo: input.deviceInfo ?? null,
          notes: input.notes ?? "Duplicate gate scan rejected",
        },
      });

      return {
        ok: false,
        statusCode: 409,
        code: "ALREADY_CHECKED_IN",
        message: "Pass has already been checked in",
        checkedInAt: ticket.checkedInAt ? ticket.checkedInAt.toISOString() : null,
        ticketStatus: ticket.status,
        bookingStatus: ticket.booking.status,
        ticket: ticketSummary,
        booking: bookingSummary,
      };
    }

    // VOID | CANCELLED | REFUNDED
    await tx.checkIn.create({
      data: {
        ticketId: ticket.id,
        scannedTokenOrRef: auditRef,
        staffUserId: input.staffUserId,
        result: CheckInResult.INVALID_REJECTED,
        deviceInfo: input.deviceInfo ?? null,
        notes: input.notes ?? `Rejected ticket in ${ticket.status} state`,
      },
    });

    return {
      ok: false,
      statusCode: 422,
      code: "TICKET_INVALID",
      message: `Pass is ${ticket.status} and cannot be admitted`,
      ticketStatus: ticket.status,
      bookingStatus: ticket.booking.status,
      ticket: ticketSummary,
      booking: bookingSummary,
    };
  });
}

export interface ManualBookingLookupResult {
  found: boolean;
  booking: {
    id: string;
    bookingReference: string;
    status: BookingStatus;
    customerName: string;
    customerPhoneLast4: string;
    guestCount: number;
    confirmedAt: string | null;
    listing: {
      id: string;
      slug: string;
      title: string;
      venueName: string;
      startAt: string | null;
    };
  } | null;
  tickets: CheckInTicketSummary[];
}

/**
 * Looks up a booking and all its ticket states by human-readable booking reference
 * for manual gate staff fallback when camera QR scanning fails.
 */
export async function lookupBookingForManualCheckIn(
  bookingReference: string,
  options?: { db?: PrismaClient; staffUserId?: string; recordAudit?: boolean },
): Promise<ManualBookingLookupResult> {
  const db = options?.db ?? prisma;
  const cleanRef = bookingReference.trim().toUpperCase();
  if (!cleanRef) {
    return { found: false, booking: null, tickets: [] };
  }

  const booking = await db.booking.findUnique({
    where: { bookingReference: cleanRef },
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
      tickets: {
        orderBy: { createdAt: "asc" },
        include: {
          option: { select: { name: true } },
          bookingItem: { select: { optionNameSnapshot: true } },
        },
      },
    },
  });

  if (!booking) {
    return { found: false, booking: null, tickets: [] };
  }

  if (options?.recordAudit && options.staffUserId) {
    await db.checkIn.create({
      data: {
        ticketId: booking.tickets[0]?.id ?? null,
        scannedTokenOrRef: cleanRef,
        staffUserId: options.staffUserId,
        result: CheckInResult.MANUAL_LOOKUP,
        notes: `Manual booking reference lookup (${booking.tickets.length} ticket(s))`,
      },
    });
  }

  return {
    found: true,
    booking: {
      id: booking.id,
      bookingReference: booking.bookingReference,
      status: booking.status,
      customerName: booking.customerName,
      customerPhoneLast4: booking.customerPhone.slice(-4),
      guestCount: booking.guestCount,
      confirmedAt: booking.confirmedAt
        ? booking.confirmedAt.toISOString()
        : null,
      listing: {
        id: booking.listing.id,
        slug: booking.listing.slug,
        title: booking.listing.title,
        venueName: booking.listing.venueName,
        startAt: booking.listing.startAt
          ? booking.listing.startAt.toISOString()
          : null,
      },
    },
    tickets: booking.tickets.map(serializeTicketSummary),
  };
}
