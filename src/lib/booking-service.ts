import crypto from "node:crypto";
import { z } from "zod";
import { Prisma, type PrismaClient } from "@/generated/prisma/client";
import {
  AuthorizationStatus,
  BookingStatus,
  ListingStatus,
  PaymentGateway,
  PaymentStatus,
  ReservationStatus,
  TicketStatus,
} from "@/generated/prisma/enums";
import {
  computeOptionAvailability,
  getActiveReservedQuantities,
  releaseExpiredReservations,
} from "./availability";
import { getEnv } from "./env";
import { sendBookingConfirmationNotifications } from "./notifications";
import {
  getPaymentProvider,
  getPaymentProviderForGateway,
  type PaymentProvider,
} from "./payments";
import {
  calculateCommissionBreakdown,
  calculateOrderTotals,
  type OrderTotalsResult,
} from "./pricing";
import prisma from "./prisma";
import {
  createConfirmationAccessToken,
  generateBookingReference,
  generateTicketCode,
  hashAccessToken,
  signTicketToken,
  verifyAccessToken,
} from "./qr-token";

export class BookingServiceError extends Error {
  readonly statusCode: number;
  readonly code: string;
  readonly details?: unknown;

  constructor(
    statusCode: number,
    code: string,
    message: string,
    details?: unknown,
  ) {
    super(message);
    this.name = "BookingServiceError";
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

export interface BookingServiceOptions {
  db?: PrismaClient;
  paymentProvider?: PaymentProvider;
}

const INDIAN_MOBILE_REGEX = /^(?:\+91[\s-]?)?[6-9]\d{9}$/;

export const checkoutItemSchema = z.object({
  optionId: z.string().trim().min(1, "optionId is required").max(80),
  quantity: z
    .number()
    .int("Quantity must be an integer")
    .min(1, "Quantity must be at least 1")
    .max(25, "Quantity cannot exceed 25 per line item"),
});

export const sourceCampaignSchema = z
  .object({
    utmSource: z.string().trim().max(120).optional(),
    utmMedium: z.string().trim().max(120).optional(),
    utmCampaign: z.string().trim().max(120).optional(),
    utmContent: z.string().trim().max(120).optional(),
    utmTerm: z.string().trim().max(120).optional(),
    utm_source: z.string().trim().max(120).optional(),
    utm_medium: z.string().trim().max(120).optional(),
    utm_campaign: z.string().trim().max(120).optional(),
    referrer: z.string().trim().max(300).optional(),
    landingPath: z.string().trim().max(200).optional(),
  })
  .optional();

export const createOrderInputSchema = z.object({
  listingId: z.string().trim().min(1, "listingId is required").max(80),
  items: z
    .array(checkoutItemSchema)
    .min(1, "Select at least one ticket tier")
    .max(20, "Too many line items"),
  customerName: z
    .string()
    .trim()
    .min(2, "Enter customer full name (min 2 characters)")
    .max(100, "Name must be 100 characters or fewer"),
  customerPhone: z
    .string()
    .trim()
    .regex(
      INDIAN_MOBILE_REGEX,
      "Enter a valid 10-digit Indian mobile number starting with 6-9",
    ),
  customerEmail: z
    .string()
    .trim()
    .email("Enter a valid email address")
    .max(150)
    .transform((email) => email.toLowerCase()),
  customerOptInWhatsApp: z.boolean().optional().default(false),
  termsAccepted: z
    .boolean()
    .refine(
      (accepted) => accepted === true,
      "Please accept the Terms & Conditions and Cancellation Policy",
    ),
  checkInDate: z.string().datetime().optional(),
  checkOutDate: z.string().datetime().optional(),
  slotTime: z.string().trim().max(64).optional(),
  sourceCampaign: sourceCampaignSchema,
});

export type CreateOrderInput = z.input<typeof createOrderInputSchema>;

export interface CreateOrderResult {
  bookingId: string;
  bookingReference: string;
  accessToken: string;
  gateway: PaymentGateway;
  sandboxMode: boolean;
  gatewayOrderId: string;
  amountPaise: number;
  currency: string;
  keyId: string | null;
  expiresAt: string;
  totals: OrderTotalsResult;
  listing: {
    id: string;
    slug: string;
    title: string;
    venueName: string;
    locality: string | null;
    city: string;
    startAt: string | null;
  };
  customer: {
    name: string;
    email: string;
    phone: string;
  };
}

export interface ConfirmPaymentInput {
  gateway?: PaymentGateway;
  gatewayOrderId: string;
  gatewayPaymentId: string;
  gatewaySignature: string;
  accessToken?: string;
  rawMeta?: Record<string, unknown>;
}

export interface ConfirmPaymentResult {
  ok: true;
  alreadyConfirmed: boolean;
  bookingId: string;
  bookingReference: string;
  accessToken: string | null;
  ticketsCount: number;
}

export interface FailPaymentInput {
  gatewayOrderId: string;
  gatewayPaymentId?: string;
  reason?: string;
}

export interface FailPaymentResult {
  ok: boolean;
  idempotent: boolean;
  alreadyConfirmed?: boolean;
  bookingReference: string;
  status: BookingStatus;
}

export interface HandleWebhookInput {
  rawBody: string;
  signature: string | null | undefined;
  gateway: PaymentGateway;
  eventIdHeader?: string | null;
}

export interface HandleWebhookResult {
  ok: true;
  idempotent: boolean;
  eventId: string;
  eventType: string;
  resultNote: string;
}

function normalizePhone10Digits(rawPhone: string): string {
  const digits = rawPhone.replace(/\D/g, "");
  return digits.slice(-10);
}

function extractEntitlementCount(metadata: unknown): number {
  if (
    typeof metadata === "object" &&
    metadata !== null &&
    "entitlementCount" in metadata
  ) {
    const raw = (metadata as { entitlementCount?: unknown }).entitlementCount;
    if (typeof raw === "number" && Number.isInteger(raw) && raw > 0) {
      return Math.min(raw, 50);
    }
  }
  return 1;
}

function sanitizeSourceCampaign(
  raw: z.infer<typeof sourceCampaignSchema>,
): Prisma.InputJsonValue {
  if (!raw) {
    return {};
  }
  const clean: Record<string, string> = {};
  const entries: Array<[string, string | undefined]> = [
    ["utmSource", raw.utmSource ?? raw.utm_source],
    ["utmMedium", raw.utmMedium ?? raw.utm_medium],
    ["utmCampaign", raw.utmCampaign ?? raw.utm_campaign],
    ["utmContent", raw.utmContent],
    ["utmTerm", raw.utmTerm],
    ["referrer", raw.referrer],
    ["landingPath", raw.landingPath],
  ];
  for (const [k, v] of entries) {
    if (v) {
      clean[k] = v;
    }
  }
  return clean;
}

function isPrismaUniqueViolation(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: unknown }).code === "P2002"
  );
}

