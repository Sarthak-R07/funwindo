import crypto from "node:crypto";
import QRCode from "qrcode";
import { TicketStatus } from "@/generated/prisma/enums";
import { getAuthSecret } from "./env";
import { buildWhatsAppFallbackUrl } from "./notifications";
import { calculateOrderTotals } from "./pricing";
import { generateBookingReference, generateTicketCode, signTicketToken } from "./qr-token";
import { SHOWCASE_LISTINGS } from "./showcase-data";
import { renderBookingTicketsPdf } from "./ticket-pdf";

interface ShowcasePendingPayload {
  kind: "order";
  bookingReference: string;
  gatewayOrderId: string;
  listingId: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  customerOptInWhatsApp: boolean;
  items: Array<{ optionId: string; quantity: number }>;
  expiresAt: string;
}

interface ShowcaseConfirmedPayload {
  kind: "confirmed";
  bookingReference: string;
  gatewayOrderId: string;
  gatewayPaymentId: string;
  listingId: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  customerOptInWhatsApp: boolean;
  items: Array<{ optionId: string; quantity: number }>;
  confirmedAt: string;
}

function signTokenPayload(payload: object): string {
  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const sig = crypto
    .createHmac("sha256", getAuthSecret())
    .update(encoded)
    .digest("base64url");
  return `${encoded}.${sig}`;
}

function verifyTokenPayload<T>(token: string): T | null {
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  if (!encoded || !sig) return null;
  const expected = crypto
    .createHmac("sha256", getAuthSecret())
    .update(encoded)
    .digest("base64url");
  const a = Buffer.from(sig, "utf8");
  const b = Buffer.from(expected, "utf8");
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    return JSON.parse(Buffer.from(encoded, "base64url").toString("utf8")) as T;
  } catch {
    return null;
  }
}

export function createShowcaseOrder(body: {
  listingId?: string;
  items?: Array<{ optionId: string; quantity: number }>;
  customerName?: string;
  customerEmail?: string;
  customerPhone?: string;
  customerOptInWhatsApp?: boolean;
}) {
  const listing = SHOWCASE_LISTINGS.find((l) => l.id === body.listingId);
  if (!listing) {
    throw new Error("Selected event not found");
  }
  const reqItems = Array.isArray(body.items) ? body.items : [];
  if (reqItems.length === 0) {
    throw new Error("Select at least one ticket tier");
  }

  const lineInputs = reqItems.map((req) => {
    const opt = listing.options.find((o) => o.id === req.optionId);
    if (!opt) {
      throw new Error("Selected ticket tier not found");
    }
    return {
      optionId: opt.id,
      optionName: opt.name,
      unitPricePaise: opt.pricePaise,
      unitFeePaise: opt.feePaise,
      taxRateBps: opt.taxRateBps,
      quantity: Math.max(1, Math.min(10, Number(req.quantity) || 1)),
    };
  });

  const totals = calculateOrderTotals({ items: lineInputs });
  const bookingReference = generateBookingReference();
  const gatewayOrderId = `order_sbx_${crypto.randomBytes(8).toString("hex")}`;
  const expiresAt = new Date(Date.now() + 15 * 60_000).toISOString();

  const accessToken = signTokenPayload({
    kind: "order",
    bookingReference,
    gatewayOrderId,
    listingId: listing.id,
    customerName: body.customerName?.trim() || "Guest",
    customerEmail: body.customerEmail?.trim() || "guest@example.com",
    customerPhone: body.customerPhone?.trim() || "9822000000",
    customerOptInWhatsApp: Boolean(body.customerOptInWhatsApp),
    items: reqItems,
    expiresAt,
  } satisfies ShowcasePendingPayload);

  return {
    bookingId: `sbx_${bookingReference}`,
    bookingReference,
    accessToken,
    gateway: "SANDBOX",
    sandboxMode: true,
    gatewayOrderId,
    amountPaise: totals.totalPaise,
    currency: "INR",
    keyId: null,
    expiresAt,
    totals,
    listing: {
      id: listing.id,
      slug: listing.slug,
      title: listing.title,
      venueName: listing.venueName,
      locality: listing.locality,
      city: listing.city,
      startAt: listing.startAt,
    },
    customer: {
      name: body.customerName?.trim() || "Guest",
      email: body.customerEmail?.trim() || "guest@example.com",
      phone: body.customerPhone?.trim() || "9822000000",
    },
  };
}

