import type { CommissionType } from "@/generated/prisma/enums";

export class PricingValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PricingValidationError";
  }
}

export interface OrderLineItemInput {
  optionId: string;
  optionName: string;
  unitPricePaise: number;
  unitFeePaise?: number;
  taxRateBps?: number;
  quantity: number;
}

export interface CalculatedOrderLineItem {
  optionId: string;
  optionName: string;
  unitPricePaise: number;
  unitFeePaise: number;
  unitTaxPaise: number;
  taxRateBps: number;
  quantity: number;
  lineSubtotalPaise: number;
  lineFeePaise: number;
  lineTaxPaise: number;
  lineTotalPaise: number;
}

export interface OrderTotalsInput {
  items: OrderLineItemInput[];
  discountPaise?: number;
}

export interface OrderTotalsResult {
  items: CalculatedOrderLineItem[];
  totalQuantity: number;
  subtotalPaise: number;
  feePaise: number;
  taxPaise: number;
  grossTotalPaise: number;
  discountPaise: number;
  totalPaise: number;
}

export interface CommissionBreakdownInput {
  subtotalPaise: number;
  feePaise?: number;
  taxPaise?: number;
  discountPaise?: number;
  totalPaise: number;
  ticketCount: number;
  commissionType: CommissionType;
  /**
   * Basis points (e.g. 1500 = 15.00%) for PERCENTAGE,
   * or integer paise per ticket for FLAT_PER_TICKET.
   */
  commissionValue: number;
  listingCommissionOverrideBps?: number | null;
  /**
   * Estimated payment gateway fee rate in basis points (default 200 = 2.00%).
   */
  gatewayFeeBps?: number;
  /**
   * Whether FunWindo retains convenience fee collected on the order (default true).
   */
  platformRetainsFee?: boolean;
}

export interface CommissionBreakdownResult {
  effectiveCommissionType: CommissionType;
  commissionRateBps: number;
  commissionBasePaise: number;
  commissionPaise: number;
  gatewayFeeBps: number;
  gatewayFeeEstPaise: number;
  platformFeeRetainedPaise: number;
  organizerPayablePaise: number;
  platformGrossRevenuePaise: number;
}

function assertNonNegativeInt(value: number, fieldName: string): number {
  if (!Number.isInteger(value) || value < 0) {
    throw new PricingValidationError(
      `${fieldName} must be a non-negative integer (paise/bps), received ${String(value)}`,
    );
  }
  return value;
}

function assertPositiveInt(value: number, fieldName: string): number {
  if (!Number.isInteger(value) || value <= 0) {
    throw new PricingValidationError(
      `${fieldName} must be a positive integer, received ${String(value)}`,
    );
  }
  return value;
}

/**
 * Computes exact integer-paise line items and order totals from DB-sourced
 * unit prices, convenience fees, and GST basis points.
 */
export function calculateOrderTotals(
  input: OrderTotalsInput,
): OrderTotalsResult {
  if (!Array.isArray(input.items) || input.items.length === 0) {
    throw new PricingValidationError(
      "At least one ticket line item is required to calculate order totals",
    );
  }

  const rawDiscount = input.discountPaise ?? 0;
  assertNonNegativeInt(rawDiscount, "discountPaise");

  let totalQuantity = 0;
  let subtotalPaise = 0;
  let feePaise = 0;
  let taxPaise = 0;

  const calculatedItems: CalculatedOrderLineItem[] = input.items.map(
    (item, idx) => {
      if (!item.optionId || !item.optionName) {
        throw new PricingValidationError(
          `Line item at index ${idx} must include optionId and optionName`,
        );
      }

      const unitPricePaise = assertNonNegativeInt(
        item.unitPricePaise,
        `items[${idx}].unitPricePaise`,
      );
      const unitFeePaise = assertNonNegativeInt(
        item.unitFeePaise ?? 0,
        `items[${idx}].unitFeePaise`,
      );
      const taxRateBps = assertNonNegativeInt(
        item.taxRateBps ?? 0,
        `items[${idx}].taxRateBps`,
      );
      const quantity = assertPositiveInt(
        item.quantity,
        `items[${idx}].quantity`,
      );

      // Integer-rounded GST per ticket on taxable amount (unit base + fee)
      const taxableUnitPaise = unitPricePaise + unitFeePaise;
      const unitTaxPaise = Math.round((taxableUnitPaise * taxRateBps) / 10_000);

      const lineSubtotalPaise = unitPricePaise * quantity;
      const lineFeePaise = unitFeePaise * quantity;
      const lineTaxPaise = unitTaxPaise * quantity;
      const lineTotalPaise = lineSubtotalPaise + lineFeePaise + lineTaxPaise;

      totalQuantity += quantity;
      subtotalPaise += lineSubtotalPaise;
      feePaise += lineFeePaise;
      taxPaise += lineTaxPaise;

      return {
        optionId: item.optionId,
        optionName: item.optionName,
        unitPricePaise,
        unitFeePaise,
        unitTaxPaise,
        taxRateBps,
        quantity,
        lineSubtotalPaise,
        lineFeePaise,
        lineTaxPaise,
        lineTotalPaise,
      };
    },
  );

  const grossTotalPaise = subtotalPaise + feePaise + taxPaise;
  const discountPaise = Math.min(rawDiscount, grossTotalPaise);
  const totalPaise = grossTotalPaise - discountPaise;

  return {
    items: calculatedItems,
    totalQuantity,
    subtotalPaise,
    feePaise,
    taxPaise,
    grossTotalPaise,
    discountPaise,
    totalPaise,
  };
}

