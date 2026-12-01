import { Prisma, type PrismaClient } from "@/generated/prisma/client";
import {
  BookingStatus,
  PaymentStatus,
  RefundStatus,
  TicketStatus,
} from "@/generated/prisma/enums";
import { escapeCsvCell } from "./api-helpers";
import { writeAuditLog } from "./audit";
import { BookingServiceError } from "./booking-service";
import { getPaymentProviderForGateway, type PaymentProvider } from "./payments";
import prisma from "./prisma";

export interface ProcessAdminRefundInput {
  bookingId?: string;
  bookingReference?: string;
  paymentId?: string;
  amountPaise?: number;
  reason: string;
  restockInventory?: boolean;
  actorUserId: string;
  ipAddress?: string | null;
  db?: PrismaClient;
  paymentProvider?: PaymentProvider;
}

export interface ProcessAdminRefundResult {
  ok: true;
  refund: {
    id: string;
    bookingId: string;
    bookingReference: string;
    paymentId: string;
    gatewayRefundId: string | null;
    amountPaise: number;
    reason: string;
    status: RefundStatus;
    processedAt: string | null;
    createdAt: string;
  };
  bookingStatus: BookingStatus;
  paymentStatus: PaymentStatus;
  refundedTicketsCount: number;
  restockedInventory: boolean;
}

/**
 * Processes an authenticated admin/finance refund via the payment gateway,
 * atomically marks Booking & Payment REFUNDED, voids/marks Tickets REFUNDED,
 * optionally restocks ListingOption.soldCount, and records an AuditLog entry.
 */
