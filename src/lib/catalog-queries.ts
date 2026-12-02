import { Prisma } from "@/generated/prisma/client";
import { AuthorizationStatus, ListingStatus } from "@/generated/prisma/enums";
import {
  computeListingAvailability,
  computeOptionAvailability,
  getActiveReservedQuantities,
  releaseExpiredReservations,
} from "./availability";
import type {
  CatalogFacets,
  CategoryAttributeDefinition,
  PublicCategoryNavItem,
  PublicListingCardItem,
  PublicListingDetail,
  PublicOptionSummary,
  PublicSubcategoryItem,
} from "./catalog-types";
import { isShowcasePreviewMode } from "./env";
import prisma from "./prisma";
import {
  filterShowcaseListings,
  SHOWCASE_EVENT_SUBCATEGORIES,
  SHOWCASE_LISTINGS,
  SHOWCASE_NAV_CATEGORIES,
  SHOWCASE_POLICIES,
} from "./showcase-data";

export interface PublicCatalogFilters {
  city?: string | null;
  locality?: string | null;
  categorySlug?: string | null;
  subcategorySlug?: string | null;
  ticketType?: string | null;
  minPricePaise?: number | null;
  maxPricePaise?: number | null;
  date?: string | null;
  featured?: boolean;
  q?: string | null;
  sort?: string | null;
}

export interface CatalogCategorySummary {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  icon: string | null;
  bannerUrl: string | null;
  defaultBookingType: string;
  seoTitle: string | null;
  seoDescription: string | null;
  subcategories: PublicSubcategoryItem[];
}

export interface PublicCatalogQueryResult {
  listings: PublicListingCardItem[];
  categories: CatalogCategorySummary[];
  facets: CatalogFacets;
  hasSampleListings: boolean;
}

export interface SitePolicyDto {
  key: string;
  title: string;
  contentMarkdown: string;
  updatedAt: string;
}

function normalizeStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return value.filter((item): item is string => typeof item === "string");
}

function normalizeStringRecord(value: unknown): Record<string, string> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return {};
  }
  const clean: Record<string, string> = {};
  for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
    if (typeof val === "string" && val.trim().length > 0) {
      clean[key] = val.trim();
    }
  }
  return clean;
}

function normalizeUnknownRecord(value: unknown): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return {};
  }
  return value as Record<string, unknown>;
}

function normalizeAttributeSchema(
  value: unknown,
): CategoryAttributeDefinition[] {
  if (!Array.isArray(value)) {
    return [];
  }
  const defs: CategoryAttributeDefinition[] = [];
  for (const item of value) {
    if (typeof item !== "object" || item === null) {
      continue;
    }
    const candidate = item as Record<string, unknown>;
    const key = typeof candidate.key === "string" ? candidate.key.trim() : "";
    const label =
      typeof candidate.label === "string" ? candidate.label.trim() : "";
    const type = candidate.type;
    if (
      key &&
      label &&
      (type === "text" ||
        type === "boolean" ||
        type === "select" ||
        type === "number")
    ) {
      defs.push({
        key,
        label,
        type,
        options: Array.isArray(candidate.options)
          ? candidate.options.filter(
              (opt): opt is string => typeof opt === "string",
            )
          : undefined,
      });
    }
  }
  return defs;
}

function buildPublicOptionSummary(
  option: {
    id: string;
    sku: string;
    name: string;
    description: string | null;
    inclusions: unknown;
    pricePaise: number;
    taxRateBps: number;
    feePaise: number;
    totalInventory: number;
    soldCount: number;
    saleStartAt: Date | null;
    saleEndAt: Date | null;
    isActive: boolean;
    minPerOrder: number;
    maxPerOrder: number;
    validityNote: string | null;
  },
  activeReservedCount: number,
  now: Date,
): PublicOptionSummary {
  const availability = computeOptionAvailability(
    option,
    activeReservedCount,
    now,
  );
  return {
    id: option.id,
    sku: option.sku,
    name: option.name,
    description: option.description,
    inclusions: normalizeStringArray(option.inclusions),
    pricePaise: option.pricePaise,
    taxRateBps: option.taxRateBps,
    feePaise: option.feePaise,
    minPerOrder: option.minPerOrder,
    maxPerOrder: option.maxPerOrder,
    validityNote: option.validityNote,
    saleStartAt: option.saleStartAt?.toISOString() ?? null,
    saleEndAt: option.saleEndAt?.toISOString() ?? null,
    availability,
  };
}

