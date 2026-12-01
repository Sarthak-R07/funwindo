import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CalendarDays, Sparkles } from "lucide-react";
import { ListingCatalogClient } from "@/components/events/ListingCatalogClient";
import { getCategoryCatalogData } from "@/lib/catalog-queries";
import { parseCatalogSearchParams } from "@/lib/catalog-search-params";

export interface CategoryCatalogViewProps {
  slug: string;
  basePath: string;
  searchParams: Record<string, string | string[] | undefined>;
}

export async function buildCategoryMetadata(slug: string): Promise<Metadata> {
  const data = await getCategoryCatalogData(slug, {});
  if (!data) {
    return {
      title: "Category Unavailable",
      robots: { index: false, follow: false },
    };
  }

  const title = data.category.seoTitle || data.category.name;
  const description =
    data.category.seoDescription ||
    data.category.description ||
    `Explore ${data.category.name} listings on FunWindo.com.`;
  const ogImage = data.category.bannerUrl || "/posters/kopa-nye-galaxia.svg";

  return {
    title,
    description,
    openGraph: {
      title,
      description,
      images: [
        {
          url: ogImage,
          width: 1200,
          height: 800,
          alt: data.category.name,
        },
      ],
    },
  };
}

export async function CategoryCatalogView({
  slug,
  basePath,
  searchParams,
}: CategoryCatalogViewProps) {
  const { filterState, queryFilters } = parseCatalogSearchParams(searchParams);
  const data = await getCategoryCatalogData(slug, queryFilters);

  if (!data) {
    notFound();
  }

  return (
    <div className="bg-[#F8FAFC]">
      <section className="fw-campaign-backdrop border-b border-white/10 py-10 text-white sm:py-14">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="inline-flex items-center gap-2 rounded-full border border-[#E2B74B]/35 bg-[#1A1038]/85 px-3.5 py-1 text-xs font-medium text-[#E2B74B]">
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Curated FunWindo Category</span>
          </div>
          <h1 className="mt-3 font-display text-3xl font-bold sm:text-4xl lg:text-5xl">
            {data.category.name}
          </h1>
          {data.category.description && (
            <p className="mt-3 max-w-2xl text-sm leading-relaxed text-slate-200 sm:text-base">
              {data.category.description}
            </p>
          )}
          <div className="mt-5 flex flex-wrap items-center gap-4 text-xs font-medium text-slate-300 sm:text-sm">
            <span className="inline-flex items-center gap-1.5">
              <CalendarDays
                className="h-4 w-4 text-[#F97316]"
                aria-hidden="true"
              />
              <span>
                {data.totalInCategory} published{" "}
                {data.totalInCategory === 1 ? "listing" : "listings"}
              </span>
            </span>
          </div>
        </div>
      </section>

      <ListingCatalogClient
        initialListings={data.catalog.listings}
        baseFacets={data.facets}
        subcategories={data.category.subcategories}
        initialFilters={filterState}
        basePath={basePath}
        lockedCategorySlug={data.category.slug}
        emptyStateCtaLabel={`Show All ${data.category.name}`}
      />
    </div>
  );
}
