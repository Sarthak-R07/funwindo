export type AvailabilityLabel =
  | "Booking Open"
  | "Sold Out"
  | "Coming Soon"
  | "Booking Closed";

export interface PublicCategoryNavItem {
  id: string;
  slug: string;
  name: string;
  icon: string | null;
  defaultBookingType: string;
  listingCount: number;
}

export interface PublicSubcategoryItem {
  id: string;
  slug: string;
  name: string;
  listingCount?: number;
}

export interface PublicOptionAvailability {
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

export interface PublicOptionSummary {
  id: string;
  sku: string;
  name: string;
  description: string | null;
  inclusions: string[];
  pricePaise: number;
  taxRateBps: number;
  feePaise: number;
  minPerOrder: number;
  maxPerOrder: number;
  validityNote: string | null;
  saleStartAt: string | null;
  saleEndAt: string | null;
  availability: PublicOptionAvailability;
}

export interface PublicListingCardItem {
  id: string;
  slug: string;
  title: string;
  subtitle: string | null;
  bookingType: string;
  isFeatured: boolean;
  isSample: boolean;
  city: string;
  locality: string | null;
  venueName: string;
  posterUrl: string | null;
  startAt: string | null;
  endAt: string | null;
  category: {
    id: string;
    slug: string;
    name: string;
  };
  subcategory: {
    id: string;
    slug: string;
    name: string;
  } | null;
  organizer: {
    id: string;
    brandName: string;
    authorizationStatus: string;
  };
  availabilityLabel: AvailabilityLabel;
  canPurchase: boolean;
  startingPricePaise: number | null;
  totalRemainingInventory: number;
  createdAt: string;
  options: PublicOptionSummary[];
}

export interface CategoryAttributeDefinition {
  key: string;
  label: string;
  type: "text" | "boolean" | "select" | "number";
  options?: string[];
}

export interface PublicListingDetail extends PublicListingCardItem {
  description: string;
  status: string;
  fullAddress: string;
  mapUrl: string | null;
  latitude: number | null;
  longitude: number | null;
  galleryUrls: string[];
  highlights: string[];
  rules: string[];
  policies: Record<string, string>;
  categoryAttributes: Record<string, unknown>;
  seoTitle: string | null;
  seoDescription: string | null;
  ogImageUrl: string | null;
  category: {
    id: string;
    slug: string;
    name: string;
    attributeSchema: CategoryAttributeDefinition[];
  };
  organizer: {
    id: string;
    brandName: string;
    contactName: string;
    contactEmail: string;
    contactPhone: string;
    authorizationStatus: string;
  };
}

export interface PublicSitePolicy {
  key: string;
  title: string;
  contentMarkdown: string;
  updatedAt: string;
}

export interface CatalogFacets {
  cities: string[];
  localities: string[];
  ticketTypes: string[];
}

export const CHECKOUT_DRAFT_STORAGE_KEY = "fw_checkout_draft";

export interface CheckoutDraftSelection {
  slug: string;
  items: Array<{ optionId: string; quantity: number }>;
  updatedAt: number;
}

/**
 * Client-safe Indian Rupee formatter from integer paise using en-IN grouping.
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

export interface EstimatedOrderLine {
  option: PublicOptionSummary;
  quantity: number;
  lineSubtotalPaise: number;
  lineFeePaise: number;
  lineTaxPaise: number;
  lineTotalPaise: number;
}

export interface EstimatedOrderSummary {
  lines: EstimatedOrderLine[];
  totalQuantity: number;
  subtotalPaise: number;
  feePaise: number;
  taxPaise: number;
  totalPaise: number;
}

/**
 * Mirrors server-side integer-paise calculation for UI preview only.
 * Authoritative totals are always recalculated on the server in /api/checkout/orders.
 */
export function estimateOrderBreakdown(
  selections: Array<{ option: PublicOptionSummary; quantity: number }>,
): EstimatedOrderSummary {
  let totalQuantity = 0;
  let subtotalPaise = 0;
  let feePaise = 0;
  let taxPaise = 0;

  const lines: EstimatedOrderLine[] = [];

  for (const { option, quantity } of selections) {
    if (!Number.isInteger(quantity) || quantity <= 0) {
      continue;
    }
    const taxableUnitPaise = option.pricePaise + option.feePaise;
    const unitTaxPaise = Math.round(
      (taxableUnitPaise * option.taxRateBps) / 10_000,
    );
    const lineSubtotalPaise = option.pricePaise * quantity;
    const lineFeePaise = option.feePaise * quantity;
    const lineTaxPaise = unitTaxPaise * quantity;
    const lineTotalPaise = lineSubtotalPaise + lineFeePaise + lineTaxPaise;

    totalQuantity += quantity;
    subtotalPaise += lineSubtotalPaise;
    feePaise += lineFeePaise;
    taxPaise += lineTaxPaise;

    lines.push({
      option,
      quantity,
      lineSubtotalPaise,
      lineFeePaise,
      lineTaxPaise,
      lineTotalPaise,
    });
  }

  return {
    lines,
    totalQuantity,
    subtotalPaise,
    feePaise,
    taxPaise,
    totalPaise: subtotalPaise + feePaise + taxPaise,
  };
}

export function serializeCheckoutItemsParam(
  items: Array<{ optionId: string; quantity: number }>,
): string {
  return items
    .filter((item) => item.optionId && item.quantity > 0)
    .map((item) => `${item.optionId}:${item.quantity}`)
    .join(",");
}

export function parseCheckoutItemsParam(
  raw: string | null | undefined,
): Array<{ optionId: string; quantity: number }> {
  if (!raw || !raw.trim()) {
    return [];
  }

  const merged = new Map<string, number>();
  for (const segment of raw.split(",")) {
    const trimmed = segment.trim();
    if (!trimmed) {
      continue;
    }
    const colonIdx = trimmed.lastIndexOf(":");
    if (colonIdx <= 0) {
      continue;
    }
    const optionId = trimmed.slice(0, colonIdx).trim();
    const qty = Number.parseInt(trimmed.slice(colonIdx + 1).trim(), 10);
    if (!optionId || !Number.isInteger(qty) || qty <= 0 || qty > 25) {
      continue;
    }
    merged.set(optionId, Math.min(25, (merged.get(optionId) ?? 0) + qty));
  }

  return Array.from(merged.entries()).map(([optionId, quantity]) => ({
    optionId,
    quantity,
  }));
}

export function resolveVenueMapUrl(input: {
  mapUrl?: string | null;
  venueName: string;
  fullAddress: string;
  latitude?: number | null;
  longitude?: number | null;
}): string {
  const configured = input.mapUrl?.trim();
  if (configured) {
    return configured;
  }
  if (
    typeof input.latitude === "number" &&
    typeof input.longitude === "number" &&
    Number.isFinite(input.latitude) &&
    Number.isFinite(input.longitude)
  ) {
    return `https://maps.google.com/?q=${input.latitude},${input.longitude}`;
  }
  const query = [input.venueName, input.fullAddress].filter(Boolean).join(", ");
  return `https://maps.google.com/?q=${encodeURIComponent(query)}`;
}

const IST_TIME_ZONE = "Asia/Kolkata";

function parseDateSafe(input: string | Date | null | undefined): Date | null {
  if (!input) {
    return null;
  }
  const date = input instanceof Date ? input : new Date(input);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function formatIstEventDate(
  input: string | Date | null | undefined,
): string {
  const date = parseDateSafe(input);
  if (!date) {
    return "Schedule TBA";
  }
  return new Intl.DateTimeFormat("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: IST_TIME_ZONE,
  }).format(date);
}

export function formatIstEventTime(
  input: string | Date | null | undefined,
): string {
  const date = parseDateSafe(input);
  if (!date) {
    return "";
  }
  return new Intl.DateTimeFormat("en-IN", {
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
    timeZone: IST_TIME_ZONE,
  }).format(date);
}

export function formatIstTimeRange(
  startAt: string | Date | null | undefined,
  endAt: string | Date | null | undefined,
): string {
  const startLabel = formatIstEventTime(startAt);
  const endLabel = formatIstEventTime(endAt);
  if (startLabel && endLabel) {
    return `${startLabel} – ${endLabel} IST`;
  }
  if (startLabel) {
    return `${startLabel} IST`;
  }
  return "Timings on pass";
}

export function formatIstDateTime(
  input: string | Date | null | undefined,
): string {
  const date = parseDateSafe(input);
  if (!date) {
    return "Schedule TBA";
  }
  return `${formatIstEventDate(date)}, ${formatIstEventTime(date)} IST`;
}

export function normalizeWhatsAppDigits(rawPhone: string): string {
  const digits = rawPhone.replace(/\D/g, "");
  if (digits.length === 10) {
    return `91${digits}`;
  }
  if (digits.length === 12 && digits.startsWith("91")) {
    return digits;
  }
  return digits || "919822000000";
}

export function buildWhatsAppSupportUrl(
  messageText = "Hi FunWindo team, I would like assistance with New Year 2027 passes.",
  overrideNumber?: string,
): string {
  const rawNumber =
    overrideNumber ??
    process.env.NEXT_PUBLIC_WHATSAPP_SUPPORT_NUMBER?.trim() ??
    "919822000000";
  const phoneDigits = normalizeWhatsAppDigits(rawNumber);
  return `https://wa.me/${encodeURIComponent(phoneDigits)}?text=${encodeURIComponent(messageText)}`;
}

export function buildWhatsAppShareUrl(messageText: string): string {
  return `https://wa.me/?text=${encodeURIComponent(messageText)}`;
}

export function getSiteBaseUrl(explicitOrigin?: string): string {
  if (explicitOrigin && explicitOrigin.trim().length > 0) {
    return explicitOrigin.replace(/\/+$/, "");
  }
  if (typeof window !== "undefined" && window.location?.origin) {
    return window.location.origin.replace(/\/+$/, "");
  }
  const configured = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  if (configured) {
    return configured.replace(/\/+$/, "");
  }
  return "https://funwindo.com";
}

export function getCanonicalEventUrl(
  slug: string,
  explicitOrigin?: string,
): string {
  const base = getSiteBaseUrl(explicitOrigin);
  return `${base}/events/${encodeURIComponent(slug)}`;
}

export function getAvailabilityBadgeClasses(label: AvailabilityLabel): string {
  switch (label) {
    case "Booking Open":
      return "bg-emerald-500/95 text-white border border-emerald-300/40";
    case "Coming Soon":
      return "bg-[#E2B74B] text-[#090F24] border border-[#FDE68A]/50";
    case "Sold Out":
      return "bg-rose-600/95 text-white border border-rose-300/40";
    case "Booking Closed":
    default:
      return "bg-slate-800/90 text-slate-200 border border-slate-500/40";
  }
}

export function resolvePublicAssetUrl(
  rawUrl: string | null | undefined,
): string | null {
  if (!rawUrl) {
    return null;
  }
  const basePath = (process.env.NEXT_PUBLIC_BASE_PATH ?? "").replace(/\/+$/, "");
  if (
    basePath &&
    rawUrl.startsWith("/") &&
    !rawUrl.startsWith(`${basePath}/`) &&
    !rawUrl.startsWith("//")
  ) {
    return `${basePath}${rawUrl}`;
  }
  return rawUrl;
}