/**
 * Loads active storefront categories along with published authorized listing
 * counts so navigation hides empty categories per marketplace rules.
 */
export async function getPublicNavigationCategories(): Promise<
  PublicCategoryNavItem[]
> {
  if (isShowcasePreviewMode()) {
    return SHOWCASE_NAV_CATEGORIES;
  }
  try {
    const [categories, groupedCounts] = await Promise.all([
      prisma.category.findMany({
        where: { isActive: true },
        orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
        select: {
          id: true,
          slug: true,
          name: true,
          icon: true,
          defaultBookingType: true,
        },
      }),
      prisma.listing.groupBy({
        by: ["categoryId"],
        where: {
          status: ListingStatus.PUBLISHED,
          organizer: {
            isActive: true,
            authorizationStatus: AuthorizationStatus.AUTHORIZED,
          },
        },
        _count: {
          _all: true,
        },
      }),
    ]);

    const countByCategoryId = new Map<string, number>();
    for (const row of groupedCounts) {
      countByCategoryId.set(row.categoryId, row._count._all);
    }

    return categories.map((cat) => ({
      id: cat.id,
      slug: cat.slug,
      name: cat.name,
      icon: cat.icon,
      defaultBookingType: cat.defaultBookingType,
      listingCount: countByCategoryId.get(cat.id) ?? 0,
    }));
  } catch (error) {
    console.warn("[catalog-queries] Unable to fetch navigation categories:", error);
    return [];
  }
}