/**
 * Validates checkout inputs, atomically locks ListingOption rows in a DB
 * transaction, prevents overselling, computes server-side pricing/commission,
 * reserves inventory for TTL, and creates a gateway order.
 */
export async function createPendingOrder(
  rawInput: CreateOrderInput,
  options?: BookingServiceOptions,
): Promise<CreateOrderResult> {
  const parsedResult = createOrderInputSchema.safeParse(rawInput);
  if (!parsedResult.success) {
    throw new BookingServiceError(
      400,
      "VALIDATION_ERROR",
      parsedResult.error.issues[0]?.message ?? "Invalid checkout payload",
      parsedResult.error.flatten(),
    );
  }

  const parsed = parsedResult.data;
  const db = options?.db ?? prisma;
  const provider = options?.paymentProvider ?? getPaymentProvider();
  const env = getEnv();

  // Merge duplicate optionIds so per-order max & inventory limits cannot be bypassed
  const requestedQtyByOption = new Map<string, number>();
  for (const item of parsed.items) {
    requestedQtyByOption.set(
      item.optionId,
      (requestedQtyByOption.get(item.optionId) ?? 0) + item.quantity,
    );
  }
  const sortedOptionIds = Array.from(requestedQtyByOption.keys()).sort();

  const now = new Date();
  const expiresAt = new Date(
    now.getTime() + env.reservationTtlMinutes * 60_000,
  );
  const bookingReference = generateBookingReference();
  const accessToken = createConfirmationAccessToken();
  const accessTokenHash = hashAccessToken(accessToken);
  const normalizedPhone = normalizePhone10Digits(parsed.customerPhone);
  const placeholderGatewayOrderId = `pending_${bookingReference}_${crypto.randomBytes(6).toString("hex")}`;

  const txResult = await db.$transaction(async (tx) => {
    await releaseExpiredReservations(tx, now);

    // Deterministic row-level lock order prevents cross-request deadlocks
    const lockedRows = await tx.$queryRaw<
      Array<{ id: string; totalInventory: number; soldCount: number }>
    >`
      SELECT id, "totalInventory", "soldCount"
      FROM "ListingOption"
      WHERE id IN (${Prisma.join(sortedOptionIds)})
      ORDER BY id ASC
      FOR UPDATE
    `;

    if (lockedRows.length !== sortedOptionIds.length) {
      throw new BookingServiceError(
        404,
        "OPTION_NOT_FOUND",
        "One or more selected ticket tiers could not be found",
      );
    }

    const lockedMap = new Map(lockedRows.map((row) => [row.id, row]));

    const listing = await tx.listing.findUnique({
      where: { id: parsed.listingId },
      include: {
        organizer: true,
        options: {
          where: { id: { in: sortedOptionIds } },
        },
      },
    });

    if (!listing) {
      throw new BookingServiceError(
        404,
        "LISTING_NOT_FOUND",
        "Event listing not found",
      );
    }

    if (listing.status !== ListingStatus.PUBLISHED) {
      throw new BookingServiceError(
        409,
        "LISTING_NOT_BOOKABLE",
        "This event is not currently open for booking",
      );
    }

    if (listing.endAt && now > listing.endAt) {
      throw new BookingServiceError(
        409,
        "EVENT_CLOSED",
        "Booking for this event has closed",
      );
    }

    if (
      !listing.organizer.isActive ||
      listing.organizer.authorizationStatus !== AuthorizationStatus.AUTHORIZED
    ) {
      throw new BookingServiceError(
        409,
        "ORGANIZER_UNAVAILABLE",
        "Bookings for this organizer are temporarily unavailable",
      );
    }

    if (listing.options.length !== sortedOptionIds.length) {
      throw new BookingServiceError(
        400,
        "OPTION_LISTING_MISMATCH",
        "Selected ticket tiers do not belong to the requested event",
      );
    }

    const optionById = new Map(listing.options.map((opt) => [opt.id, opt]));
    const activeReservedByOption = await getActiveReservedQuantities(
      tx,
      sortedOptionIds,
      now,
    );

    const pricingInputs: Array<{
      optionId: string;
      optionName: string;
      unitPricePaise: number;
      unitFeePaise: number;
      taxRateBps: number;
      quantity: number;
    }> = [];

    let guestCount = 0;

    for (const optionId of sortedOptionIds) {
      const option = optionById.get(optionId)!;
      const locked = lockedMap.get(optionId)!;
      const quantity = requestedQtyByOption.get(optionId)!;
      const activeReserved = activeReservedByOption.get(optionId) ?? 0;

      if (!option.isActive) {
        throw new BookingServiceError(
          409,
          "OPTION_INACTIVE",
          `${option.name} is no longer available`,
        );
      }

      if (option.saleStartAt && now < option.saleStartAt) {
        throw new BookingServiceError(
          409,
          "SALE_NOT_STARTED",
          `${option.name} is coming soon and not on sale yet`,
        );
      }

      if (option.saleEndAt && now > option.saleEndAt) {
        throw new BookingServiceError(
          409,
          "SALE_ENDED",
          `Sales for ${option.name} have closed`,
        );
      }

      if (quantity < option.minPerOrder || quantity > option.maxPerOrder) {
        throw new BookingServiceError(
          400,
          "INVALID_QUANTITY",
          `${option.name} requires between ${option.minPerOrder} and ${option.maxPerOrder} passes per order`,
        );
      }

      const availability = computeOptionAvailability(
        {
          id: option.id,
          pricePaise: option.pricePaise,
          totalInventory: locked.totalInventory,
          soldCount: locked.soldCount,
          saleStartAt: option.saleStartAt,
          saleEndAt: option.saleEndAt,
          isActive: option.isActive,
          minPerOrder: option.minPerOrder,
          maxPerOrder: option.maxPerOrder,
        },
        activeReserved,
        now,
      );

      if (!availability.canPurchase || availability.remainingInventory < quantity) {
        throw new BookingServiceError(
          409,
          "INSUFFICIENT_INVENTORY",
          `Only ${availability.remainingInventory} pass(es) remaining for ${option.name}`,
          {
            optionId: option.id,
            optionName: option.name,
            remainingInventory: availability.remainingInventory,
            requestedQuantity: quantity,
          },
        );
      }

      const entitlement = extractEntitlementCount(option.metadata);
      guestCount += quantity * entitlement;

      pricingInputs.push({
        optionId: option.id,
        optionName: option.name,
        unitPricePaise: option.pricePaise,
        unitFeePaise: option.feePaise,
        taxRateBps: option.taxRateBps,
        quantity,
      });
    }

    const totals = calculateOrderTotals({ items: pricingInputs });
    const commission = calculateCommissionBreakdown({
      subtotalPaise: totals.subtotalPaise,
      feePaise: totals.feePaise,
      taxPaise: totals.taxPaise,
      discountPaise: totals.discountPaise,
      totalPaise: totals.totalPaise,
      ticketCount: totals.totalQuantity,
      commissionType: listing.organizer.commissionType,
      commissionValue: listing.organizer.commissionValue,
      listingCommissionOverrideBps: listing.commissionOverrideBps,
    });

    const booking = await tx.booking.create({
      data: {
        bookingReference,
        accessTokenHash,
        bookingType: listing.bookingType,
        listingId: listing.id,
        organizerId: listing.organizerId,
        customerName: parsed.customerName,
        customerEmail: parsed.customerEmail,
        customerPhone: normalizedPhone,
        customerOptInWhatsApp: parsed.customerOptInWhatsApp,
        checkInDate: parsed.checkInDate ? new Date(parsed.checkInDate) : null,
        checkOutDate: parsed.checkOutDate
          ? new Date(parsed.checkOutDate)
          : null,
        slotTime: parsed.slotTime ?? null,
        guestCount: Math.max(1, guestCount),
        subtotalPaise: totals.subtotalPaise,
        feePaise: totals.feePaise,
        taxPaise: totals.taxPaise,
        discountPaise: totals.discountPaise,
        totalPaise: totals.totalPaise,
        commissionRateBps: commission.commissionRateBps,
        commissionPaise: commission.commissionPaise,
        gatewayFeeEstPaise: commission.gatewayFeeEstPaise,
        organizerPayablePaise: commission.organizerPayablePaise,
        status: BookingStatus.PENDING_PAYMENT,
        sourceCampaign: sanitizeSourceCampaign(parsed.sourceCampaign),
        termsAcceptedAt: now,
        expiresAt,
        items: {
          create: totals.items.map((line) => ({
            optionId: line.optionId,
            optionNameSnapshot: line.optionName,
            unitPricePaise: line.unitPricePaise,
            unitFeePaise: line.unitFeePaise,
            unitTaxPaise: line.unitTaxPaise,
            quantity: line.quantity,
            lineTotalPaise: line.lineTotalPaise,
          })),
        },
        reservations: {
          create: totals.items.map((line) => ({
            optionId: line.optionId,
            quantity: line.quantity,
            expiresAt,
            status: ReservationStatus.ACTIVE,
          })),
        },
      },
    });

    const payment = await tx.payment.create({
      data: {
        bookingId: booking.id,
        gateway: provider.gatewayName,
        gatewayOrderId: placeholderGatewayOrderId,
        amountPaise: totals.totalPaise,
        currency: "INR",
        status: PaymentStatus.CREATED,
      },
    });

    return {
      booking,
      payment,
      totals,
      listing: {
        id: listing.id,
        slug: listing.slug,
        title: listing.title,
        venueName: listing.venueName,
        locality: listing.locality,
        city: listing.city,
        startAt: listing.startAt ? listing.startAt.toISOString() : null,
      },
    };
  });

  // Create real gateway order outside DB row locks, with compensating release on failure
  let gatewayOrder;
  try {
    gatewayOrder = await provider.createOrder({
      amountPaise: txResult.totals.totalPaise,
      currency: "INR",
      receipt: txResult.booking.bookingReference,
      notes: {
        bookingId: txResult.booking.id,
        bookingReference: txResult.booking.bookingReference,
        listingId: txResult.listing.id,
        listingSlug: txResult.listing.slug,
      },
    });
  } catch (error) {
    await db.$transaction(async (tx) => {
      await tx.payment.update({
        where: { id: txResult.payment.id },
        data: {
          status: PaymentStatus.FAILED,
          failureReason:
            error instanceof Error
              ? error.message
              : "Gateway order creation failed",
        },
      });
      await tx.booking.update({
        where: { id: txResult.booking.id },
        data: { status: BookingStatus.FAILED },
      });
      await tx.inventoryReservation.updateMany({
        where: {
          bookingId: txResult.booking.id,
          status: ReservationStatus.ACTIVE,
        },
        data: { status: ReservationStatus.RELEASED },
      });
    });

    throw new BookingServiceError(
      502,
      "GATEWAY_ORDER_FAILED",
      "Unable to initialize payment gateway order. Please try again.",
    );
  }

  await db.payment.update({
    where: { id: txResult.payment.id },
    data: {
      gateway: gatewayOrder.gateway,
      gatewayOrderId: gatewayOrder.gatewayOrderId,
      rawMeta: (gatewayOrder.rawMeta ?? {}) as Prisma.InputJsonValue,
    },
  });

  return {
    bookingId: txResult.booking.id,
    bookingReference: txResult.booking.bookingReference,
    accessToken,
    gateway: gatewayOrder.gateway,
    sandboxMode: gatewayOrder.gateway === PaymentGateway.SANDBOX,
    gatewayOrderId: gatewayOrder.gatewayOrderId,
    amountPaise: txResult.totals.totalPaise,
    currency: gatewayOrder.currency,
    keyId:
      gatewayOrder.gateway === PaymentGateway.RAZORPAY ? env.razorpayKeyId : null,
    expiresAt: expiresAt.toISOString(),
    totals: txResult.totals,
    listing: txResult.listing,
    customer: {
      name: txResult.booking.customerName,
      email: txResult.booking.customerEmail,
      phone: txResult.booking.customerPhone,
    },
  };
}

