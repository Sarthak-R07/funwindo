import type { Prisma, PrismaClient } from "@/generated/prisma/client";
import {
  BookingStatus,
  ListingStatus,
  ReservationStatus,
} from "@/generated/prisma/enums";
import prisma from "./prisma";

export type AvailabilityDbClient = Pick<
  PrismaClient | Prisma.TransactionClient,
  "inventoryReservation" | "booking"
>;

export type AvailabilityLabel =
  | "Booking Open"
  | "Sold Out"
  | "Coming Soon"
  | "Booking Closed";

export interface OptionAvailabilityInput {
  id?: string;
  pricePaise?: number;
  totalInventory: number;
  soldCount: number;
  saleStartAt?: Date | string | null;
  saleEndAt?: Date | string | null;
  isActive?: boolean;
  minPerOrder?: number;
  maxPerOrder?: number;
}

export interface OptionAvailabilityResult {
  optionId: string | undefined;
  pricePaise: number | undefined;
  isActive: boolean;
  totalInventory: number;
  soldCount: number;
  activeReservedCount: number;
  remainingInventory: number;
  availabilityLabel: AvailabilityLabel;
  canPurchase: boolean;
  minPerOrder: number;
  maxPerOrder: number;
  effectiveMaxPerOrder: number;
}

export interface ListingAvailabilityInput {
  status: ListingStatus | string;
  endAt?: Date | string | null;
}

export interface ListingAvailabilityResult {
  availabilityLabel: AvailabilityLabel;
  canPurchase: boolean;
  startingPricePaise: number | null;
  totalRemainingInventory: number;
}

export interface ReleaseExpiredResult {
  releasedReservations: number;
  expiredBookings: number;
}