export async function queryPublicListings(
  filters: PublicCatalogFilters = {},
): Promise<PublicCatalogQueryResult> {
  if (isShowcasePreviewMode()) {
    return filterShowcaseListings(filters);
  }
  const now = new Date();
  await releaseExpiredReservations(prisma, now);

  const city = filters.city?.trim() || null;
  const locality = filters.locality?.trim() || null;
  const categorySlug = filters.categorySlug?.trim() || null;
  const subcategorySlug = filters.subcategorySlug?.trim() || null;
  const ticketTypeFilter = filters.ticketType?.trim().toLowerCase() || null;
  const minPricePaise = filters.minPricePaise ?? null;
  const maxPricePaise = filters.maxPricePaise ?? null;
  const dateFilter = filters.date?.trim() || null;
  const q = filters.q?.trim() || null;
  const sort = filters.sort?.trim() || "recommended";

  const where: Prisma.ListingWhereInput = {
    status: ListingStatus.PUBLISHED,
    category: {
      isActive: true,
      ...(categorySlug ? { slug: categorySlug } : {}),
    },
    organizer: {
      isActive: true,
      authorizationStatus: AuthorizationStatus.AUTHORIZED,
    },
  };

  if (city) {
    where.city = { equals: city, mode: "insensitive" };
  }
  if (locality) {
    where.locality = { equals: locality, mode: "insensitive" };
  }
  if (subcategorySlug) {
    where.subcategory = {
      slug: subcategorySlug,
      isActive: true,
    };
  }
  if (filters.featured) {
    where.isFeatured = true;
  }
  if (q) {
    where.OR = [
      { title: { contains: q, mode: "insensitive" } },
      { subtitle: { contains: q, mode: "insensitive" } },
      { venueName: { contains: q, mode: "insensitive" } },
      { locality: { contains: q, mode: "insensitive" } },
      { description: { contains: q, mode: "insensitive" } },
    ];
  }
  if (dateFilter && /^\d{4}-\d{2}-\d{2}$/.test(dateFilter)) {
    const dayStart = new Date(`${dateFilter}T00:00:00+05:30`);
    const dayEnd = new Date(`${dateFilter}T23:59:59.999+05:30`);
    if (!Number.isNaN(dayStart.getTime()) && !Number.isNaN(dayEnd.getTime())) {
      where.startAt = {
        gte: dayStart,
        lte: dayEnd,
      };
    }
  }

  const [categories, rawListings] = await Promise.all([
    prisma.category.findMany({
      where: { isActive: true },
      orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
      select: {
        id: true,
        slug: true,
        name: true,
        description: true,
        icon: true,
        bannerUrl: true,
        defaultBookingType: true,
        seoTitle: true,
        seoDescription: true,
        subcategories: {
          where: { isActive: true },
          orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
          select: {
            id: true,
            slug: true,
            name: true,
          },
        },
      },
    }),
    prisma.listing.findMany({
      where,
      orderBy: [{ isFeatured: "desc" }, { createdAt: "desc" }],
      include: {
        category: {
          select: { id: true, slug: true, name: true },
        },
        subcategory: {
          select: { id: true, slug: true, name: true },
        },
        organizer: {
          select: {
            id: true,
            brandName: true,
            authorizationStatus: true,
          },
        },
        options: {
          where: { isActive: true },
          orderBy: { sortOrder: "asc" },
        },
      },
    }),
  ]);

  const allOptionIds = rawListings.flatMap((listing) =>
    listing.options.map((opt) => opt.id),
  );
  const activeReservedMap = await getActiveReservedQuantities(
    prisma,
    allOptionIds,
    now,
  );

  const enrichedListings: PublicListingCardItem[] = rawListings
    .map((listing) => {
      const optionViews = listing.options.map((option) =>
        buildPublicOptionSummary(
          option,
          activeReservedMap.get(option.id) ?? 0,
          now,
        ),
      );

      const listingAvailability = computeListingAvailability(
        listing,
        optionViews.map((ov) => ov.availability),
        now,
      );

      return {
        id: listing.id,
        slug: listing.slug,
        title: listing.title,
        subtitle: listing.subtitle,
        bookingType: listing.bookingType,
        isFeatured: listing.isFeatured,
        isSample: listing.isSample,
        city: listing.city,
        locality: listing.locality,
        venueName: listing.venueName,
        posterUrl: listing.posterUrl,
        startAt: listing.startAt?.toISOString() ?? null,
        endAt: listing.endAt?.toISOString() ?? null,
        category: listing.category,
        subcategory: listing.subcategory,
        organizer: {
          id: listing.organizer.id,
          brandName: listing.organizer.brandName,
          authorizationStatus: listing.organizer.authorizationStatus,
        },
        availabilityLabel: listingAvailability.availabilityLabel,
        canPurchase: listingAvailability.canPurchase,
        startingPricePaise: listingAvailability.startingPricePaise,
        totalRemainingInventory: listingAvailability.totalRemainingInventory,
        createdAt: listing.createdAt.toISOString(),
        options: optionViews,
      };
    })
    .filter((listing) => {
      if (ticketTypeFilter) {
        const matchesTier = listing.options.some((opt) =>
          opt.name.toLowerCase().includes(ticketTypeFilter),
        );
        if (!matchesTier) {
          return false;
        }
      }
      if (minPricePaise !== null) {
        if (
          listing.startingPricePaise === null ||
          listing.startingPricePaise < minPricePaise
        ) {
          return false;
        }
      }
      if (maxPricePaise !== null) {
        if (
          listing.startingPricePaise === null ||
          listing.startingPricePaise > maxPricePaise
        ) {
          return false;
        }
      }
      return true;
    });

  enrichedListings.sort((a, b) => {
    if (sort === "price_asc") {
      return (
        (a.startingPricePaise ?? Number.MAX_SAFE_INTEGER) -
        (b.startingPricePaise ?? Number.MAX_SAFE_INTEGER)
      );
    }
    if (sort === "price_desc") {
      return (b.startingPricePaise ?? 0) - (a.startingPricePaise ?? 0);
    }
    if (sort === "newest") {
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    }
    if (sort === "date_asc") {
      const aTime = a.startAt
        ? new Date(a.startAt).getTime()
        : Number.MAX_SAFE_INTEGER;
      const bTime = b.startAt
        ? new Date(b.startAt).getTime()
        : Number.MAX_SAFE_INTEGER;
      return aTime - bTime;
    }
    if (a.isFeatured !== b.isFeatured) {
      return a.isFeatured ? -1 : 1;
    }
    if (a.canPurchase !== b.canPurchase) {
      return a.canPurchase ? -1 : 1;
    }
    return (
      (a.startingPricePaise ?? Number.MAX_SAFE_INTEGER) -
      (b.startingPricePaise ?? Number.MAX_SAFE_INTEGER)
    );
  });

  const cities = Array.from(
    new Set(enrichedListings.map((l) => l.city).filter(Boolean)),
  ).sort();
  const localities = Array.from(
    new Set(
      enrichedListings
        .map((l) => l.locality)
        .filter((loc): loc is string => Boolean(loc)),
    ),
  ).sort();
  const ticketTypes = Array.from(
    new Set(enrichedListings.flatMap((l) => l.options.map((o) => o.name))),
  );

  return {
    listings: enrichedListings,
    categories,
    facets: {
      cities,
      localities,
      ticketTypes,
    },
    hasSampleListings: enrichedListings.some((l) => l.isSample),
  };
}

