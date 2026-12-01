import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Sparkles } from "lucide-react";
import { ListingCatalogClient } from "@/components/events/ListingCatalogClient";
import { queryPublicListings } from "@/lib/catalog-queries";
import { parseCatalogSearchParams } from "@/lib/catalog-search-params";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "All Curated Events",
  description:
    "Browse curated New Year 2027 celebrations, DJ nights, rooftop galas, resort retreats, and live music events with verified digital QR passes on FunWindo.",
};

interface EventsPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export default async function EventsPage({ searchParams }: EventsPageProps) {
  const resolvedParams = await searchParams;
  const { filterState, queryFilters } = parseCatalogSearchParams(resolvedParams);

  const [baseCatalog, filteredCatalog] = await Promise.all([
    queryPublicListings({ categorySlug: "events" }),
    queryPublicListings({ ...queryFilters, categorySlug: "events" }),
  ]);

  const eventsCategory = baseCatalog.categories.find(
    (cat) => cat.slug === "events",
  );

  if (!eventsCategory || baseCatalog.listings.length === 0) {
    notFound();
  }

  return (
    <div className="bg-[#F8FAFC]">
      <section className="fw-campaign-backdrop border-b border-white/10 py-10 text-white sm:py-14">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="inline-flex items-center gap-2 rounded-full border border-[#E2B74B]/35 bg-[#1A1038]/85 px-3.5 py-1 text-xs font-medium text-[#E2B74B]">
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            <span>FunWindo Events Directory</span>
          </div>
          <h1 className="mt-3 font-display text-3xl font-bold sm:text-4xl lg:text-5xl">
            {eventsCategory.name}
          </h1>
          {eventsCategory.description && (
            <p className="mt-3 max-w-2xl text-sm leading-relaxed text-slate-200 sm:text-base">
              {eventsCategory.description}
            </p>
          )}
        </div>
      </section>

      <ListingCatalogClient
        initialListings={filteredCatalog.listings}
        baseFacets={baseCatalog.facets}
        subcategories={eventsCategory.subcategories}
        initialFilters={filterState}
        basePath="/events"
        lockedCategorySlug="events"
        emptyStateCtaLabel="Show All Events"
      />
    </div>
  );
}
