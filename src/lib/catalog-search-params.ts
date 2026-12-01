import type { PublicCatalogFilters } from "./catalog-queries";

export interface CatalogFilterState {
  q: string;
  city: string;
  locality: string;
  subcategory: string;
  ticketType: string;
  minPrice: string;
  maxPrice: string;
  date: string;
  sort: string;
}

function getSingleParam(
  value: string | string[] | undefined,
): string {
  if (Array.isArray(value)) {
    return (value[0] ?? "").trim();
  }
  return (value ?? "").trim();
}

export function parseRupeesInputToPaise(raw: string): number | null {
  const clean = raw.trim();
  if (!clean) {
    return null;
  }
  const num = Number.parseFloat(clean);
  if (!Number.isFinite(num) || num < 0) {
    return null;
  }
  return Math.round(num * 100);
}

export function parseCatalogSearchParams(
  params: Record<string, string | string[] | undefined>,
): {
  filterState: CatalogFilterState;
  queryFilters: PublicCatalogFilters;
} {
  const q = getSingleParam(params.q);
  const city = getSingleParam(params.city);
  const locality = getSingleParam(params.locality);
  const subcategory = getSingleParam(params.subcategory);
  const ticketType = getSingleParam(params.ticketType);
  const minPrice = getSingleParam(params.minPrice);
  const maxPrice = getSingleParam(params.maxPrice);
  const date = getSingleParam(params.date);
  const sort = getSingleParam(params.sort) || "recommended";

  return {
    filterState: {
      q,
      city,
      locality,
      subcategory,
      ticketType,
      minPrice,
      maxPrice,
      date,
      sort,
    },
    queryFilters: {
      q: q || null,
      city: city || null,
      locality: locality || null,
      subcategorySlug: subcategory || null,
      ticketType: ticketType || null,
      minPricePaise: parseRupeesInputToPaise(minPrice),
      maxPricePaise: parseRupeesInputToPaise(maxPrice),
      date: date || null,
      sort,
    },
  };
}