export async function getHomepageData() {
  if (isShowcasePreviewMode()) {
    const catalog = filterShowcaseListings({
      categorySlug: "events",
      sort: "recommended",
    });
    return {
      categories: SHOWCASE_EVENT_SUBCATEGORIES,
      featuredEvents: catalog.listings.slice(0, 10),
      totalPublishedEvents: catalog.listings.length,
      hasSampleListings: false,
      localities: catalog.facets.localities,
    };
  }
  const [catalog, eventSubcategories, subcatCounts] = await Promise.all([
    queryPublicListings({
      categorySlug: "events",
      sort: "recommended",
    }),
    prisma.subcategory.findMany({
      where: {
        isActive: true,
        category: {
          slug: "events",
          isActive: true,
        },
      },
      orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
      select: {
        id: true,
        slug: true,
        name: true,
      },
    }),
    prisma.listing.groupBy({
      by: ["subcategoryId"],
      where: {
        status: ListingStatus.PUBLISHED,
        category: { slug: "events", isActive: true },
        organizer: {
          isActive: true,
          authorizationStatus: AuthorizationStatus.AUTHORIZED,
        },
      },
      _count: {
        _all: true,
      },
    }),
  ]);

  const countBySubcat = new Map<string, number>();
  for (const row of subcatCounts) {
    if (row.subcategoryId) {
      countBySubcat.set(row.subcategoryId, row._count._all);
    }
  }

  const categoriesWithCounts: PublicSubcategoryItem[] = eventSubcategories.map(
    (sub) => ({
      ...sub,
      listingCount: countBySubcat.get(sub.id) ?? 0,
    }),
  );

  const featuredOnly = catalog.listings.filter((item) => item.isFeatured);
  const nonFeatured = catalog.listings.filter((item) => !item.isFeatured);
  const featuredEvents =
    featuredOnly.length >= 6
      ? featuredOnly.slice(0, 10)
      : [...featuredOnly, ...nonFeatured].slice(0, 10);

  return {
    categories: categoriesWithCounts,
    featuredEvents,
    totalPublishedEvents: catalog.listings.length,
    hasSampleListings: featuredEvents.some((item) => item.isSample),
    localities: catalog.facets.localities,
  };
}

export async function getSitePolicyByKey(
  rawKey: string,
): Promise<SitePolicyDto | null> {
  const key = rawKey.trim().toUpperCase();
  if (!key) {
    return null;
  }
  if (isShowcasePreviewMode()) {
    return SHOWCASE_POLICIES[key] ?? null;
  }
  const policy = await prisma.sitePolicy.findUnique({
    where: { key },
    select: {
      key: true,
      title: true,
      contentMarkdown: true,
      updatedAt: true,
    },
  });
  if (!policy) {
    return null;
  }
  return {
    key: policy.key,
    title: policy.title,
    contentMarkdown: policy.contentMarkdown,
    updatedAt: policy.updatedAt.toISOString(),
  };
}

export async function getAllSitePolicySummaries(): Promise<
  Array<{ key: string; title: string }>
> {
  if (isShowcasePreviewMode()) {
    return Object.values(SHOWCASE_POLICIES).map((p) => ({
      key: p.key,
      title: p.title,
    }));
  }
  return prisma.sitePolicy.findMany({
    orderBy: { key: "asc" },
    select: {
      key: true,
      title: true,
    },
  });
}

export async function getSitePoliciesByKeys(
  rawKeys: string[],
): Promise<Record<string, SitePolicyDto>> {
  const keys = Array.from(
    new Set(
      rawKeys.map((k) => k.trim().toUpperCase()).filter((k) => k.length > 0),
    ),
  );
  if (keys.length === 0) {
    return {};
  }
  if (isShowcasePreviewMode()) {
    const result: Record<string, SitePolicyDto> = {};
    for (const key of keys) {
      if (SHOWCASE_POLICIES[key]) {
        result[key] = SHOWCASE_POLICIES[key];
      }
    }
    return result;
  }
  const rows = await prisma.sitePolicy.findMany({
    where: { key: { in: keys } },
    select: {
      key: true,
      title: true,
      contentMarkdown: true,
      updatedAt: true,
    },
  });
  const result: Record<string, SitePolicyDto> = {};
  for (const row of rows) {
    result[row.key] = {
      key: row.key,
      title: row.title,
      contentMarkdown: row.contentMarkdown,
      updatedAt: row.updatedAt.toISOString(),
    };
  }
  return result;
}