export async function processAdminRefund(
  input: ProcessAdminRefundInput,
): Promise<ProcessAdminRefundResult> {
  const db = input.db ?? prisma;
  const cleanReason = input.reason.trim();
  if (cleanReason.length < 3) {
    throw new BookingServiceError(
      400,
      "INVALID_REFUND_REASON",
      "Refund reason must be at least 3 characters",
    );
  }

  if (!input.bookingId && !input.bookingReference && !input.paymentId) {
    throw new BookingServiceError(
      400,
      "MISSING_REFUND_TARGET",
      "bookingId, bookingReference, or paymentId is required",
    );
  }

  let booking;
  if (input.paymentId) {
    const paymentRow = await db.payment.findUnique({
      where: { id: input.paymentId },
      select: { bookingId: true },
    });
    if (!paymentRow) {
      throw new BookingServiceError(
        404,
        "PAYMENT_NOT_FOUND",
        "Payment record not found",
      );
    }
    booking = await db.booking.findUnique({
      where: { id: paymentRow.bookingId },
      include: {
        payments: { orderBy: { createdAt: "desc" } },
        items: true,
        refunds: true,
      },
    });
  } else {
    booking = await db.booking.findUnique({
      where: input.bookingId
        ? { id: input.bookingId }
        : { bookingReference: input.bookingReference!.trim().toUpperCase() },
      include: {
        payments: { orderBy: { createdAt: "desc" } },
        items: true,
        refunds: true,
      },
    });
  }

  if (!booking) {
    throw new BookingServiceError(404, "BOOKING_NOT_FOUND", "Booking not found");
  }

  if (booking.status === BookingStatus.REFUNDED) {
    throw new BookingServiceError(
      409,
      "ALREADY_REFUNDED",
      `Booking ${booking.bookingReference} is already refunded`,
    );
  }

  if (booking.status !== BookingStatus.CONFIRMED) {
    throw new BookingServiceError(
      409,
      "BOOKING_NOT_REFUNDABLE",
      `Cannot refund booking in ${booking.status} state`,
    );
  }

  const targetPayment = input.paymentId
    ? booking.payments.find((p) => p.id === input.paymentId)
    : booking.payments.find((p) => p.status === PaymentStatus.CAPTURED);

  if (!targetPayment || targetPayment.status !== PaymentStatus.CAPTURED) {
    throw new BookingServiceError(
      409,
      "NO_CAPTURED_PAYMENT",
      "No captured payment is eligible for refund on this booking",
    );
  }

  if (!targetPayment.gatewayPaymentId) {
    throw new BookingServiceError(
      409,
      "MISSING_GATEWAY_PAYMENT_ID",
      "Captured payment is missing a gateway payment reference",
    );
  }

  const existingRefund = booking.refunds.find(
    (r) =>
      r.paymentId === targetPayment.id &&
      (r.status === RefundStatus.PROCESSED || r.status === RefundStatus.PENDING),
  );
  if (existingRefund) {
    throw new BookingServiceError(
      409,
      "REFUND_ALREADY_EXISTS",
      "A refund has already been processed or initiated for this payment",
    );
  }

  const refundAmountPaise = input.amountPaise ?? targetPayment.amountPaise;
  if (
    !Number.isInteger(refundAmountPaise) ||
    refundAmountPaise <= 0 ||
    refundAmountPaise > targetPayment.amountPaise
  ) {
    throw new BookingServiceError(
      400,
      "INVALID_REFUND_AMOUNT",
      "Refund amount must be a positive integer paise value not exceeding captured amount",
    );
  }

  const provider =
    input.paymentProvider ?? getPaymentProviderForGateway(targetPayment.gateway);
  const gatewayResult = await provider.createRefund({
    gatewayPaymentId: targetPayment.gatewayPaymentId,
    amountPaise: refundAmountPaise,
    reason: cleanReason,
    receipt: booking.bookingReference,
    notes: {
      bookingId: booking.id,
      bookingReference: booking.bookingReference,
      initiatedByUserId: input.actorUserId,
    },
  });

  const restockInventory = input.restockInventory !== false;
  const now = new Date();

  return db.$transaction(async (tx) => {
    const lockedBookings = await tx.$queryRaw<
      Array<{ id: string; status: BookingStatus }>
    >`
      SELECT id, status
      FROM "Booking"
      WHERE id = ${booking.id}
      FOR UPDATE
    `;
    const lockedPayments = await tx.$queryRaw<
      Array<{ id: string; status: PaymentStatus }>
    >`
      SELECT id, status
      FROM "Payment"
      WHERE id = ${targetPayment.id}
      FOR UPDATE
    `;

    if (
      lockedBookings[0]?.status !== BookingStatus.CONFIRMED ||
      lockedPayments[0]?.status !== PaymentStatus.CAPTURED
    ) {
      throw new BookingServiceError(
        409,
        "REFUND_STATE_CONFLICT",
        "Booking or payment state changed concurrently during refund",
      );
    }

    if (gatewayResult.status === "FAILED") {
      const failedRefund = await tx.refund.create({
        data: {
          bookingId: booking.id,
          paymentId: targetPayment.id,
          gatewayRefundId: gatewayResult.gatewayRefundId,
          amountPaise: refundAmountPaise,
          reason: cleanReason,
          status: RefundStatus.FAILED,
          initiatedByUserId: input.actorUserId,
        },
      });
      await writeAuditLog(tx, {
        actorUserId: input.actorUserId,
        entityType: "Booking",
        entityId: booking.id,
        action: "REFUND_FAILED",
        beforeJson: {
          bookingStatus: booking.status,
          paymentStatus: targetPayment.status,
        },
        afterJson: {
          refundId: failedRefund.id,
          amountPaise: refundAmountPaise,
          reason: cleanReason,
        },
        ipAddress: input.ipAddress ?? null,
      });
      throw new BookingServiceError(
        502,
        "GATEWAY_REFUND_FAILED",
        "Payment gateway declined or failed the refund request",
      );
    }

    const refundStatus =
      gatewayResult.status === "PROCESSED"
        ? RefundStatus.PROCESSED
        : RefundStatus.PENDING;

    const createdRefund = await tx.refund.create({
      data: {
        bookingId: booking.id,
        paymentId: targetPayment.id,
        gatewayRefundId: gatewayResult.gatewayRefundId,
        amountPaise: refundAmountPaise,
        reason: cleanReason,
        status: refundStatus,
        initiatedByUserId: input.actorUserId,
        processedAt: refundStatus === RefundStatus.PROCESSED ? now : null,
      },
    });

    await tx.payment.update({
      where: { id: targetPayment.id },
      data: { status: PaymentStatus.REFUNDED },
    });

    await tx.booking.update({
      where: { id: booking.id },
      data: { status: BookingStatus.REFUNDED },
    });

    const updatedTickets = await tx.ticket.updateMany({
      where: {
        bookingId: booking.id,
        status: {
          in: [TicketStatus.ISSUED, TicketStatus.CHECKED_IN],
        },
      },
      data: {
        status: TicketStatus.REFUNDED,
        revokedAt: now,
        revokeReason: cleanReason,
      },
    });

    if (restockInventory && booking.items.length > 0) {
      const optionIds = Array.from(
        new Set(booking.items.map((item) => item.optionId)),
      ).sort();
      const lockedOptions = await tx.$queryRaw<
        Array<{ id: string; soldCount: number }>
      >`
        SELECT id, "soldCount"
        FROM "ListingOption"
        WHERE id IN (${Prisma.join(optionIds)})
        ORDER BY id ASC
        FOR UPDATE
      `;
      const soldById = new Map(
        lockedOptions.map((row) => [row.id, row.soldCount]),
      );

      for (const item of booking.items) {
        const currentSold = soldById.get(item.optionId) ?? 0;
        const nextSold = Math.max(0, currentSold - item.quantity);
        soldById.set(item.optionId, nextSold);
        await tx.listingOption.update({
          where: { id: item.optionId },
          data: { soldCount: nextSold },
        });
      }
    }

    await writeAuditLog(tx, {
      actorUserId: input.actorUserId,
      entityType: "Booking",
      entityId: booking.id,
      action: "REFUND_PROCESSED",
      beforeJson: {
        bookingReference: booking.bookingReference,
        bookingStatus: booking.status,
        paymentStatus: targetPayment.status,
        totalPaise: booking.totalPaise,
      },
      afterJson: {
        refundId: createdRefund.id,
        gatewayRefundId: createdRefund.gatewayRefundId,
        amountPaise: refundAmountPaise,
        bookingStatus: BookingStatus.REFUNDED,
        paymentStatus: PaymentStatus.REFUNDED,
        refundedTicketsCount: updatedTickets.count,
        restockedInventory: restockInventory,
        reason: cleanReason,
      },
      ipAddress: input.ipAddress ?? null,
    });

    return {
      ok: true,
      refund: {
        id: createdRefund.id,
        bookingId: booking.id,
        bookingReference: booking.bookingReference,
        paymentId: targetPayment.id,
        gatewayRefundId: createdRefund.gatewayRefundId,
        amountPaise: createdRefund.amountPaise,
        reason: createdRefund.reason,
        status: createdRefund.status,
        processedAt: createdRefund.processedAt?.toISOString() ?? null,
        createdAt: createdRefund.createdAt.toISOString(),
      },
      bookingStatus: BookingStatus.REFUNDED,
      paymentStatus: PaymentStatus.REFUNDED,
      refundedTicketsCount: updatedTickets.count,
      restockedInventory: restockInventory,
    };
  });
}