interface FinalizeCapturedPaymentParams {
  db: PrismaClient;
  gatewayOrderId: string;
  gatewayPaymentId: string;
  gatewaySignature: string | null;
  expectedGateway?: PaymentGateway;
  accessToken?: string;
  rawMeta?: Record<string, unknown>;
}

async function finalizeCapturedPaymentInDb(
  params: FinalizeCapturedPaymentParams,
): Promise<ConfirmPaymentResult> {
  const { db } = params;
  const now = new Date();

  const txOutcome = await db.$transaction(async (tx) => {
    const paymentRows = await tx.$queryRaw<
      Array<{
        id: string;
        bookingId: string;
        gateway: PaymentGateway;
        amountPaise: number;
        status: PaymentStatus;
      }>
    >`
      SELECT id, "bookingId", gateway, "amountPaise", status
      FROM "Payment"
      WHERE "gatewayOrderId" = ${params.gatewayOrderId}
      FOR UPDATE
    `;

    if (paymentRows.length === 0) {
      throw new BookingServiceError(
        404,
        "PAYMENT_ORDER_NOT_FOUND",
        "Payment order not found",
      );
    }

    const lockedPayment = paymentRows[0];

    if (
      params.expectedGateway &&
      lockedPayment.gateway !== params.expectedGateway
    ) {
      throw new BookingServiceError(
        400,
        "GATEWAY_MISMATCH",
        "Payment gateway does not match order gateway",
      );
    }

    await tx.$queryRaw`
      SELECT id, status
      FROM "Booking"
      WHERE id = ${lockedPayment.bookingId}
      FOR UPDATE
    `;

    const booking = await tx.booking.findUnique({
      where: { id: lockedPayment.bookingId },
      include: {
        items: {
          include: {
            option: {
              select: {
                id: true,
                name: true,
                metadata: true,
              },
            },
          },
        },
        tickets: {
          select: { id: true },
        },
      },
    });

    if (!booking) {
      throw new BookingServiceError(
        404,
        "BOOKING_NOT_FOUND",
        "Associated booking not found",
      );
    }

    const verifiedToken =
      params.accessToken &&
      verifyAccessToken(params.accessToken, booking.accessTokenHash)
        ? params.accessToken
        : null;

    if (
      lockedPayment.status === PaymentStatus.CAPTURED &&
      booking.status === BookingStatus.CONFIRMED
    ) {
      return {
        alreadyConfirmed: true,
        bookingId: booking.id,
        bookingReference: booking.bookingReference,
        accessToken: verifiedToken,
        ticketsCount: booking.tickets.length,
      };
    }

    if (
      booking.status === BookingStatus.CANCELLED ||
      booking.status === BookingStatus.REFUNDED
    ) {
      throw new BookingServiceError(
        409,
        "BOOKING_NOT_CONFIRMABLE",
        `Cannot confirm a booking in ${booking.status} state`,
      );
    }

    const optionIds = Array.from(
      new Set(booking.items.map((item) => item.optionId)),
    ).sort();

    const lockedOptions = await tx.$queryRaw<
      Array<{ id: string; totalInventory: number; soldCount: number }>
    >`
      SELECT id, "totalInventory", "soldCount"
      FROM "ListingOption"
      WHERE id IN (${Prisma.join(optionIds)})
      ORDER BY id ASC
      FOR UPDATE
    `;
    const optionInventoryMap = new Map(lockedOptions.map((row) => [row.id, row]));

    // If booking expired/failed before late capture arrived, verify live unallocated inventory exists
    if (booking.status !== BookingStatus.PENDING_PAYMENT) {
      const activeReservedMap = await getActiveReservedQuantities(
        tx,
        optionIds,
        now,
      );
      for (const item of booking.items) {
        const inv = optionInventoryMap.get(item.optionId);
        const activeReserved = activeReservedById(
          activeReservedMap,
          item.optionId,
        );
        const remaining = inv
          ? inv.totalInventory - inv.soldCount - activeReserved
          : 0;
        if (!inv || remaining < item.quantity) {
          throw new BookingServiceError(
            409,
            "EXPIRED_INVENTORY_UNAVAILABLE",
            `Reservation expired and ${item.optionNameSnapshot} no longer has sufficient inventory`,
          );
        }
      }
    }

    await tx.payment.update({
      where: { id: lockedPayment.id },
      data: {
        status: PaymentStatus.CAPTURED,
        gatewayPaymentId: params.gatewayPaymentId,
        gatewaySignature: params.gatewaySignature ?? undefined,
        verifiedAt: now,
        failureReason: null,
        rawMeta: (params.rawMeta ?? {}) as Prisma.InputJsonValue,
      },
    });

    await tx.inventoryReservation.updateMany({
      where: {
        bookingId: booking.id,
        status: { in: [ReservationStatus.ACTIVE, ReservationStatus.EXPIRED] },
      },
      data: {
        status: ReservationStatus.COMMITTED,
      },
    });

    for (const item of booking.items) {
      await tx.listingOption.update({
        where: { id: item.optionId },
        data: {
          soldCount: { increment: item.quantity },
        },
      });
    }

    await tx.booking.update({
      where: { id: booking.id },
      data: {
        status: BookingStatus.CONFIRMED,
        confirmedAt: now,
      },
    });

    const ticketData: Prisma.TicketCreateManyInput[] = [];
    for (const item of booking.items) {
      const entitlementCount = extractEntitlementCount(item.option.metadata);
      for (let i = 0; i < item.quantity; i += 1) {
        const ticketCode = generateTicketCode();
        const signed = signTicketToken({ ticketCode });
        ticketData.push({
          ticketCode,
          bookingId: booking.id,
          bookingItemId: item.id,
          optionId: item.optionId,
          signedToken: signed.token,
          tokenNonce: signed.nonce,
          entitlementCount,
          status: TicketStatus.ISSUED,
        });
      }
    }

    if (ticketData.length > 0) {
      await tx.ticket.createMany({
        data: ticketData,
      });
    }

    return {
      alreadyConfirmed: false,
      bookingId: booking.id,
      bookingReference: booking.bookingReference,
      accessToken: verifiedToken,
      ticketsCount: ticketData.length,
    };
  });

  if (!txOutcome.alreadyConfirmed) {
    await sendBookingConfirmationNotifications({
      bookingId: txOutcome.bookingId,
      accessToken: params.accessToken,
      db,
    });
  }

  return {
    ok: true,
    alreadyConfirmed: txOutcome.alreadyConfirmed,
    bookingId: txOutcome.bookingId,
    bookingReference: txOutcome.bookingReference,
    accessToken: txOutcome.accessToken,
    ticketsCount: txOutcome.ticketsCount,
  };
}

