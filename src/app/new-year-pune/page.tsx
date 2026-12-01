import type { Metadata } from "next";
import { CalendarDays, MapPin, ShieldCheck } from "lucide-react";
import { ListingCatalogClient } from "@/components/events/ListingCatalogClient";
import { queryPublicListings } from "@/lib/catalog-queries";
import { parseCatalogSearchParams } from "@/lib/catalog-search-params";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Find Your New Year Party in Pune! | New Year 2027",
  description:
    "Explore celebrations happening on 31 December 2026 across Pune. Filter by Koregaon Park, Hinjawadi, Wakad, Baner, Viman Nagar, and Mulshi and book verified QR passes.",
  openGraph: {
    title: "Find Your New Year Party in Pune! | FunWindo.com",
    description:
      "Explore New Year 2027 celebrations happening on 31 December 2026 in Pune with transparent INR pricing and instant QR passes.",
    images: [
      {
        url: "/posters/kopa-nye-galaxia.svg",
        width: 1200,
        height: 800,
        alt: "Pune New Year 2027 Celebrations on FunWindo",
      },
    ],
  },
};

interface NewYearPunePageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export default async function NewYearPunePage({
  searchParams,
}: NewYearPunePageProps) {
  const resolvedParams = await searchParams;
  const { filterState, queryFilters } = parseCatalogSearchParams(resolvedParams);

  const [baseCatalog, filteredCatalog] = await Promise.all([
    queryPublicListings({
      categorySlug: "events",
      city: "Pune",
    }),
    queryPublicListings({
      ...queryFilters,
      categorySlug: "events",
      city: "Pune",
    }),
  ]);

  const eventsCategory = baseCatalog.categories.find(
    (cat) => cat.slug === "events",
  );

  return (
    <div className="bg-[#F8FAFC]">
      <section className="fw-campaign-backdrop border-b border-white/10 py-10 text-white sm:py-14">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="inline-flex items-center gap-2 rounded-full border border-[#E2B74B]/35 bg-[#1A1038]/85 px-3.5 py-1 text-xs font-medium text-[#E2B74B]">
            <CalendarDays className="h-3.5 w-3.5" aria-hidden="true" />
            <span>31 December 2026 · Pune Edition</span>
          </div>

          <h1 className="mt-3 font-display text-3xl font-bold tracking-tight sm:text-4xl lg:text-5xl">
            Find Your New Year Party in Pune!
          </h1>
          <p className="mt-3 max-w-2xl text-base leading-relaxed text-slate-200 sm:text-lg">
            Explore celebrations happening on 31 December 2026.
          </p>

          <div className="mt-6 flex flex-wrap items-center gap-x-6 gap-y-2 text-xs font-medium text-slate-300 sm:text-sm">
            <span className="inline-flex items-center gap-1.5">
              <MapPin className="h-4 w-4 text-[#F97316]" aria-hidden="true" />
              <span>
                {baseCatalog.facets.localities.length} Pune Neighbourhoods
              </span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <ShieldCheck
                className="h-4 w-4 text-[#E2B74B]"
                aria-hidden="true"
              />
              <span>
                {baseCatalog.listings.length} Verified NYE{" "}
                {baseCatalog.listings.length === 1 ? "Event" : "Events"}
              </span>
            </span>
          </div>
        </div>
      </section>

      <ListingCatalogClient
        initialListings={filteredCatalog.listings}
        baseFacets={baseCatalog.facets}
        subcategories={eventsCategory?.subcategories ?? []}
        initialFilters={{ ...filterState, city: "Pune" }}
        basePath="/new-year-pune"
        lockedCategorySlug="events"
        lockedCity="Pune"
        emptyStateCtaLabel="Show All Pune NYE Events"
      />
    </div>
  );
}