export interface CommissionReportRow {
  listingId: string;
  listingSlug: string;
  listingTitle: string;
  organizerId: string;
  organizerBrandName: string;
  organizerLegalName: string;
  confirmedBookingsCount: number;
  refundedBookingsCount: number;
  ticketsSoldCount: number;
  gmvPaise: number;
  subtotalPaise: number;
  feePaise: number;
  taxPaise: number;
  commissionPaise: number;
  gatewayFeeEstPaise: number;
  refundedPaise: number;
  organizerPayablePaise: number;
}

export interface CommissionReportTotals {
  confirmedBookingsCount: number;
  refundedBookingsCount: number;
  ticketsSoldCount: number;
  gmvPaise: number;
  subtotalPaise: number;
  feePaise: number;
  taxPaise: number;
  commissionPaise: number;
  gatewayFeeEstPaise: number;
  refundedPaise: number;
  organizerPayablePaise: number;
}

export interface CommissionReportResult {
  rows: CommissionReportRow[];
  totals: CommissionReportTotals;
}

/**
 * Aggregates event-wise & organizer-wise commission reconciliation.
 * Refunded bookings are tracked in refundedBookingsCount/refundedPaise and
 * strictly excluded from GMV, commission, and net organizerPayablePaise.
 */
export async function buildCommissionReport(filters?: {
  listingId?: string;
  organizerId?: string;
  from?: Date;
  to?: Date;
  db?: PrismaClient;
}): Promise<CommissionReportResult> {
  const db = filters?.db ?? prisma;
  const where: Prisma.BookingWhereInput = {
    status: { in: [BookingStatus.CONFIRMED, BookingStatus.REFUNDED] },
  };

  if (filters?.listingId) {
    where.listingId = filters.listingId;
  }
  if (filters?.organizerId) {
    where.organizerId = filters.organizerId;
  }
  if (filters?.from || filters?.to) {
    where.createdAt = {
      ...(filters.from ? { gte: filters.from } : {}),
      ...(filters.to ? { lte: filters.to } : {}),
    };
  }

  const bookings = await db.booking.findMany({
    where,
    include: {
      listing: {
        select: { id: true, slug: true, title: true },
      },
      organizer: {
        select: { id: true, brandName: true, legalName: true },
      },
      items: {
        select: { quantity: true },
      },
      refunds: {
        where: {
          status: { in: [RefundStatus.PROCESSED, RefundStatus.PENDING] },
        },
        select: { amountPaise: true },
      },
    },
    orderBy: { createdAt: "desc" },
  });

  const groupMap = new Map<string, CommissionReportRow>();

  for (const booking of bookings) {
    const key = `${booking.listingId}::${booking.organizerId}`;
    let row = groupMap.get(key);
    if (!row) {
      row = {
        listingId: booking.listing.id,
        listingSlug: booking.listing.slug,
        listingTitle: booking.listing.title,
        organizerId: booking.organizer.id,
        organizerBrandName: booking.organizer.brandName,
        organizerLegalName: booking.organizer.legalName,
        confirmedBookingsCount: 0,
        refundedBookingsCount: 0,
        ticketsSoldCount: 0,
        gmvPaise: 0,
        subtotalPaise: 0,
        feePaise: 0,
        taxPaise: 0,
        commissionPaise: 0,
        gatewayFeeEstPaise: 0,
        refundedPaise: 0,
        organizerPayablePaise: 0,
      };
      groupMap.set(key, row);
    }

    if (booking.status === BookingStatus.CONFIRMED) {
      const qty = booking.items.reduce((sum, i) => sum + i.quantity, 0);
      row.confirmedBookingsCount += 1;
      row.ticketsSoldCount += qty;
      row.gmvPaise += booking.totalPaise;
      row.subtotalPaise += booking.subtotalPaise;
      row.feePaise += booking.feePaise;
      row.taxPaise += booking.taxPaise;
      row.commissionPaise += booking.commissionPaise;
      row.gatewayFeeEstPaise += booking.gatewayFeeEstPaise;
      row.organizerPayablePaise += booking.organizerPayablePaise;
    } else if (booking.status === BookingStatus.REFUNDED) {
      const refundSum =
        booking.refunds.length > 0
          ? booking.refunds.reduce((sum, r) => sum + r.amountPaise, 0)
          : booking.totalPaise;
      row.refundedBookingsCount += 1;
      row.refundedPaise += refundSum;
    }
  }

  const rows = Array.from(groupMap.values()).sort(
    (a, b) => b.gmvPaise - a.gmvPaise,
  );

  const totals = rows.reduce<CommissionReportTotals>(
    (acc, row) => ({
      confirmedBookingsCount:
        acc.confirmedBookingsCount + row.confirmedBookingsCount,
      refundedBookingsCount:
        acc.refundedBookingsCount + row.refundedBookingsCount,
      ticketsSoldCount: acc.ticketsSoldCount + row.ticketsSoldCount,
      gmvPaise: acc.gmvPaise + row.gmvPaise,
      subtotalPaise: acc.subtotalPaise + row.subtotalPaise,
      feePaise: acc.feePaise + row.feePaise,
      taxPaise: acc.taxPaise + row.taxPaise,
      commissionPaise: acc.commissionPaise + row.commissionPaise,
      gatewayFeeEstPaise: acc.gatewayFeeEstPaise + row.gatewayFeeEstPaise,
      refundedPaise: acc.refundedPaise + row.refundedPaise,
      organizerPayablePaise:
        acc.organizerPayablePaise + row.organizerPayablePaise,
    }),
    {
      confirmedBookingsCount: 0,
      refundedBookingsCount: 0,
      ticketsSoldCount: 0,
      gmvPaise: 0,
      subtotalPaise: 0,
      feePaise: 0,
      taxPaise: 0,
      commissionPaise: 0,
      gatewayFeeEstPaise: 0,
      refundedPaise: 0,
      organizerPayablePaise: 0,
    },
  );

  return { rows, totals };
}