export function completeShowcaseSandboxOrder(input: {
  gatewayOrderId: string;
  accessToken: string;
  simulateAction: "CAPTURE" | "FAIL";
}) {
  const pending = verifyTokenPayload<ShowcasePendingPayload>(input.accessToken);
  if (!pending || pending.kind !== "order" || pending.gatewayOrderId !== input.gatewayOrderId) {
    return null;
  }
  if (input.simulateAction === "FAIL") {
    return {
      ok: false as const,
      failed: true,
      bookingReference: pending.bookingReference,
      status: "FAILED",
    };
  }
  const gatewayPaymentId = `pay_sbx_${crypto.randomBytes(8).toString("hex")}`;
  const confirmedToken = signTokenPayload({
    kind: "confirmed",
    bookingReference: pending.bookingReference,
    gatewayOrderId: pending.gatewayOrderId,
    gatewayPaymentId,
    listingId: pending.listingId,
    customerName: pending.customerName,
    customerEmail: pending.customerEmail,
    customerPhone: pending.customerPhone,
    customerOptInWhatsApp: pending.customerOptInWhatsApp,
    items: pending.items,
    confirmedAt: new Date().toISOString(),
  } satisfies ShowcaseConfirmedPayload);

  return {
    ok: true as const,
    alreadyConfirmed: false,
    bookingReference: pending.bookingReference,
    accessToken: confirmedToken,
    ticketsCount: pending.items.reduce((s, i) => s + i.quantity, 0),
  };
}