export async function getPublishedListingDetailBySlug(
  slug: string,
): Promise<PublicListingDetail | null> {
  const cleanSlug = slug.trim();
  if (!cleanSlug) {
    return null;
  }
  if (isShowcasePreviewMode()) {
    return SHOWCASE_LISTINGS.find((l) => l.slug === cleanSlug) ?? null;
  }

  const now = new Date();
  await releaseExpiredReservations(prisma, now);

  const listing = await prisma.listing.findUnique({
    where: { slug: cleanSlug },
    include: {
      category: {
        select: {
          id: true,
          slug: true,
          name: true,
          isActive: true,
          attributeSchema: true,
        },
      },
      subcategory: {
        select: { id: true, slug: true, name: true },
      },
      organizer: {
        select: {
          id: true,
          brandName: true,
          contactName: true,
          contactEmail: true,
          contactPhone: true,
          authorizationStatus: true,
          isActive: true,
        },
      },
      options: {
        where: { isActive: true },
        orderBy: { sortOrder: "asc" },
      },
    },
  });

  if (
    !listing ||
    listing.status !== ListingStatus.PUBLISHED ||
    !listing.category.isActive ||
    !listing.organizer.isActive ||
    listing.organizer.authorizationStatus !== AuthorizationStatus.AUTHORIZED
  ) {
    return null;
  }

  const optionIds = listing.options.map((opt) => opt.id);
  const activeReservedMap = await getActiveReservedQuantities(
    prisma,
    optionIds,
    now,
  );

  const optionViews = listing.options.map((option) =>
    buildPublicOptionSummary(
      option,
      activeReservedMap.get(option.id) ?? 0,
      now,
    ),
  );

  const listingAvailability = computeListingAvailability(
    listing,
    optionViews.map((ov) => ov.availability),
    now,
  );

  return {
    id: listing.id,
    slug: listing.slug,
    title: listing.title,
    subtitle: listing.subtitle,
    description: listing.description,
    bookingType: listing.bookingType,
    status: listing.status,
    isFeatured: listing.isFeatured,
    isSample: listing.isSample,
    city: listing.city,
    locality: listing.locality,
    venueName: listing.venueName,
    fullAddress: listing.fullAddress,
    mapUrl: listing.mapUrl,
    latitude: listing.latitude,
    longitude: listing.longitude,
    posterUrl: listing.posterUrl,
    galleryUrls: normalizeStringArray(listing.galleryUrls),
    startAt: listing.startAt?.toISOString() ?? null,
    endAt: listing.endAt?.toISOString() ?? null,
    highlights: normalizeStringArray(listing.highlights),
    rules: normalizeStringArray(listing.rules),
    policies: normalizeStringRecord(listing.policies),
    categoryAttributes: normalizeUnknownRecord(listing.categoryAttributes),
    seoTitle: listing.seoTitle,
    seoDescription: listing.seoDescription,
    ogImageUrl: listing.ogImageUrl,
    category: {
      id: listing.category.id,
      slug: listing.category.slug,
      name: listing.category.name,
      attributeSchema: normalizeAttributeSchema(
        listing.category.attributeSchema,
      ),
    },
    subcategory: listing.subcategory,
    organizer: {
      id: listing.organizer.id,
      brandName: listing.organizer.brandName,
      contactName: listing.organizer.contactName,
      contactEmail: listing.organizer.contactEmail,
      contactPhone: listing.organizer.contactPhone,
      authorizationStatus: listing.organizer.authorizationStatus,
    },
    availabilityLabel: listingAvailability.availabilityLabel,
    canPurchase: listingAvailability.canPurchase,
    startingPricePaise: listingAvailability.startingPricePaise,
    totalRemainingInventory: listingAvailability.totalRemainingInventory,
    createdAt: listing.createdAt.toISOString(),
    options: optionViews,
  };
}