function activeReservedById(map: Map<string, number>, id: string): number {
  return map.get(id) ?? 0;
}

/**
 * Verifies checkout HMAC-SHA256 payment signature, confirms booking
 * idempotently, commits reserved inventory, issues zero-PII signed QR tickets,
 * and triggers notifications.
 */
export async function confirmPaymentAndIssueTickets(
  input: ConfirmPaymentInput,
  options?: BookingServiceOptions,
): Promise<ConfirmPaymentResult> {
  const db = options?.db ?? prisma;

  if (
    !input.gatewayOrderId ||
    !input.gatewayPaymentId ||
    !input.gatewaySignature
  ) {
    throw new BookingServiceError(
      400,
      "MISSING_PAYMENT_FIELDS",
      "gatewayOrderId, gatewayPaymentId, and gatewaySignature are required",
    );
  }

  let gatewayToUse = input.gateway;
  if (!gatewayToUse) {
    const existingPayment = await db.payment.findUnique({
      where: { gatewayOrderId: input.gatewayOrderId },
      select: { gateway: true },
    });
    if (!existingPayment) {
      throw new BookingServiceError(
        404,
        "PAYMENT_ORDER_NOT_FOUND",
        "Payment order not found",
      );
    }
    gatewayToUse = existingPayment.gateway;
  }

  const provider =
    options?.paymentProvider ?? getPaymentProviderForGateway(gatewayToUse);

  const signatureValid = provider.verifyCheckoutSignature({
    gatewayOrderId: input.gatewayOrderId,
    gatewayPaymentId: input.gatewayPaymentId,
    gatewaySignature: input.gatewaySignature,
  });

  if (!signatureValid) {
    throw new BookingServiceError(
      401,
      "INVALID_PAYMENT_SIGNATURE",
      "Payment signature verification failed",
    );
  }

  return finalizeCapturedPaymentInDb({
    db,
    gatewayOrderId: input.gatewayOrderId,
    gatewayPaymentId: input.gatewayPaymentId,
    gatewaySignature: input.gatewaySignature,
    expectedGateway: gatewayToUse,
    accessToken: input.accessToken,
    rawMeta: input.rawMeta,
  });
}

