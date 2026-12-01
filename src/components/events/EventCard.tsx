"use client";

import { useState } from "react";
import Link from "next/link";
import { Calendar, Clock, MapPin, Sparkles } from "lucide-react";
import { ShareButton } from "@/components/events/ShareButton";
import {
  formatIstEventDate,
  formatIstTimeRange,
  getAvailabilityBadgeClasses,
  type PublicListingCardItem,
} from "@/lib/catalog-types";
import { formatInrFromPaise } from "@/lib/pricing";

export interface EventCardProps {
  listing: PublicListingCardItem;
  priority?: boolean;
}

export function EventCard({ listing, priority = false }: EventCardProps) {
  const [imageFailed, setImageFailed] = useState(false);

  const posterSrc = !imageFailed
    ? listing.posterUrl || "/posters/kopa-nye-galaxia.svg"
    : null;

  const badgeClass = getAvailabilityBadgeClasses(listing.availabilityLabel);
  const formattedDate = formatIstEventDate(listing.startAt);
  const formattedTime = formatIstTimeRange(listing.startAt, listing.endAt);
  const priceText =
    listing.startingPricePaise !== null
      ? formatInrFromPaise(listing.startingPricePaise)
      : "Pricing TBA";

  const tierPreviewNames = Array.from(
    new Set(listing.options.map((opt) => opt.name)),
  ).slice(0, 3);

  return (
    <article className="group flex h-full flex-col overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-sm transition-shadow duration-200 hover:shadow-xl">
      <Link
        href={`/events/${listing.slug}`}
        className="relative block aspect-[3/2] w-full overflow-hidden bg-[#090F24]"
      >
        {posterSrc ? (
          <img
            src={posterSrc}
            alt={listing.title}
            loading={priority ? "eager" : "lazy"}
            onError={() => setImageFailed(true)}
            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
          />
        ) : (
          <div className="flex h-full w-full flex-col items-center justify-center bg-gradient-to-br from-[#090F24] via-[#1A1038] to-[#1D4ED8] p-6 text-center text-white">
            <Sparkles className="h-8 w-8 text-[#E2B74B]" aria-hidden="true" />
            <span className="mt-2 font-display text-lg font-semibold">
              {listing.title}
            </span>
          </div>
        )}

        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-[#090F24]/80 via-[#090F24]/25 to-transparent" />

        <div className="absolute left-3 top-3 flex flex-wrap items-center gap-2">
          <span
            className={`inline-flex items-center rounded-full px-3 py-1 text-xs font-semibold shadow-sm backdrop-blur-sm ${badgeClass}`}
          >
            {listing.availabilityLabel}
          </span>
        </div>

        <div className="absolute right-3 top-3">
          <span className="inline-flex items-center rounded-full border border-white/20 bg-[#090F24]/80 px-2.5 py-1 text-[11px] font-medium text-slate-100 backdrop-blur-sm">
            {listing.subcategory?.name || listing.category.name}
          </span>
        </div>

        {listing.isSample && (
          <div className="absolute bottom-2.5 left-3">
            <span className="inline-flex items-center rounded-full border border-[#E2B74B]/40 bg-[#090F24]/85 px-2.5 py-0.5 text-[11px] font-medium text-[#E2B74B] backdrop-blur-sm">
              Sample Preview Listing
            </span>
          </div>
        )}
      </Link>

      <div className="flex flex-1 flex-col p-4 sm:p-5">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-medium text-slate-600">
          <span className="inline-flex items-center gap-1.5 text-[#1D4ED8]">
            <Calendar className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>{formattedDate}</span>
          </span>
          <span className="inline-flex items-center gap-1.5 text-slate-500">
            <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>{formattedTime}</span>
          </span>
        </div>

        <h3 className="mt-2 font-display text-xl font-semibold leading-snug text-[#090F24]">
          <Link
            href={`/events/${listing.slug}`}
            className="line-clamp-2 transition hover:text-[#1D4ED8]"
          >
            {listing.title}
          </Link>
        </h3>

        <p className="mt-1.5 flex items-start gap-1.5 text-xs font-medium text-slate-600 sm:text-sm">
          <MapPin
            className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#F97316]"
            aria-hidden="true"
          />
          <span className="line-clamp-1">
            {listing.venueName}
            {listing.locality ? ` · ${listing.locality}` : ""}, {listing.city}
          </span>
        </p>

        {listing.subtitle && (
          <p className="mt-2 line-clamp-2 text-sm leading-relaxed text-slate-600">
            {listing.subtitle}
          </p>
        )}

        {tierPreviewNames.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-1.5">
            {tierPreviewNames.map((tierName) => (
              <span
                key={tierName}
                className="rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-medium text-slate-700"
              >
                {tierName}
              </span>
            ))}
          </div>
        )}

        <div className="mt-auto flex items-center justify-between gap-2 border-t border-slate-100 pt-4">
          <div className="min-w-0">
            <p className="text-[11px] font-medium text-slate-500">
              {listing.startingPricePaise !== null ? "Passes from" : "Pass Pricing"}
            </p>
            <p className="fw-tabular truncate font-sans text-lg font-bold text-[#090F24]">
              {priceText}
            </p>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <ShareButton
              slug={listing.slug}
              title={listing.title}
              venueName={listing.venueName}
              locality={listing.locality}
              listingId={listing.id}
              variant="compact"
            />
            <Link
              href={`/events/${listing.slug}`}
              className="inline-flex min-h-[44px] items-center justify-center rounded-xl bg-[#090F24] px-4 py-2 text-sm font-semibold text-white transition hover:bg-[#1D4ED8]"
            >
              View Details
            </Link>
          </div>
        </div>
      </div>
    </article>
  );
}
