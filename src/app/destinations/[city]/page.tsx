import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { MapPin } from "lucide-react";
import { ListingCatalogClient } from "@/components/events/ListingCatalogClient";
import { getDestinationCatalogData } from "@/lib/catalog-queries";
import { parseCatalogSearchParams } from "@/lib/catalog-search-params";

export const dynamic = "force-dynamic";

interface DestinationPageProps {
  params: Promise<{ city: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export async function generateMetadata({
  params,
}: DestinationPageProps): Promise<Metadata> {
  const { city } = await params;
  const data = await getDestinationCatalogData(city, {});
  if (!data) {
    return {
      title: "Destination Unavailable",
      robots: { index: false, follow: false },
    };
  }

  return {
    title: `Celebrations & Events in ${data.cityName}`,
    description: `Explore ${data.totalInCity} curated New Year 2027 celebrations and events in ${data.cityName} on FunWindo.com.`,
    openGraph: {
      title: `Celebrations in ${data.cityName} | FunWindo.com`,
      description: `Verified venues, transparent INR passes, and instant digital QR tickets in ${data.cityName}.`,
      images: [
        {
          url: "/posters/kopa-nye-galaxia.svg",
          width: 1200,
          height: 800,
          alt: `FunWindo ${data.cityName}`,
        },
      ],
    },
  };
}

export default async function DestinationCityPage({
  params,
  searchParams,
}: DestinationPageProps) {
  const [{ city }, resolvedSearchParams] = await Promise.all([
    params,
    searchParams,
  ]);
  const { filterState, queryFilters } =
    parseCatalogSearchParams(resolvedSearchParams);
  const data = await getDestinationCatalogData(city, queryFilters);

  if (!data) {
    notFound();
  }

  return (
    <div className="bg-[#F8FAFC]">
      <section className="fw-campaign-backdrop border-b border-white/10 py-10 text-white sm:py-14">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="inline-flex items-center gap-2 rounded-full border border-[#E2B74B]/35 bg-[#1A1038]/85 px-3.5 py-1 text-xs font-medium text-[#E2B74B]">
            <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Destination Guide</span>
          </div>
          <h1 className="mt-3 font-display text-3xl font-bold sm:text-4xl lg:text-5xl">
            Celebrations in {data.cityName}
          </h1>
          <p className="mt-3 max-w-2xl text-sm leading-relaxed text-slate-200 sm:text-base">
            Explore {data.totalInCity} curated{" "}
            {data.totalInCity === 1 ? "experience" : "experiences"} across{" "}
            {data.cityName} with verified partners and instant QR entry passes.
          </p>
        </div>
      </section>

      <ListingCatalogClient
        initialListings={data.catalog.listings}
        baseFacets={data.facets}
        subcategories={data.subcategories}
        initialFilters={{ ...filterState, city: data.cityName }}
        basePath={`/destinations/${encodeURIComponent(city)}`}
        lockedCity={data.cityName}
        emptyStateCtaLabel={`Show All ${data.cityName} Listings`}
      />
    </div>
  );
}
