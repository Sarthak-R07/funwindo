"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowRight,
  Calendar,
  CheckCircle2,
  ChevronDown,
  Clock,
  ExternalLink,
  Info,
  MapPin,
  Minus,
  Plus,
  ShieldCheck,
  Sparkles,
  Ticket,
} from "lucide-react";
import { PolicyMarkdown } from "@/components/common/PolicyMarkdown";
import { WhatsAppSupportButton } from "@/components/common/WhatsAppSupportButton";
import { ShareButton } from "@/components/events/ShareButton";
import {
  captureUtmAttribution,
  getUtmAttribution,
  trackFunnelEvent,
} from "@/lib/analytics-client";
import {
  CHECKOUT_DRAFT_STORAGE_KEY,
  estimateOrderBreakdown,
  formatInrFromPaise,
  formatIstDateTime,
  formatIstEventDate,
  formatIstTimeRange,
  getAvailabilityBadgeClasses,
  resolveVenueMapUrl,
  serializeCheckoutItemsParam,
  type PublicListingDetail,
  type PublicOptionSummary,
  type PublicSitePolicy,
} from "@/lib/catalog-types";

export interface EventDetailsClientProps {
  listing: PublicListingDetail;
  refundPolicy: PublicSitePolicy | null;
  termsPolicy: PublicSitePolicy | null;
}

function buildAttributeHighlights(listing: PublicListingDetail): Array<{
  key: string;
  label: string;
  value: string;
}> {
  const schema = listing.category.attributeSchema;
  const attrs = listing.categoryAttributes;
  const rows: Array<{ key: string; label: string; value: string }> = [];
  const seenKeys = new Set<string>();

  for (const field of schema) {
    const rawVal = attrs[field.key];
    if (rawVal === undefined || rawVal === null || rawVal === "") {
      continue;
    }
    if (field.type === "boolean") {
      if (rawVal === true) {
        rows.push({ key: field.key, label: field.label, value: "Included / Yes" });
      }
    } else {
      rows.push({
        key: field.key,
        label: field.label,
        value: String(rawVal),
      });
    }
    seenKeys.add(field.key);
  }

  for (const [key, rawVal] of Object.entries(attrs)) {
    if (seenKeys.has(key) || rawVal === undefined || rawVal === null || rawVal === "") {
      continue;
    }
    if (typeof rawVal === "boolean") {
      if (rawVal) {
        rows.push({ key, label: key, value: "Yes" });
      }
      continue;
    }
    rows.push({ key, label: key, value: String(rawVal) });
  }

  return rows;
}

function formatOptionStockNote(option: PublicOptionSummary): string {
  const { availability } = option;
  if (availability.availabilityLabel === "Coming Soon") {
    return option.saleStartAt
      ? `Opens ${formatIstDateTime(option.saleStartAt)}`
      : "Opening soon";
  }
  if (availability.availabilityLabel === "Sold Out") {
    return "Sold Out";
  }
  if (availability.availabilityLabel === "Booking Closed") {
    return "Sale Ended";
  }
  if (availability.remainingInventory <= 25) {
    return `${availability.remainingInventory} ${
      availability.remainingInventory === 1 ? "pass" : "passes"
    } left`;
  }
  return "Available now";
}