/**
 * Marks a pending payment & booking as FAILED and immediately releases its
 * ACTIVE inventory reservations so other buyers can purchase.
 */
export async function failOrCancelPayment(
  input: FailPaymentInput,
  options?: BookingServiceOptions,
): Promise<FailPaymentResult> {
  const db = options?.db ?? prisma;

  if (!input.gatewayOrderId) {
    throw new BookingServiceError(
      400,
      "MISSING_ORDER_ID",
      "gatewayOrderId is required",
    );
  }

  return db.$transaction(async (tx) => {
    const paymentRows = await tx.$queryRaw<
      Array<{ id: string; bookingId: string; status: PaymentStatus }>
    >`
      SELECT id, "bookingId", status
      FROM "Payment"
      WHERE "gatewayOrderId" = ${input.gatewayOrderId}
      FOR UPDATE
    `;

    if (paymentRows.length === 0) {
      throw new BookingServiceError(
        404,
        "PAYMENT_ORDER_NOT_FOUND",
        "Payment order not found",
      );
    }

    const lockedPayment = paymentRows[0];
    const booking = await tx.booking.findUnique({
      where: { id: lockedPayment.bookingId },
      select: { id: true, bookingReference: true, status: true },
    });

    if (!booking) {
      throw new BookingServiceError(
        404,
        "BOOKING_NOT_FOUND",
        "Booking not found",
      );
    }

    if (
      booking.status === BookingStatus.CONFIRMED ||
      lockedPayment.status === PaymentStatus.CAPTURED
    ) {
      return {
        ok: false,
        idempotent: true,
        alreadyConfirmed: true,
        bookingReference: booking.bookingReference,
        status: booking.status,
      };
    }

    if (
      booking.status === BookingStatus.FAILED ||
      booking.status === BookingStatus.EXPIRED ||
      booking.status === BookingStatus.CANCELLED
    ) {
      await tx.inventoryReservation.updateMany({
        where: {
          bookingId: booking.id,
          status: ReservationStatus.ACTIVE,
        },
        data: { status: ReservationStatus.RELEASED },
      });

      return {
        ok: true,
        idempotent: true,
        bookingReference: booking.bookingReference,
        status: booking.status,
      };
    }

    await tx.payment.update({
      where: { id: lockedPayment.id },
      data: {
        status: PaymentStatus.FAILED,
        gatewayPaymentId: input.gatewayPaymentId ?? undefined,
        failureReason: input.reason ?? "Payment cancelled or failed by customer",
      },
    });

    await tx.booking.update({
      where: { id: booking.id },
      data: {
        status: BookingStatus.FAILED,
      },
    });

    await tx.inventoryReservation.updateMany({
      where: {
        bookingId: booking.id,
        status: ReservationStatus.ACTIVE,
      },
      data: {
        status: ReservationStatus.RELEASED,
      },
    });

    return {
      ok: true,
      idempotent: false,
      bookingReference: booking.bookingReference,
      status: BookingStatus.FAILED,
    };
  });
}