function toDateOrNull(value: Date | string | null | undefined): Date | null {
  if (!value) {
    return null;
  }
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

/**
 * Expires overdue ACTIVE InventoryReservations (`expiresAt < now`) and
 * transitions their corresponding PENDING_PAYMENT bookings to EXPIRED.
 */
export async function releaseExpiredReservations(
  db: AvailabilityDbClient = prisma,
  now: Date = new Date(),
): Promise<ReleaseExpiredResult> {
  const overdue = await db.inventoryReservation.findMany({
    where: {
      status: ReservationStatus.ACTIVE,
      expiresAt: { lt: now },
    },
    select: {
      id: true,
      bookingId: true,
    },
  });

  if (overdue.length === 0) {
    return { releasedReservations: 0, expiredBookings: 0 };
  }

  const reservationIds = overdue.map((row) => row.id);
  const bookingIds = Array.from(new Set(overdue.map((row) => row.bookingId)));

  const updatedReservations = await db.inventoryReservation.updateMany({
    where: {
      id: { in: reservationIds },
      status: ReservationStatus.ACTIVE,
    },
    data: {
      status: ReservationStatus.EXPIRED,
    },
  });

  const updatedBookings = await db.booking.updateMany({
    where: {
      id: { in: bookingIds },
      status: BookingStatus.PENDING_PAYMENT,
    },
    data: {
      status: BookingStatus.EXPIRED,
    },
  });

  return {
    releasedReservations: updatedReservations.count,
    expiredBookings: updatedBookings.count,
  };
}

/**
 * Fetches summed active non-expired reservation quantities keyed by optionId.
 */
export async function getActiveReservedQuantities(
  db: Pick<PrismaClient | Prisma.TransactionClient, "inventoryReservation">,
  optionIds: string[],
  now: Date = new Date(),
): Promise<Map<string, number>> {
  const counts = new Map<string, number>();
  if (optionIds.length === 0) {
    return counts;
  }

  const grouped = await db.inventoryReservation.groupBy({
    by: ["optionId"],
    where: {
      optionId: { in: optionIds },
      status: ReservationStatus.ACTIVE,
      expiresAt: { gte: now },
    },
    _sum: {
      quantity: true,
    },
  });

  for (const row of grouped) {
    counts.set(row.optionId, Number(row._sum.quantity ?? 0));
  }

  return counts;
}

/**
 * Computes real-time availability, purchasability, and status label for a
 * single ListingOption / TicketType.
 */
export function computeOptionAvailability(
  option: OptionAvailabilityInput,
  activeReservedCount = 0,
  now: Date = new Date(),
): OptionAvailabilityResult {
  const safeReserved = Math.max(0, Math.floor(activeReservedCount));
  const remainingInventory = Math.max(
    0,
    option.totalInventory - option.soldCount - safeReserved,
  );
  const isActive = option.isActive !== false;
  const minPerOrder = Math.max(1, option.minPerOrder ?? 1);
  const maxPerOrder = Math.max(minPerOrder, option.maxPerOrder ?? 10);

  const saleStart = toDateOrNull(option.saleStartAt);
  const saleEnd = toDateOrNull(option.saleEndAt);

  let availabilityLabel: AvailabilityLabel;
  let canPurchase = false;

  if (!isActive) {
    availabilityLabel = "Booking Closed";
  } else if (saleStart && now < saleStart) {
    availabilityLabel = "Coming Soon";
  } else if (saleEnd && now > saleEnd) {
    availabilityLabel = "Booking Closed";
  } else if (remainingInventory < minPerOrder || remainingInventory <= 0) {
    availabilityLabel = "Sold Out";
  } else {
    availabilityLabel = "Booking Open";
    canPurchase = true;
  }

  return {
    optionId: option.id,
    pricePaise: option.pricePaise,
    isActive,
    totalInventory: option.totalInventory,
    soldCount: option.soldCount,
    activeReservedCount: safeReserved,
    remainingInventory,
    availabilityLabel,
    canPurchase,
    minPerOrder,
    maxPerOrder,
    effectiveMaxPerOrder: canPurchase
      ? Math.min(maxPerOrder, remainingInventory)
      : 0,
  };
}

/**
 * Computes aggregate listing-level status and starting price from its options'
 * computed availabilities.
 */
export function computeListingAvailability(
  listing: ListingAvailabilityInput,
  optionAvailabilities: OptionAvailabilityResult[],
  now: Date = new Date(),
): ListingAvailabilityResult {
  const activeOptions = optionAvailabilities.filter((opt) => opt.isActive);
  const endAt = toDateOrNull(listing.endAt);

  const isListingClosed =
    listing.status === ListingStatus.CLOSED ||
    listing.status === ListingStatus.DRAFT ||
    (endAt !== null && now > endAt);

  const openOptions = activeOptions.filter(
    (opt) => opt.availabilityLabel === "Booking Open",
  );
  const comingSoonOptions = activeOptions.filter(
    (opt) => opt.availabilityLabel === "Coming Soon",
  );
  const soldOutOptions = activeOptions.filter(
    (opt) => opt.availabilityLabel === "Sold Out",
  );

  let availabilityLabel: AvailabilityLabel;
  if (isListingClosed || activeOptions.length === 0) {
    availabilityLabel = "Booking Closed";
  } else if (openOptions.length > 0) {
    availabilityLabel = "Booking Open";
  } else if (comingSoonOptions.length > 0) {
    availabilityLabel = "Coming Soon";
  } else if (soldOutOptions.length > 0) {
    availabilityLabel = "Sold Out";
  } else {
    availabilityLabel = "Booking Closed";
  }

  const pricePool = openOptions.length > 0 ? openOptions : activeOptions;
  const pricedOptions = pricePool
    .map((opt) => opt.pricePaise)
    .filter((price): price is number => typeof price === "number");

  const startingPricePaise =
    pricedOptions.length > 0 ? Math.min(...pricedOptions) : null;

  const totalRemainingInventory = openOptions.reduce(
    (sum, opt) => sum + opt.remainingInventory,
    0,
  );

  return {
    availabilityLabel,
    canPurchase: availabilityLabel === "Booking Open",
    startingPricePaise,
    totalRemainingInventory,
  };
}