export function EventDetailsClient({
  listing,
  refundPolicy,
  termsPolicy,
}: EventDetailsClientProps) {
  const router = useRouter();
  const trackedViewRef = useRef(false);
  const [posterFailed, setPosterFailed] = useState(false);
  const [quantities, setQuantities] = useState<Record<string, number>>({});
  const [showFullPolicy, setShowFullPolicy] = useState(false);
  const [navigatingCheckout, setNavigatingCheckout] = useState(false);

  useEffect(() => {
    if (trackedViewRef.current) {
      return;
    }
    trackedViewRef.current = true;
    captureUtmAttribution();
    trackFunnelEvent("event_view", {
      listingId: listing.id,
      payload: {
        slug: listing.slug,
        city: listing.city,
        locality: listing.locality,
        availabilityLabel: listing.availabilityLabel,
      },
    });
  }, [listing.availabilityLabel, listing.city, listing.id, listing.locality, listing.slug]);

  const selections = useMemo(() => {
    return listing.options
      .map((option) => ({
        option,
        quantity: quantities[option.id] ?? 0,
      }))
      .filter((entry) => entry.quantity > 0);
  }, [listing.options, quantities]);

  const summary = useMemo(() => estimateOrderBreakdown(selections), [selections]);

  const attributeRows = useMemo(
    () => buildAttributeHighlights(listing),
    [listing],
  );

  const mapHref = useMemo(
    () =>
      resolveVenueMapUrl({
        mapUrl: listing.mapUrl,
        venueName: listing.venueName,
        fullAddress: listing.fullAddress,
        latitude: listing.latitude,
        longitude: listing.longitude,
      }),
    [
      listing.fullAddress,
      listing.latitude,
      listing.longitude,
      listing.mapUrl,
      listing.venueName,
    ],
  );

  const posterSrc = !posterFailed
    ? listing.posterUrl || "/posters/kopa-nye-galaxia.svg"
    : null;

  const updateOptionQuantity = (
    option: PublicOptionSummary,
    direction: "inc" | "dec",
  ) => {
    if (!option.availability.canPurchase) {
      return;
    }
    const minQty = option.availability.minPerOrder;
    const maxQty = option.availability.effectiveMaxPerOrder;

    setQuantities((prev) => {
      const current = prev[option.id] ?? 0;
      let next = current;

      if (direction === "inc") {
        if (current === 0) {
          next = Math.min(maxQty, minQty);
        } else {
          next = Math.min(maxQty, current + 1);
        }
      } else {
        if (current <= minQty) {
          next = 0;
        } else {
          next = current - 1;
        }
      }

      if (next === current) {
        return prev;
      }

      trackFunnelEvent("ticket_select", {
        listingId: listing.id,
        optionId: option.id,
        payload: {
          slug: listing.slug,
          tierName: option.name,
          quantity: next,
          unitPricePaise: option.pricePaise,
        },
      });

      const updated = { ...prev };
      if (next <= 0) {
        delete updated[option.id];
      } else {
        updated[option.id] = next;
      }
      return updated;
    });
  };

  const handleProceedToCheckout = () => {
    if (selections.length === 0 || navigatingCheckout) {
      return;
    }
    setNavigatingCheckout(true);

    const compactItems = selections.map((entry) => ({
      optionId: entry.option.id,
      quantity: entry.quantity,
    }));

    try {
      window.sessionStorage.setItem(
        CHECKOUT_DRAFT_STORAGE_KEY,
        JSON.stringify({
          slug: listing.slug,
          items: compactItems,
          updatedAt: Date.now(),
        }),
      );
    } catch {
      // Ignore storage failures in private browsing
    }

    const params = new URLSearchParams();
    params.set("event", listing.slug);
    params.set("items", serializeCheckoutItemsParam(compactItems));

    const currentQuery =
      typeof window !== "undefined"
        ? new URLSearchParams(window.location.search)
        : null;
    const storedUtms = getUtmAttribution();

    const utmPairs: Array<[string, string | undefined]> = [
      ["utm_source", currentQuery?.get("utm_source") ?? storedUtms.utmSource],
      ["utm_medium", currentQuery?.get("utm_medium") ?? storedUtms.utmMedium],
      ["utm_campaign", currentQuery?.get("utm_campaign") ?? storedUtms.utmCampaign],
      ["utm_content", currentQuery?.get("utm_content") ?? storedUtms.utmContent],
      ["utm_term", currentQuery?.get("utm_term") ?? storedUtms.utmTerm],
    ];

    for (const [key, val] of utmPairs) {
      if (val && val.trim().length > 0) {
        params.set(key, val.trim());
      }
    }

    router.push(`/checkout?${params.toString()}`);
  };

  const scrollToTickets = () => {
    const el = document.getElementById("tickets");
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  };

  const firstComingSoonStart = useMemo(() => {
    const dates = listing.options
      .filter(
        (o) =>
          o.availability.availabilityLabel === "Coming Soon" && o.saleStartAt,
      )
      .map((o) => o.saleStartAt as string)
      .sort();
    return dates[0] ?? null;
  }, [listing.options]);

  return (
    <div className="bg-[#F8FAFC] pb-28 lg:pb-14">
      {/* Campaign Hero Header */}
      <section className="fw-campaign-backdrop border-b border-white/10 text-white">
        <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 sm:py-10 lg:px-8">
          <nav
            aria-label="Breadcrumb"
            className="mb-5 flex flex-wrap items-center gap-2 text-xs text-slate-300"
          >
            <Link href="/" className="transition hover:text-white">
              Home
            </Link>
            <span aria-hidden="true">/</span>
            <Link href="/new-year-pune" className="transition hover:text-white">
              Pune NYE 2027
            </Link>
            <span aria-hidden="true">/</span>
            <span className="truncate text-[#E2B74B]">{listing.title}</span>
          </nav>

          <div className="grid gap-6 lg:grid-cols-12 lg:items-center lg:gap-10">
            <div className="lg:col-span-5">
              <div className="relative aspect-[3/2] w-full overflow-hidden rounded-2xl border border-white/15 bg-[#090F24] shadow-2xl">
                {posterSrc ? (
                  <img
                    src={posterSrc}
                    alt={listing.title}
                    onError={() => setPosterFailed(true)}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="flex h-full w-full flex-col items-center justify-center bg-gradient-to-br from-[#090F24] via-[#1A1038] to-[#1D4ED8] p-6 text-center">
                    <Sparkles
                      className="h-10 w-10 text-[#E2B74B]"
                      aria-hidden="true"
                    />
                    <span className="mt-2 font-display text-xl font-semibold text-white">
                      {listing.title}
                    </span>
                  </div>
                )}

                <div className="absolute left-3 top-3 flex flex-wrap items-center gap-2">
                  <span
                    className={`inline-flex items-center rounded-full px-3 py-1 text-xs font-semibold shadow-sm ${getAvailabilityBadgeClasses(
                      listing.availabilityLabel,
                    )}`}
                  >
                    {listing.availabilityLabel}
                  </span>
                </div>

                {listing.isSample && (
                  <div className="absolute bottom-3 left-3">
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-[#E2B74B]/40 bg-[#090F24]/90 px-3 py-1 text-[11px] font-medium text-[#E2B74B] backdrop-blur-sm">
                      <Info className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span>Illustrative Sample Listing</span>
                    </span>
                  </div>
                )}
              </div>
            </div>

            <div className="lg:col-span-7">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center rounded-full border border-white/15 bg-white/10 px-3 py-1 text-xs font-medium text-slate-100">
                  {listing.subcategory?.name || listing.category.name}
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-[#E2B74B]/35 bg-[#1A1038]/90 px-3 py-1 text-xs font-medium text-[#E2B74B]">
                  <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Verified Organizer · {listing.organizer.brandName}</span>
                </span>
              </div>

              <h1 className="mt-3 font-display text-3xl font-bold tracking-tight text-white sm:text-4xl lg:text-[2.65rem]">
                {listing.title}
              </h1>

              {listing.subtitle && (
                <p className="mt-2.5 max-w-2xl text-base leading-relaxed text-slate-200 sm:text-lg">
                  {listing.subtitle}
                </p>
              )}

              <div className="mt-5 grid gap-3 rounded-2xl border border-white/12 bg-white/6 p-4 backdrop-blur-sm sm:grid-cols-2">
                <div className="flex items-start gap-2.5">
                  <Calendar
                    className="mt-0.5 h-4 w-4 shrink-0 text-[#E2B74B]"
                    aria-hidden="true"
                  />
                  <div className="text-sm">
                    <p className="font-semibold text-white">
                      {formatIstEventDate(listing.startAt)}
                    </p>
                    <p className="mt-0.5 flex items-center gap-1 text-xs text-slate-300">
                      <Clock className="h-3 w-3 shrink-0" aria-hidden="true" />
                      <span>
                        {formatIstTimeRange(listing.startAt, listing.endAt)}
                      </span>
                    </p>
                  </div>
                </div>

                <div className="flex items-start gap-2.5">
                  <MapPin
                    className="mt-0.5 h-4 w-4 shrink-0 text-[#F97316]"
                    aria-hidden="true"
                  />
                  <div className="text-sm">
                    <p className="font-semibold text-white">
                      {listing.venueName}
                    </p>
                    <p className="mt-0.5 text-xs text-slate-300">
                      {listing.locality ? `${listing.locality}, ` : ""}
                      {listing.city}
                    </p>
                  </div>
                </div>
              </div>

              <div className="mt-5 flex flex-wrap items-center gap-3">
                {listing.canPurchase && (
                  <button
                    type="button"
                    onClick={scrollToTickets}
                    className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#F97316] px-5 py-2.5 text-sm font-semibold text-white shadow-md transition hover:bg-[#EA580C]"
                  >
                    <Ticket className="h-4 w-4" aria-hidden="true" />
                    <span>
                      {listing.startingPricePaise !== null
                        ? `Select Passes · From ${formatInrFromPaise(
                            listing.startingPricePaise,
                          )}`
                        : "Select Passes"}
                    </span>
                  </button>
                )}

                <ShareButton
                  slug={listing.slug}
                  title={listing.title}
                  venueName={listing.venueName}
                  locality={listing.locality}
                  listingId={listing.id}
                  variant="full"
                  tone="dark"
                />
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Main Content Grid */}
      <div className="mx-auto max-w-7xl px-4 pt-8 sm:px-6 lg:grid lg:grid-cols-12 lg:items-start lg:gap-8 lg:px-8">
        <div className="space-y-8 lg:col-span-8">
          {/* 1. Ticket Selection Section (placed high for mobile conversion) */}
          <section
            id="tickets"
            aria-labelledby="tickets-heading"
            className="scroll-mt-20 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7"
          >
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
              <div>
                <h2
                  id="tickets-heading"
                  className="font-display text-2xl font-bold text-[#090F24]"
                >
                  Select Your Passes
                </h2>
                <p className="mt-1 text-xs text-slate-600 sm:text-sm">
                  Transparent INR pricing with instant QR pass delivery after
                  verified payment.
                </p>
              </div>
              <span
                className={`inline-flex items-center rounded-full px-3 py-1 text-xs font-semibold ${getAvailabilityBadgeClasses(
                  listing.availabilityLabel,
                )}`}
              >
                {listing.availabilityLabel}
              </span>
            </div>

            {!listing.canPurchase && (
              <div className="mt-5 flex flex-col gap-3 rounded-2xl border border-amber-200 bg-amber-50/80 p-4 text-sm text-amber-950 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-start gap-2.5">
                  <AlertCircle
                    className="mt-0.5 h-5 w-5 shrink-0 text-amber-700"
                    aria-hidden="true"
                  />
                  <div>
                    <p className="font-semibold">
                      {listing.availabilityLabel === "Coming Soon"
                        ? "Pass sales have not opened yet"
                        : listing.availabilityLabel === "Sold Out"
                          ? "All passes for this event are currently sold out"
                          : "Ticket sales for this event have closed"}
                    </p>
                    <p className="mt-0.5 text-xs text-amber-900">
                      {listing.availabilityLabel === "Coming Soon" &&
                      firstComingSoonStart
                        ? `Scheduled opening: ${formatIstDateTime(
                            firstComingSoonStart,
                          )}. Check back shortly or explore other Pune NYE 2027 venues.`
                        : "Explore other curated Pune New Year 2027 celebrations or message our concierge on WhatsApp."}
                    </p>
                  </div>
                </div>
                <Link
                  href="/new-year-pune"
                  className="inline-flex min-h-[40px] shrink-0 items-center justify-center rounded-xl bg-[#090F24] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#1D4ED8]"
                >
                  Explore Other Events
                </Link>
              </div>
            )}

            <div className="mt-5 space-y-4">
              {listing.options.length === 0 ? (
                <p className="rounded-2xl border border-slate-200 bg-slate-50 p-5 text-sm text-slate-600">
                  No pass categories are currently configured for this event.
                </p>
              ) : (
                listing.options.map((option) => {
                  const qty = quantities[option.id] ?? 0;
                  const canPurchase = option.availability.canPurchase;
                  const maxQty = option.availability.effectiveMaxPerOrder;
                  const gstPercent = (option.taxRateBps / 100).toFixed(
                    option.taxRateBps % 100 === 0 ? 0 : 2,
                  );

                  return (
                    <div
                      key={option.id}
                      className={`rounded-2xl border p-4 transition sm:p-5 ${
                        qty > 0
                          ? "border-[#F97316] bg-orange-50/30 shadow-sm"
                          : canPurchase
                            ? "border-slate-200 bg-white hover:border-slate-300"
                            : "border-slate-200 bg-slate-50/80 opacity-85"
                      }`}
                    >
                      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="font-display text-lg font-bold text-[#090F24]">
                              {option.name}
                            </h3>
                            <span
                              className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                                canPurchase
                                  ? option.availability.remainingInventory <= 25
                                    ? "bg-amber-100 text-amber-900"
                                    : "bg-emerald-100 text-emerald-800"
                                  : option.availability.availabilityLabel ===
                                      "Coming Soon"
                                    ? "bg-amber-100 text-amber-900"
                                    : "bg-slate-200 text-slate-700"
                              }`}
                            >
                              {formatOptionStockNote(option)}
                            </span>
                          </div>

                          {option.description && (
                            <p className="mt-1 text-sm text-slate-600">
                              {option.description}
                            </p>
                          )}

                          {option.validityNote && (
                            <p className="mt-1 text-xs font-medium text-[#1D4ED8]">
                              {option.validityNote}
                            </p>
                          )}

                          {option.inclusions.length > 0 && (
                            <ul className="mt-3 flex flex-wrap gap-2">
                              {option.inclusions.map((inc, idx) => (
                                <li
                                  key={`${option.id}-inc-${idx}`}
                                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs text-slate-700"
                                >
                                  <CheckCircle2
                                    className="h-3.5 w-3.5 shrink-0 text-emerald-600"
                                    aria-hidden="true"
                                  />
                                  <span>{inc}</span>
                                </li>
                              ))}
                            </ul>
                          )}
                        </div>

                        <div className="flex shrink-0 flex-row items-center justify-between gap-4 border-t border-slate-100 pt-3 sm:flex-col sm:items-end sm:border-t-0 sm:pt-0">
                          <div className="sm:text-right">
                            <p className="fw-tabular font-sans text-xl font-bold text-[#090F24]">
                              {formatInrFromPaise(option.pricePaise)}
                            </p>
                            <p className="text-[11px] text-slate-500">
                              +{formatInrFromPaise(option.feePaise)} fee &amp;{" "}
                              {gstPercent}% GST
                            </p>
                          </div>

                          {canPurchase ? (
                            <div className="flex flex-col items-end gap-1">
                              <div className="inline-flex items-center rounded-xl border border-slate-300 bg-white p-1 shadow-xs">
                                <button
                                  type="button"
                                  onClick={() =>
                                    updateOptionQuantity(option, "dec")
                                  }
                                  disabled={qty === 0}
                                  aria-label={`Decrease quantity for ${option.name}`}
                                  className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-slate-700 transition hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40"
                                >
                                  <Minus className="h-4 w-4" aria-hidden="true" />
                                </button>
                                <span
                                  aria-live="polite"
                                  className="fw-tabular min-w-[2.25rem] text-center text-sm font-bold text-[#090F24]"
                                >
                                  {qty}
                                </span>
                                <button
                                  type="button"
                                  onClick={() =>
                                    updateOptionQuantity(option, "inc")
                                  }
                                  disabled={qty >= maxQty}
                                  aria-label={`Increase quantity for ${option.name}`}
                                  className="inline-flex h-10 w-10 items-center justify-center rounded-lg bg-[#090F24] text-white transition hover:bg-[#1D4ED8] disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-400"
                                >
                                  <Plus className="h-4 w-4" aria-hidden="true" />
                                </button>
                              </div>
                              <span className="text-[11px] text-slate-500">
                                {option.minPerOrder > 1
                                  ? `Min ${option.minPerOrder} · Max ${maxQty} per order`
                                  : `Max ${maxQty} per order`}
                              </span>
                            </div>
                          ) : (
                            <span className="inline-flex min-h-[40px] items-center rounded-xl border border-slate-200 bg-slate-100 px-3.5 py-2 text-xs font-semibold text-slate-600">
                              {option.availability.availabilityLabel}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </section>

          {/* 2. Description & Confirmed Highlights */}
          <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7">
            <h2 className="font-display text-2xl font-bold text-[#090F24]">
              About This Celebration
            </h2>
            <p className="mt-3 whitespace-pre-line text-sm leading-relaxed text-slate-700 sm:text-base">
              {listing.description}
            </p>

            {listing.highlights.length > 0 && (
              <div className="mt-6 border-t border-slate-100 pt-5">
                <h3 className="font-display text-lg font-semibold text-[#090F24]">
                  Confirmed Highlights
                </h3>
                <ul className="mt-3 grid gap-2.5 sm:grid-cols-2">
                  {listing.highlights.map((item, idx) => (
                    <li
                      key={`hl-${idx}`}
                      className="flex items-start gap-2.5 rounded-xl border border-slate-100 bg-slate-50/70 p-3 text-sm text-slate-700"
                    >
                      <Sparkles
                        className="mt-0.5 h-4 w-4 shrink-0 text-[#F97316]"
                        aria-hidden="true"
                      />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {attributeRows.length > 0 && (
              <div className="mt-6 border-t border-slate-100 pt-5">
                <h3 className="font-display text-lg font-semibold text-[#090F24]">
                  Event Specifications
                </h3>
                <dl className="mt-3 grid gap-3 sm:grid-cols-2">
                  {attributeRows.map((attr) => (
                    <div
                      key={attr.key}
                      className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5"
                    >
                      <dt className="text-xs font-medium text-slate-500">
                        {attr.label}
                      </dt>
                      <dd className="mt-0.5 text-sm font-semibold text-[#090F24]">
                        {attr.value}
                      </dd>
                    </div>
                  ))}
                </dl>
              </div>
            )}
          </section>

          {/* 3. Venue & Access */}
          <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7">
            <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
              <div>
                <h2 className="font-display text-2xl font-bold text-[#090F24]">
                  Venue &amp; Gate Access
                </h2>
                <p className="mt-2 text-base font-semibold text-[#090F24]">
                  {listing.venueName}
                </p>
                <p className="mt-1 text-sm text-slate-600">
                  {listing.fullAddress}
                </p>
                {listing.policies.entry && (
                  <p className="mt-3 rounded-xl border border-blue-100 bg-blue-50/70 px-3.5 py-2.5 text-xs font-medium text-slate-800 sm:text-sm">
                    Entry Note: {listing.policies.entry}
                  </p>
                )}
              </div>

              <a
                href={mapHref}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-[#090F24] transition hover:border-[#1D4ED8] hover:text-[#1D4ED8]"
              >
                <MapPin className="h-4 w-4 text-[#F97316]" aria-hidden="true" />
                <span>Open in Google Maps</span>
                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
              </a>
            </div>
          </section>

          {/* 4. Rules, Policies & Support */}
          <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7">
            <h2 className="font-display text-2xl font-bold text-[#090F24]">
              Entry Rules, Policies &amp; Support
            </h2>

            {listing.rules.length > 0 && (
              <div className="mt-4">
                <h3 className="text-sm font-semibold text-[#090F24]">
                  Venue &amp; Safety Guidelines
                </h3>
                <ul className="mt-2.5 space-y-2 text-sm text-slate-700">
                  {listing.rules.map((rule, idx) => (
                    <li key={`rule-${idx}`} className="flex items-start gap-2">
                      <ShieldCheck
                        className="mt-0.5 h-4 w-4 shrink-0 text-[#1D4ED8]"
                        aria-hidden="true"
                      />
                      <span>{rule}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <div className="mt-5 rounded-2xl border border-slate-200 bg-slate-50 p-4">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                Cancellation &amp; Refund Terms
              </p>
              <p className="mt-1.5 text-sm text-slate-700">
                {listing.policies.cancellation ||
                  "Passes are subject to event organizer cancellation & refund rules and FunWindo platform policies."}
              </p>

              <div className="mt-3 flex flex-wrap items-center gap-3 text-xs font-semibold">
                <Link
                  href="/policies/refund"
                  className="text-[#1D4ED8] underline underline-offset-2 hover:text-[#090F24]"
                >
                  Refund &amp; Cancellation Policy
                </Link>
                <Link
                  href="/policies/terms"
                  className="text-[#1D4ED8] underline underline-offset-2 hover:text-[#090F24]"
                >
                  Terms &amp; Conditions
                </Link>
                {(refundPolicy || termsPolicy) && (
                  <button
                    type="button"
                    onClick={() => setShowFullPolicy((prev) => !prev)}
                    className="inline-flex items-center gap-1 text-slate-700 hover:text-[#090F24]"
                  >
                    <span>
                      {showFullPolicy
                        ? "Hide Policy Summary"
                        : "Read Policy Summary"}
                    </span>
                    <ChevronDown
                      className={`h-3.5 w-3.5 transition-transform ${
                        showFullPolicy ? "rotate-180" : ""
                      }`}
                      aria-hidden="true"
                    />
                  </button>
                )}
              </div>

              {showFullPolicy && (refundPolicy || termsPolicy) && (
                <div className="mt-4 space-y-4 border-t border-slate-200 pt-4">
                  {refundPolicy && (
                    <div>
                      <PolicyMarkdown markdown={refundPolicy.contentMarkdown} />
                    </div>
                  )}
                  {termsPolicy && (
                    <div className="border-t border-slate-200 pt-4">
                      <PolicyMarkdown markdown={termsPolicy.contentMarkdown} />
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="mt-5 flex flex-col justify-between gap-4 rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4 sm:flex-row sm:items-center">
              <div>
                <p className="text-sm font-semibold text-[#090F24]">
                  Questions about tables, group bookings, or dress code?
                </p>
                <p className="mt-0.5 text-xs text-slate-600">
                  Organizer: {listing.organizer.brandName} · FunWindo Pune
                  Concierge
                </p>
              </div>
              <WhatsAppSupportButton
                label="WhatsApp Support"
                message={`Hi FunWindo team, I have a question about "${listing.title}" (${listing.slug}).`}
                context={`event_details_${listing.slug}`}
              />
            </div>
          </section>
        </div>

        {/* Desktop Sticky Order Summary Sidebar */}
        <aside className="mt-8 hidden lg:col-span-4 lg:mt-0 lg:block">
          <div className="sticky top-24 rounded-3xl border border-slate-200 bg-white p-6 shadow-md">
            <h2 className="font-display text-xl font-bold text-[#090F24]">
              Pass Summary
            </h2>

            {selections.length === 0 ? (
              <div className="mt-4 space-y-4">
                <p className="text-sm leading-relaxed text-slate-600">
                  {listing.canPurchase
                    ? "Choose one or more pass tiers on the left to review transparent fees, GST, and proceed to instant checkout."
                    : `Passes for this event are currently ${listing.availabilityLabel.toLowerCase()}.`}
                </p>
                {listing.canPurchase ? (
                  <button
                    type="button"
                    onClick={scrollToTickets}
                    className="inline-flex min-h-[48px] w-full items-center justify-center rounded-xl bg-[#090F24] px-5 py-3 text-sm font-semibold text-white transition hover:bg-[#1D4ED8]"
                  >
                    Choose Passes
                  </button>
                ) : (
                  <Link
                    href="/new-year-pune"
                    className="inline-flex min-h-[48px] w-full items-center justify-center rounded-xl bg-[#090F24] px-5 py-3 text-sm font-semibold text-white transition hover:bg-[#1D4ED8]"
                  >
                    Browse Pune NYE Events
                  </Link>
                )}
              </div>
            ) : (
              <div className="mt-4 space-y-4">
                <ul className="divide-y divide-slate-100">
                  {summary.lines.map((line) => (
                    <li
                      key={line.option.id}
                      className="flex items-start justify-between gap-2 py-2.5 text-sm"
                    >
                      <div>
                        <p className="font-semibold text-[#090F24]">
                          {line.quantity} × {line.option.name}
                        </p>
                        <p className="text-xs text-slate-500">
                          {formatInrFromPaise(line.option.pricePaise)} each
                        </p>
                      </div>
                      <span className="fw-tabular font-semibold text-[#090F24]">
                        {formatInrFromPaise(line.lineSubtotalPaise)}
                      </span>
                    </li>
                  ))}
                </ul>

                <div className="space-y-2 border-t border-slate-200 pt-3 text-sm">
                  <div className="flex justify-between text-slate-600">
                    <span>Base Passes ({summary.totalQuantity})</span>
                    <span className="fw-tabular font-medium">
                      {formatInrFromPaise(summary.subtotalPaise)}
                    </span>
                  </div>
                  <div className="flex justify-between text-slate-600">
                    <span>Convenience Fee</span>
                    <span className="fw-tabular font-medium">
                      {formatInrFromPaise(summary.feePaise)}
                    </span>
                  </div>
                  <div className="flex justify-between text-slate-600">
                    <span>Estimated GST</span>
                    <span className="fw-tabular font-medium">
                      {formatInrFromPaise(summary.taxPaise)}
                    </span>
                  </div>
                  <div className="flex justify-between border-t border-slate-200 pt-2.5 text-base font-bold text-[#090F24]">
                    <span>Estimated Payable</span>
                    <span className="fw-tabular">
                      {formatInrFromPaise(summary.totalPaise)}
                    </span>
                  </div>
                </div>

                <p className="text-[11px] leading-relaxed text-slate-500">
                  Final INR total is recalculated and locked securely on the
                  server during checkout.
                </p>

                <button
                  type="button"
                  onClick={handleProceedToCheckout}
                  disabled={navigatingCheckout}
                  className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[#F97316] px-5 py-3 text-base font-semibold text-white shadow-md transition hover:bg-[#EA580C] disabled:opacity-60"
                >
                  <span>
                    {navigatingCheckout ? "Opening Checkout…" : "Book Now"}
                  </span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            )}
          </div>
        </aside>
      </div>

      {/* Sticky Mobile Bottom CTA Bar */}
      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white/95 px-4 py-3 shadow-[0_-8px_24px_rgba(9,15,36,0.12)] backdrop-blur-md lg:hidden">
        <div className="mx-auto flex max-w-2xl items-center justify-between gap-3">
          {listing.canPurchase ? (
            summary.totalQuantity > 0 ? (
              <>
                <div className="min-w-0">
                  <p className="text-xs font-medium text-slate-500">
                    {summary.totalQuantity}{" "}
                    {summary.totalQuantity === 1 ? "Pass" : "Passes"} · Est.
                    Payable
                  </p>
                  <p className="fw-tabular truncate text-lg font-bold text-[#090F24]">
                    {formatInrFromPaise(summary.totalPaise)}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleProceedToCheckout}
                  disabled={navigatingCheckout}
                  className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-2 rounded-xl bg-[#F97316] px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-[#EA580C] disabled:opacity-60"
                >
                  <span>
                    {navigatingCheckout ? "Opening…" : "Book Now"}
                  </span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </button>
              </>
            ) : (
              <>
                <div className="min-w-0">
                  <p className="text-xs font-medium text-slate-500">
                    Passes starting from
                  </p>
                  <p className="fw-tabular truncate text-lg font-bold text-[#090F24]">
                    {listing.startingPricePaise !== null
                      ? formatInrFromPaise(listing.startingPricePaise)
                      : "View Tiers"}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={scrollToTickets}
                  className="inline-flex min-h-[44px] shrink-0 items-center justify-center rounded-xl bg-[#F97316] px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-[#EA580C]"
                >
                  Book Now
                </button>
              </>
            )
          ) : (
            <>
              <div className="min-w-0">
                <p className="text-xs font-medium text-slate-500">
                  Status
                </p>
                <p className="truncate text-sm font-bold text-[#090F24]">
                  {listing.availabilityLabel}
                </p>
              </div>
              <Link
                href="/new-year-pune"
                className="inline-flex min-h-[44px] shrink-0 items-center justify-center rounded-xl bg-[#090F24] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#1D4ED8]"
              >
                Explore Events
              </Link>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