interface ParsedWebhookPayload {
  event?: string;
  id?: string;
  order_id?: string;
  payment_id?: string;
  reason?: string;
  payload?: {
    payment?: {
      entity?: {
        id?: string;
        order_id?: string;
        error_description?: string;
      };
    };
    order?: {
      entity?: {
        id?: string;
      };
    };
  };
}

/**
 * Verifies gateway webhook HMAC signature and processes payment.captured,
 * order.paid, and payment.failed events idempotently via WebhookEvent table.
 */
export async function handleWebhookEvent(
  input: HandleWebhookInput,
  options?: BookingServiceOptions,
): Promise<HandleWebhookResult> {
  const db = options?.db ?? prisma;
  const provider =
    options?.paymentProvider ?? getPaymentProviderForGateway(input.gateway);

  const signatureValid = provider.verifyWebhookSignature({
    rawBody: input.rawBody,
    signatureHeader: input.signature,
  });

  if (!signatureValid) {
    throw new BookingServiceError(
      401,
      "INVALID_WEBHOOK_SIGNATURE",
      "Webhook signature verification failed",
    );
  }

  let parsed: ParsedWebhookPayload;
  try {
    parsed = JSON.parse(input.rawBody) as ParsedWebhookPayload;
  } catch {
    throw new BookingServiceError(
      400,
      "INVALID_WEBHOOK_JSON",
      "Webhook body is not valid JSON",
    );
  }

  const eventType =
    typeof parsed.event === "string" && parsed.event.trim()
      ? parsed.event.trim()
      : "unknown";
  const payloadHash = crypto
    .createHash("sha256")
    .update(input.rawBody)
    .digest("hex");

  const eventId =
    input.eventIdHeader?.trim() ||
    (typeof parsed.id === "string" && parsed.id.trim()) ||
    `evt_${payloadHash.slice(0, 24)}`;

  // Claim or detect duplicate delivery using unique constraint [gateway, eventId]
  let webhookRecordId: string;
  try {
    const created = await db.webhookEvent.create({
      data: {
        gateway: input.gateway,
        eventId,
        eventType,
        payloadHash,
        status: "PROCESSING",
      },
    });
    webhookRecordId = created.id;
  } catch (error) {
    if (!isPrismaUniqueViolation(error)) {
      throw error;
    }
    const existing = await db.webhookEvent.findUnique({
      where: {
        gateway_eventId: {
          gateway: input.gateway,
          eventId,
        },
      },
    });
    return {
      ok: true,
      idempotent: true,
      eventId,
      eventType,
      resultNote: existing?.resultNote ?? "Duplicate webhook event ignored",
    };
  }

  const paymentEntity = parsed.payload?.payment?.entity;
  const orderEntity = parsed.payload?.order?.entity;
  const gatewayOrderId =
    paymentEntity?.order_id ?? orderEntity?.id ?? parsed.order_id ?? "";
  const gatewayPaymentId = paymentEntity?.id ?? parsed.payment_id ?? "";

  try {
    let resultNote = `Ignored webhook event ${eventType}`;

    if (eventType === "payment.captured" || eventType === "order.paid") {
      if (!gatewayOrderId || !gatewayPaymentId) {
        throw new BookingServiceError(
          400,
          "MISSING_WEBHOOK_ENTITIES",
          "Webhook capture payload missing order_id or payment_id",
        );
      }

      const confirmResult = await finalizeCapturedPaymentInDb({
        db,
        gatewayOrderId,
        gatewayPaymentId,
        gatewaySignature: input.signature ?? null,
        expectedGateway: input.gateway,
        rawMeta: parsed as unknown as Record<string, unknown>,
      });

      resultNote = confirmResult.alreadyConfirmed
        ? `Idempotent capture for ${confirmResult.bookingReference}`
        : `Confirmed ${confirmResult.bookingReference} with ${confirmResult.ticketsCount} ticket(s)`;
    } else if (eventType === "payment.failed") {
      if (!gatewayOrderId) {
        throw new BookingServiceError(
          400,
          "MISSING_WEBHOOK_ENTITIES",
          "Webhook failure payload missing order_id",
        );
      }

      const failResult = await failOrCancelPayment(
        {
          gatewayOrderId,
          gatewayPaymentId: gatewayPaymentId || undefined,
          reason:
            paymentEntity?.error_description ??
            parsed.reason ??
            "Webhook reported payment failure",
        },
        { db },
      );

      resultNote = `Failure processed for ${failResult.bookingReference} (${failResult.status})`;
    }

    await db.webhookEvent.update({
      where: { id: webhookRecordId },
      data: {
        status: "PROCESSED",
        resultNote,
      },
    });

    return {
      ok: true,
      idempotent: false,
      eventId,
      eventType,
      resultNote,
    };
  } catch (error) {
    // Allow retries on unexpected processing errors by deleting PROCESSING lock
    await db.webhookEvent
      .delete({
        where: { id: webhookRecordId },
      })
      .catch(() => {});
    throw error;
  }
}