export async function getShowcaseConfirmationData(reference: string, rawToken: string) {
  const payload = verifyTokenPayload<ShowcaseConfirmedPayload>(rawToken);
  if (!payload || payload.kind !== "confirmed" || payload.bookingReference !== reference) {
    return null;
  }
  const listing = SHOWCASE_LISTINGS.find((l) => l.id === payload.listingId) ?? SHOWCASE_LISTINGS[0];
  const lineInputs = payload.items.map((req) => {
    const opt = listing.options.find((o) => o.id === req.optionId) ?? listing.options[0];
    return {
      option: opt,
      optionId: opt.id,
      optionName: opt.name,
      unitPricePaise: opt.pricePaise,
      unitFeePaise: opt.feePaise,
      taxRateBps: opt.taxRateBps,
      quantity: req.quantity,
    };
  });
  const totals = calculateOrderTotals({ items: lineInputs });

  const tickets = await Promise.all(
    lineInputs.flatMap((line, lineIdx) =>
      Array.from({ length: line.quantity }, async (_, idx) => {
        const ticketCode = generateTicketCode();
        const signed = signTicketToken({ ticketCode });
        const qrDataUrl = await QRCode.toDataURL(signed.token, {
          width: 280,
          margin: 1,
          errorCorrectionLevel: "M",
          color: { dark: "#090F24", light: "#FFFFFF" },
        });
        return {
          id: `sbx_tkt_${lineIdx}_${idx}`,
          ticketCode,
          optionName: line.option.name,
          validityNote: line.option.validityNote,
          entitlementCount: line.option.name.toLowerCase().includes("couple")
            ? 2
            : line.option.name.toLowerCase().includes("group of 4")
              ? 4
              : 1,
          status: "ISSUED",
          checkedInAt: null,
          signedToken: signed.token,
          qrDataUrl,
        };
      }),
    ),
  );

  const phone = payload.customerPhone;
  const email = payload.customerEmail;

  return {
    booking: {
      id: `sbx_${payload.bookingReference}`,
      bookingReference: payload.bookingReference,
      bookingType: listing.bookingType,
      status: "CONFIRMED",
      customerName: payload.customerName,
      customerEmailMasked: email.replace(/^(.{1,2}).*(@.*)$/, "$1****$2"),
      customerPhoneMasked: `******${phone.slice(-4)}`,
      customerOptInWhatsApp: payload.customerOptInWhatsApp,
      guestCount: tickets.reduce((s, t) => s + t.entitlementCount, 0),
      subtotalPaise: totals.subtotalPaise,
      feePaise: totals.feePaise,
      taxPaise: totals.taxPaise,
      discountPaise: 0,
      totalPaise: totals.totalPaise,
      expiresAt: payload.confirmedAt,
      confirmedAt: payload.confirmedAt,
      createdAt: payload.confirmedAt,
      listing: {
        id: listing.id,
        slug: listing.slug,
        title: listing.title,
        subtitle: listing.subtitle,
        venueName: listing.venueName,
        locality: listing.locality,
        city: listing.city,
        fullAddress: listing.fullAddress,
        mapUrl: listing.mapUrl,
        posterUrl: listing.posterUrl,
        startAt: listing.startAt,
        endAt: listing.endAt,
        rules: listing.rules,
        policies: listing.policies,
      },
      organizer: listing.organizer,
      items: totals.items.map((item, idx) => ({
        id: `sbx_item_${idx}`,
        optionId: item.optionId,
        optionNameSnapshot: item.optionName,
        unitPricePaise: item.unitPricePaise,
        unitFeePaise: item.unitFeePaise,
        unitTaxPaise: item.unitTaxPaise,
        quantity: item.quantity,
        lineTotalPaise: item.lineTotalPaise,
      })),
      payment: {
        gateway: "SANDBOX",
        gatewayOrderId: payload.gatewayOrderId,
        gatewayPaymentId: payload.gatewayPaymentId,
        amountPaise: totals.totalPaise,
        currency: "INR",
        status: "CAPTURED",
        verifiedAt: payload.confirmedAt,
      },
      tickets: tickets.map(({ signedToken: _omit, ...rest }) => rest),
      notifications: [
        {
          id: "notif_email_sbx",
          channel: "EMAIL",
          templateKey: "BOOKING_CONFIRMED",
          status: "SENT",
          errorMessage: null,
          createdAt: payload.confirmedAt,
        },
      ],
      pdfDownloadUrl: `/api/bookings/${encodeURIComponent(payload.bookingReference)}/pdf?token=${encodeURIComponent(rawToken)}`,
      supportWhatsappUrl: buildWhatsAppFallbackUrl(
        "919822000000",
        `Hi FunWindo Support, I need help with booking ${payload.bookingReference}.`,
      ),
    },
    ticketsWithTokens: tickets,
  };
}

export async function generateShowcasePdf(reference: string, rawToken: string): Promise<Uint8Array | null> {
  const data = await getShowcaseConfirmationData(reference, rawToken);
  if (!data) return null;
  const { booking, ticketsWithTokens } = data;
  return renderBookingTicketsPdf({
    bookingReference: booking.bookingReference,
    customerName: booking.customerName,
    confirmedAt: new Date(booking.confirmedAt),
    totalPaise: booking.totalPaise,
    listing: {
      title: booking.listing.title,
      subtitle: booking.listing.subtitle,
      venueName: booking.listing.venueName,
      fullAddress: booking.listing.fullAddress,
      locality: booking.listing.locality,
      city: booking.listing.city,
      startAt: booking.listing.startAt ? new Date(booking.listing.startAt) : null,
      endAt: booking.listing.endAt ? new Date(booking.listing.endAt) : null,
      rules: booking.listing.rules,
    },
    organizer: {
      brandName: booking.organizer.brandName,
      contactPhone: booking.organizer.contactPhone,
      contactEmail: booking.organizer.contactEmail,
    },
    tickets: ticketsWithTokens.map((t) => ({
      ticketCode: t.ticketCode,
      optionName: t.optionName,
      validityNote: t.validityNote,
      entitlementCount: t.entitlementCount,
      signedToken: t.signedToken,
      status: TicketStatus.ISSUED,
    })),
  });
}