export async function getCategoryCatalogData(
  categorySlug: string,
  filters: Omit<PublicCatalogFilters, "categorySlug"> = {},
) {
  const cleanSlug = categorySlug.trim().toLowerCase();
  if (isShowcasePreviewMode()) {
    if (cleanSlug !== "events") {
      return null;
    }
    const baseFacetsResult = filterShowcaseListings({ categorySlug: "events" });
    const filteredResult = filterShowcaseListings({ ...filters, categorySlug: "events" });
    return {
      category: {
        id: "cat-events",
        slug: "events",
        name: "Events & Celebrations",
        description: "Pune New Year 2027 celebrations and live music showcases.",
        icon: "sparkles",
        bannerUrl: "/posters/kopa-nye-galaxia.svg",
        defaultBookingType: "EVENT_TICKET",
        isActive: true,
        seoTitle: "Pune New Year 2027 Events | FunWindo",
        seoDescription: "Discover Pune New Year 2027 parties and live music events.",
        subcategories: SHOWCASE_EVENT_SUBCATEGORIES,
      },
      totalInCategory: baseFacetsResult.listings.length,
      facets: baseFacetsResult.facets,
      catalog: filteredResult,
    };
  }
  const category = await prisma.category.findUnique({
    where: { slug: cleanSlug },
    select: {
      id: true,
      slug: true,
      name: true,
      description: true,
      icon: true,
      bannerUrl: true,
      defaultBookingType: true,
      isActive: true,
      seoTitle: true,
      seoDescription: true,
      subcategories: {
        where: { isActive: true },
        orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
        select: {
          id: true,
          slug: true,
          name: true,
        },
      },
    },
  });

  if (!category || !category.isActive) {
    return null;
  }

  const publishedCount = await prisma.listing.count({
    where: {
      categoryId: category.id,
      status: ListingStatus.PUBLISHED,
      organizer: {
        isActive: true,
        authorizationStatus: AuthorizationStatus.AUTHORIZED,
      },
    },
  });

  // Appendix mandate: Do not publish empty category pages
  if (publishedCount === 0) {
    return null;
  }

  const [baseFacetsResult, filteredResult] = await Promise.all([
    queryPublicListings({ categorySlug: cleanSlug }),
    queryPublicListings({ ...filters, categorySlug: cleanSlug }),
  ]);

  return {
    category,
    totalInCategory: publishedCount,
    facets: baseFacetsResult.facets,
    catalog: filteredResult,
  };
}

export async function getDestinationCatalogData(
  citySlug: string,
  filters: Omit<PublicCatalogFilters, "city"> = {},
) {
  const normalizedInput = decodeURIComponent(citySlug)
    .trim()
    .replace(/-/g, " ");
  if (!normalizedInput) {
    return null;
  }
  if (isShowcasePreviewMode()) {
    if (normalizedInput.toLowerCase() !== "pune") {
      return null;
    }
    const baseCityCatalog = filterShowcaseListings({ city: "Pune" });
    const filteredCityCatalog = filterShowcaseListings({ ...filters, city: "Pune" });
    return {
      cityName: "Pune",
      totalInCity: baseCityCatalog.listings.length,
      facets: baseCityCatalog.facets,
      subcategories: SHOWCASE_EVENT_SUBCATEGORIES,
      catalog: filteredCityCatalog,
    };
  }

  const matchingCityRow = await prisma.listing.findFirst({
    where: {
      status: ListingStatus.PUBLISHED,
      city: { equals: normalizedInput, mode: "insensitive" },
      category: { isActive: true },
      organizer: {
        isActive: true,
        authorizationStatus: AuthorizationStatus.AUTHORIZED,
      },
    },
    select: {
      city: true,
    },
  });

  if (!matchingCityRow) {
    return null;
  }

  const cityName = matchingCityRow.city;

  const [baseCityCatalog, filteredCityCatalog] = await Promise.all([
    queryPublicListings({ city: cityName }),
    queryPublicListings({ ...filters, city: cityName }),
  ]);

  const subcategoriesMap = new Map<string, PublicSubcategoryItem>();
  for (const listing of baseCityCatalog.listings) {
    if (listing.subcategory) {
      subcategoriesMap.set(listing.subcategory.id, listing.subcategory);
    }
  }

  return {
    cityName,
    totalInCity: baseCityCatalog.listings.length,
    facets: baseCityCatalog.facets,
    subcategories: Array.from(subcategoriesMap.values()),
    catalog: filteredCityCatalog,
  };
}