function paiseToRupeesString(paise: number): string {
  return (paise / 100).toFixed(2);
}

export function commissionReportToCsv(report: CommissionReportResult): string {
  const headers = [
    "Listing ID",
    "Listing Slug",
    "Event Title",
    "Organizer ID",
    "Organizer Brand",
    "Organizer Legal Name",
    "Confirmed Bookings",
    "Refunded Bookings",
    "Tickets Sold",
    "GMV (INR)",
    "Ticket Subtotal (INR)",
    "Convenience Fee (INR)",
    "Tax / GST (INR)",
    "FunWindo Commission (INR)",
    "Gateway Fee Est (INR)",
    "Refunds (INR)",
    "Net Organizer Payable (INR)",
  ];

  const lines = [headers.map(escapeCsvCell).join(",")];

  for (const row of report.rows) {
    lines.push(
      [
        row.listingId,
        row.listingSlug,
        row.listingTitle,
        row.organizerId,
        row.organizerBrandName,
        row.organizerLegalName,
        row.confirmedBookingsCount,
        row.refundedBookingsCount,
        row.ticketsSoldCount,
        paiseToRupeesString(row.gmvPaise),
        paiseToRupeesString(row.subtotalPaise),
        paiseToRupeesString(row.feePaise),
        paiseToRupeesString(row.taxPaise),
        paiseToRupeesString(row.commissionPaise),
        paiseToRupeesString(row.gatewayFeeEstPaise),
        paiseToRupeesString(row.refundedPaise),
        paiseToRupeesString(row.organizerPayablePaise),
      ]
        .map(escapeCsvCell)
        .join(","),
    );
  }

  lines.push(
    [
      "TOTAL",
      "",
      "All Filtered Listings",
      "",
      "",
      "",
      report.totals.confirmedBookingsCount,
      report.totals.refundedBookingsCount,
      report.totals.ticketsSoldCount,
      paiseToRupeesString(report.totals.gmvPaise),
      paiseToRupeesString(report.totals.subtotalPaise),
      paiseToRupeesString(report.totals.feePaise),
      paiseToRupeesString(report.totals.taxPaise),
      paiseToRupeesString(report.totals.commissionPaise),
      paiseToRupeesString(report.totals.gatewayFeeEstPaise),
      paiseToRupeesString(report.totals.refundedPaise),
      paiseToRupeesString(report.totals.organizerPayablePaise),
    ]
      .map(escapeCsvCell)
      .join(","),
  );

  return lines.join("\r\n");
}
