"use client";

export type AnalyticsEventName =
  | "page_view"
  | "event_list_view"
  | "event_view"
  | "ticket_select"
  | "checkout_start"
  | "customer_details_submit"
  | "payment_initiated"
  | "payment_success"
  | "payment_failed"
  | "booking_confirmed"
  | "ticket_download"
  | "whatsapp_click"
  | "share_click";

export type TrackingConsentChoice = "granted" | "essential";

export interface UtmAttribution {
  utmSource?: string;
  utmMedium?: string;
  utmCampaign?: string;
  utmContent?: string;
  utmTerm?: string;
  referrer?: string;
  landingPath?: string;
}

export interface TrackFunnelMeta {
  listingId?: string | null;
  optionId?: string | null;
  bookingReference?: string | null;
  payload?: Record<string, unknown>;
}

export const UTM_STORAGE_KEY = "fw_utm_attribution";
export const SESSION_ID_STORAGE_KEY = "fw_session_id";
export const TRACKING_CONSENT_KEY = "fw_tracking_consent";

declare global {
  interface Window {
    gtag?: (...args: unknown[]) => void;
    fbq?: (...args: unknown[]) => void;
    dataLayer?: unknown[];
  }
}

function generateSessionId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `fw_${crypto.randomUUID()}`;
  }
  return `fw_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

export function getOrCreateAnalyticsSessionId(): string {
  if (typeof window === "undefined") {
    return "ssr_session";
  }
  try {
    const existing = window.sessionStorage.getItem(SESSION_ID_STORAGE_KEY);
    if (existing && existing.trim().length > 0) {
      return existing;
    }
    const created = generateSessionId();
    window.sessionStorage.setItem(SESSION_ID_STORAGE_KEY, created);
    return created;
  } catch {
    return generateSessionId();
  }
}

export function getTrackingConsent(): TrackingConsentChoice | null {
  if (typeof window === "undefined") {
    return null;
  }
  try {
    const value = window.localStorage.getItem(TRACKING_CONSENT_KEY);
    if (value === "granted" || value === "essential") {
      return value;
    }
    return null;
  } catch {
    return null;
  }
}

export function setTrackingConsent(choice: TrackingConsentChoice): void {
  if (typeof window === "undefined") {
    return;
  }
  try {
    window.localStorage.setItem(TRACKING_CONSENT_KEY, choice);
    window.dispatchEvent(
      new CustomEvent("fw:tracking-consent-changed", { detail: choice }),
    );
  } catch {
    // Ignore storage quota / private mode failures
  }
}

export function getUtmAttribution(): UtmAttribution {
  if (typeof window === "undefined") {
    return {};
  }
  try {
    const raw = window.sessionStorage.getItem(UTM_STORAGE_KEY);
    if (!raw) {
      return {};
    }
    const parsed = JSON.parse(raw) as UtmAttribution;
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

export function captureUtmAttribution(): UtmAttribution {
  if (typeof window === "undefined") {
    return {};
  }

  const existing = getUtmAttribution();
  const params = new URLSearchParams(window.location.search);

  const utmSource = params.get("utm_source")?.trim() || undefined;
  const utmMedium = params.get("utm_medium")?.trim() || undefined;
  const utmCampaign = params.get("utm_campaign")?.trim() || undefined;
  const utmContent = params.get("utm_content")?.trim() || undefined;
  const utmTerm = params.get("utm_term")?.trim() || undefined;

  const hasIncomingUtms = Boolean(
    utmSource || utmMedium || utmCampaign || utmContent || utmTerm,
  );

  const next: UtmAttribution = {
    utmSource: utmSource ?? existing.utmSource,
    utmMedium: utmMedium ?? existing.utmMedium,
    utmCampaign: utmCampaign ?? existing.utmCampaign,
    utmContent: utmContent ?? existing.utmContent,
    utmTerm: utmTerm ?? existing.utmTerm,
    referrer:
      existing.referrer ||
      (typeof document !== "undefined" && document.referrer
        ? document.referrer.slice(0, 300)
        : undefined),
    landingPath:
      existing.landingPath ||
      `${window.location.pathname}${window.location.search}`.slice(0, 200),
  };

  if (hasIncomingUtms || !existing.landingPath) {
    try {
      window.sessionStorage.setItem(UTM_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage failures
    }
  }

  return next;
}

function mapToGa4Event(eventName: AnalyticsEventName): string {
  switch (eventName) {
    case "event_view":
      return "view_item";
    case "event_list_view":
      return "view_item_list";
    case "ticket_select":
      return "add_to_cart";
    case "checkout_start":
      return "begin_checkout";
    case "payment_initiated":
      return "add_payment_info";
    case "booking_confirmed":
      return "purchase";
    default:
      return eventName;
  }
}

function mapToMetaPixelEvent(
  eventName: AnalyticsEventName,
): { method: "track" | "trackCustom"; name: string } {
  switch (eventName) {
    case "page_view":
      return { method: "track", name: "PageView" };
    case "event_view":
      return { method: "track", name: "ViewContent" };
    case "ticket_select":
      return { method: "track", name: "AddToCart" };
    case "checkout_start":
      return { method: "track", name: "InitiateCheckout" };
    case "payment_initiated":
      return { method: "track", name: "AddPaymentInfo" };
    case "booking_confirmed":
      return { method: "track", name: "Purchase" };
    default:
      return { method: "trackCustom", name: eventName };
  }
}

export function trackFunnelEvent(
  eventName: AnalyticsEventName,
  meta: TrackFunnelMeta = {},
): void {
  if (typeof window === "undefined") {
    return;
  }

  const sessionId = getOrCreateAnalyticsSessionId();
  const attribution = captureUtmAttribution();
  const consent = getTrackingConsent();

  const body = {
    eventName,
    sessionId,
    listingId: meta.listingId ?? null,
    optionId: meta.optionId ?? null,
    bookingReference: meta.bookingReference ?? null,
    utmSource: attribution.utmSource ?? null,
    utmMedium: attribution.utmMedium ?? null,
    utmCampaign: attribution.utmCampaign ?? null,
    payload: {
      ...(meta.payload ?? {}),
      landingPath: attribution.landingPath ?? window.location.pathname,
    },
  };

  try {
    const serialized = JSON.stringify(body);
    if (
      typeof navigator !== "undefined" &&
      typeof navigator.sendBeacon === "function"
    ) {
      const blob = new Blob([serialized], { type: "application/json" });
      const sent = navigator.sendBeacon("/api/analytics", blob);
      if (!sent) {
        void fetch("/api/analytics", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: serialized,
          keepalive: true,
        }).catch(() => undefined);
      }
    } else {
      void fetch("/api/analytics", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: serialized,
        keepalive: true,
      }).catch(() => undefined);
    }
  } catch {
    // Analytics must never interrupt customer UX
  }

  if (consent === "granted") {
    const gaId = process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID?.trim();
    if (gaId && typeof window.gtag === "function") {
      try {
        window.gtag("event", mapToGa4Event(eventName), {
          event_category: "funwindo_funnel",
          listing_id: meta.listingId ?? undefined,
          option_id: meta.optionId ?? undefined,
          booking_reference: meta.bookingReference ?? undefined,
          ...(meta.payload ?? {}),
        });
      } catch {
        // Ignore third-party tag errors
      }
    }

    const metaPixelId = process.env.NEXT_PUBLIC_META_PIXEL_ID?.trim();
    if (metaPixelId && typeof window.fbq === "function") {
      try {
        const mapped = mapToMetaPixelEvent(eventName);
        window.fbq(mapped.method, mapped.name, {
          content_ids: meta.listingId ? [meta.listingId] : undefined,
          ...(meta.payload ?? {}),
        });
      } catch {
        // Ignore third-party pixel errors
      }
    }
  }
}