/**
 * Computes FunWindo commission, estimated payment gateway fee, and organizer
 * net payable in integer paise.
 */
export function calculateCommissionBreakdown(
  input: CommissionBreakdownInput,
): CommissionBreakdownResult {
  const subtotalPaise = assertNonNegativeInt(
    input.subtotalPaise,
    "subtotalPaise",
  );
  const feePaise = assertNonNegativeInt(input.feePaise ?? 0, "feePaise");
  assertNonNegativeInt(input.taxPaise ?? 0, "taxPaise");
  const discountPaise = assertNonNegativeInt(
    input.discountPaise ?? 0,
    "discountPaise",
  );
  const totalPaise = assertNonNegativeInt(input.totalPaise, "totalPaise");
  const ticketCount = assertPositiveInt(input.ticketCount, "ticketCount");
  const commissionValue = assertNonNegativeInt(
    input.commissionValue,
    "commissionValue",
  );
  const gatewayFeeBps = assertNonNegativeInt(
    input.gatewayFeeBps ?? 200,
    "gatewayFeeBps",
  );

  const hasOverride =
    input.listingCommissionOverrideBps !== undefined &&
    input.listingCommissionOverrideBps !== null;

  const effectiveCommissionType: CommissionType = hasOverride
    ? "PERCENTAGE"
    : input.commissionType;

  const commissionBasePaise = Math.max(0, subtotalPaise - discountPaise);

  let commissionRateBps = 0;
  let commissionPaise = 0;

  if (hasOverride) {
    commissionRateBps = assertNonNegativeInt(
      input.listingCommissionOverrideBps as number,
      "listingCommissionOverrideBps",
    );
    commissionPaise = Math.round(
      (commissionBasePaise * commissionRateBps) / 10_000,
    );
  } else if (effectiveCommissionType === "PERCENTAGE") {
    commissionRateBps = commissionValue;
    commissionPaise = Math.round(
      (commissionBasePaise * commissionRateBps) / 10_000,
    );
  } else {
    commissionPaise = commissionValue * ticketCount;
    commissionRateBps =
      commissionBasePaise > 0
        ? Math.round((commissionPaise * 10_000) / commissionBasePaise)
        : 0;
  }

  const gatewayFeeEstPaise = Math.round((totalPaise * gatewayFeeBps) / 10_000);
  const platformFeeRetainedPaise =
    input.platformRetainsFee === false ? 0 : Math.min(feePaise, totalPaise);

  const deductions =
    commissionPaise + gatewayFeeEstPaise + platformFeeRetainedPaise;
  const organizerPayablePaise = Math.max(0, totalPaise - deductions);
  const platformGrossRevenuePaise = commissionPaise + platformFeeRetainedPaise;

  return {
    effectiveCommissionType,
    commissionRateBps,
    commissionBasePaise,
    commissionPaise,
    gatewayFeeBps,
    gatewayFeeEstPaise,
    platformFeeRetainedPaise,
    organizerPayablePaise,
    platformGrossRevenuePaise,
  };
}

/**
 * Formats integer paise into Indian Rupee currency string using en-IN grouping.
 */
export function formatInrFromPaise(
  paise: number,
  options?: { showPaise?: boolean },
): string {
  if (!Number.isFinite(paise)) {
    return "₹0";
  }

  const roundedPaise = Math.round(paise);
  const rupees = roundedPaise / 100;
  const hasRemainder = roundedPaise % 100 !== 0;
  const showDecimals = options?.showPaise ?? hasRemainder;

  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    minimumFractionDigits: showDecimals ? 2 : 0,
    maximumFractionDigits: showDecimals ? 2 : 0,
  }).format(rupees);
}
