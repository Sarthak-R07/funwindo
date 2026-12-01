"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  Calendar,
  Filter,
  Loader2,
  RotateCcw,
  Search,
  SlidersHorizontal,
  X,
} from "lucide-react";
import { EventCard } from "@/components/events/EventCard";
import { trackFunnelEvent } from "@/lib/analytics-client";
import type { CatalogFilterState } from "@/lib/catalog-search-params";
import type {
  CatalogFacets,
  PublicListingCardItem,
  PublicSubcategoryItem,
} from "@/lib/catalog-types";

export interface ListingCatalogClientProps {
  initialListings: PublicListingCardItem[];
  baseFacets: CatalogFacets;
  subcategories: PublicSubcategoryItem[];
  initialFilters: CatalogFilterState;
  basePath: string;
  lockedCategorySlug?: string;
  lockedCity?: string;
  emptyStateCtaLabel?: string;
}

const TICKET_TYPE_OPTIONS = [
  { value: "", label: "All Pass Tiers" },
  { value: "single", label: "Single Pass" },
  { value: "couple", label: "Couple Pass" },
  { value: "group", label: "Group Pass" },
  { value: "vip", label: "VIP / Table" },
] as const;

const PRICE_PRESETS = [
  { id: "all", label: "Any Budget", minPrice: "", maxPrice: "" },
  { id: "under-2500", label: "Under ₹2,500", minPrice: "", maxPrice: "2500" },
  { id: "2500-5000", label: "₹2,500 – ₹5,000", minPrice: "2500", maxPrice: "5000" },
  { id: "5000-10000", label: "₹5,000 – ₹10,000", minPrice: "5000", maxPrice: "10000" },
  { id: "above-10000", label: "₹10,000+", minPrice: "10000", maxPrice: "" },
] as const;

const SORT_OPTIONS = [
  { value: "recommended", label: "Recommended" },
  { value: "price_asc", label: "Price: Low to High" },
  { value: "price_desc", label: "Price: High to Low" },
  { value: "newest", label: "Newest Listed" },
  { value: "date_asc", label: "Earliest Date" },
] as const;

export function ListingCatalogClient({
  initialListings,
  baseFacets,
  subcategories,
  initialFilters,
  basePath,
  lockedCategorySlug,
  lockedCity,
  emptyStateCtaLabel = "Show All Events",
}: ListingCatalogClientProps) {
  const [filters, setFilters] = useState<CatalogFilterState>(initialFilters);
  const [listings, setListings] =
    useState<PublicListingCardItem[]>(initialListings);
  const [facets, setFacets] = useState<CatalogFacets>(baseFacets);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);

  const hasMountedRef = useRef(false);
  const trackedListViewRef = useRef(false);

  useEffect(() => {
    if (trackedListViewRef.current) {
      return;
    }
    trackedListViewRef.current = true;
    trackFunnelEvent("event_list_view", {
      payload: {
        path: basePath,
        categorySlug: lockedCategorySlug ?? null,
        city: lockedCity ?? (initialFilters.city || null),
        count: initialListings.length,
      },
    });
  }, [basePath, initialFilters.city, initialListings.length, lockedCategorySlug, lockedCity]);

  const activeFilterCount = useMemo(() => {
    let count = 0;
    if (filters.q.trim()) count += 1;
    if (!lockedCity && filters.city) count += 1;
    if (filters.locality) count += 1;
    if (filters.subcategory) count += 1;
    if (filters.ticketType) count += 1;
    if (filters.minPrice || filters.maxPrice) count += 1;
    if (filters.date) count += 1;
    return count;
  }, [filters, lockedCity]);

  useEffect(() => {
    if (!hasMountedRef.current) {
      hasMountedRef.current = true;
      return;
    }

    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setIsLoading(true);
      setErrorMessage(null);

      try {
        const apiParams = new URLSearchParams();
        const urlParams = new URLSearchParams();

        if (lockedCategorySlug) {
          apiParams.set("category", lockedCategorySlug);
        }
        const effectiveCity = lockedCity || filters.city;
        if (effectiveCity) {
          apiParams.set("city", effectiveCity);
        }
        if (!lockedCity && filters.city) {
          urlParams.set("city", filters.city);
        }
        if (filters.q.trim()) {
          apiParams.set("q", filters.q.trim());
          urlParams.set("q", filters.q.trim());
        }
        if (filters.locality) {
          apiParams.set("locality", filters.locality);
          urlParams.set("locality", filters.locality);
        }
        if (filters.subcategory) {
          apiParams.set("subcategory", filters.subcategory);
          urlParams.set("subcategory", filters.subcategory);
        }
        if (filters.ticketType) {
          apiParams.set("ticketType", filters.ticketType);
          urlParams.set("ticketType", filters.ticketType);
        }
        if (filters.minPrice.trim()) {
          apiParams.set("minPrice", filters.minPrice.trim());
          urlParams.set("minPrice", filters.minPrice.trim());
        }
        if (filters.maxPrice.trim()) {
          apiParams.set("maxPrice", filters.maxPrice.trim());
          urlParams.set("maxPrice", filters.maxPrice.trim());
        }
        if (filters.date) {
          apiParams.set("date", filters.date);
          urlParams.set("date", filters.date);
        }
        if (filters.sort && filters.sort !== "recommended") {
          apiParams.set("sort", filters.sort);
          urlParams.set("sort", filters.sort);
        }

        const nextUrl = urlParams.toString()
          ? `${basePath}?${urlParams.toString()}`
          : basePath;
        window.history.replaceState(null, "", nextUrl);

        const response = await fetch(`/api/listings?${apiParams.toString()}`, {
          signal: controller.signal,
          cache: "no-store",
        });

        if (!response.ok) {
          throw new Error(`Unable to refresh listings (HTTP ${response.status})`);
        }

        const json = (await response.json()) as {
          ok?: boolean;
          listings?: PublicListingCardItem[];
          facets?: CatalogFacets;
          error?: string;
        };

        if (!json.ok || !Array.isArray(json.listings)) {
          throw new Error(json.error || "Unable to load event listings");
        }

        setListings(json.listings);
        if (json.facets) {
          setFacets({
            cities: Array.from(
              new Set([...baseFacets.cities, ...json.facets.cities]),
            ).sort(),
            localities: Array.from(
              new Set([...baseFacets.localities, ...json.facets.localities]),
            ).sort(),
            ticketTypes: Array.from(
              new Set([...baseFacets.ticketTypes, ...json.facets.ticketTypes]),
            ),
          });
        }
      } catch (error) {
        if ((error as { name?: string }).name === "AbortError") {
          return;
        }
        setErrorMessage(
          error instanceof Error
            ? error.message
            : "Unable to refresh listings. Please try again.",
        );
      } finally {
        if (!controller.signal.aborted) {
          setIsLoading(false);
        }
      }
    }, 180);

    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [baseFacets, basePath, filters, lockedCategorySlug, lockedCity]);

  const updateFilter = <K extends keyof CatalogFilterState>(
    key: K,
    value: CatalogFilterState[K],
  ) => {
    setFilters((prev) => ({
      ...prev,
      [key]: value,
    }));
  };

  const resetAllFilters = () => {
    setFilters({
      q: "",
      city: "",
      locality: "",
      subcategory: "",
      ticketType: "",
      minPrice: "",
      maxPrice: "",
      date: "",
      sort: "recommended",
    });
  };

  const activePresetId = useMemo(() => {
    const matched = PRICE_PRESETS.find(
      (preset) =>
        preset.minPrice === filters.minPrice &&
        preset.maxPrice === filters.maxPrice,
    );
    return matched?.id ?? "custom";
  }, [filters.maxPrice, filters.minPrice]);

  const hasSampleInResults = listings.some((item) => item.isSample);

  const filterControls = (
    <div className="space-y-6">
      {!lockedCity && facets.cities.length > 1 && (
        <div>
          <label
            htmlFor="fw-filter-city"
            className="block text-xs font-semibold text-[#090F24]"
          >
            City
          </label>
          <select
            id="fw-filter-city"
            value={filters.city}
            onChange={(e) => updateFilter("city", e.target.value)}
            className="mt-1.5 min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-[#090F24]"
          >
            <option value="">All Cities</option>
            {facets.cities.map((cityOption) => (
              <option key={cityOption} value={cityOption}>
                {cityOption}
              </option>
            ))}
          </select>
        </div>
      )}

      <div>
        <label
          htmlFor="fw-filter-locality"
          className="block text-xs font-semibold text-[#090F24]"
        >
          Locality / Area
        </label>
        <select
          id="fw-filter-locality"
          value={filters.locality}
          onChange={(e) => updateFilter("locality", e.target.value)}
          className="mt-1.5 min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-[#090F24]"
        >
          <option value="">All Localities</option>
          {facets.localities.map((locality) => (
            <option key={locality} value={locality}>
              {locality}
            </option>
          ))}
        </select>
      </div>

      {subcategories.length > 0 && (
        <div>
          <label
            htmlFor="fw-filter-subcategory"
            className="block text-xs font-semibold text-[#090F24]"
          >
            Event Category
          </label>
          <select
            id="fw-filter-subcategory"
            value={filters.subcategory}
            onChange={(e) => updateFilter("subcategory", e.target.value)}
            className="mt-1.5 min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-[#090F24]"
          >
            <option value="">All Categories</option>
            {subcategories.map((sub) => (
              <option key={sub.id} value={sub.slug}>
                {sub.name}
              </option>
            ))}
          </select>
        </div>
      )}

      <div>
        <span className="block text-xs font-semibold text-[#090F24]">
          Pass Tier Type
        </span>
        <div className="mt-2 grid grid-cols-2 gap-2">
          {TICKET_TYPE_OPTIONS.map((option) => {
            const active = filters.ticketType === option.value;
            return (
              <button
                key={option.label}
                type="button"
                onClick={() => updateFilter("ticketType", option.value)}
                className={`min-h-[40px] rounded-xl border px-2.5 py-1.5 text-xs font-medium transition ${
                  active
                    ? "border-[#090F24] bg-[#090F24] text-white"
                    : "border-slate-200 bg-slate-50 text-slate-700 hover:border-slate-300 hover:bg-slate-100"
                }`}
              >
                {option.label}
              </button>
            );
          })}
        </div>
      </div>

      <div>
        <span className="block text-xs font-semibold text-[#090F24]">
          Starting Price (INR)
        </span>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {PRICE_PRESETS.map((preset) => {
            const active = activePresetId === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() =>
                  setFilters((prev) => ({
                    ...prev,
                    minPrice: preset.minPrice,
                    maxPrice: preset.maxPrice,
                  }))
                }
                className={`min-h-[36px] rounded-lg border px-2.5 py-1 text-xs font-medium transition ${
                  active
                    ? "border-[#1D4ED8] bg-blue-50 text-[#1D4ED8]"
                    : "border-slate-200 bg-white text-slate-600 hover:border-slate-300"
                }`}
              >
                {preset.label}
              </button>
            );
          })}
        </div>
        <div className="mt-3 grid grid-cols-2 gap-2">
          <div>
            <label
              htmlFor="fw-filter-min-price"
              className="block text-[11px] font-medium text-slate-500"
            >
              Min ₹
            </label>
            <input
              id="fw-filter-min-price"
              type="number"
              min={0}
              step={100}
              placeholder="0"
              value={filters.minPrice}
              onChange={(e) => updateFilter("minPrice", e.target.value)}
              className="fw-tabular mt-1 min-h-[40px] w-full rounded-xl border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-[#090F24]"
            />
          </div>
          <div>
            <label
              htmlFor="fw-filter-max-price"
              className="block text-[11px] font-medium text-slate-500"
            >
              Max ₹
            </label>
            <input
              id="fw-filter-max-price"
              type="number"
              min={0}
              step={100}
              placeholder="Any"
              value={filters.maxPrice}
              onChange={(e) => updateFilter("maxPrice", e.target.value)}
              className="fw-tabular mt-1 min-h-[40px] w-full rounded-xl border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-[#090F24]"
            />
          </div>
        </div>
      </div>

      <div>
        <label
          htmlFor="fw-filter-date"
          className="block text-xs font-semibold text-[#090F24]"
        >
          Event Date
        </label>
        <div className="mt-2 flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => updateFilter("date", "")}
            className={`min-h-[36px] rounded-lg border px-2.5 py-1 text-xs font-medium transition ${
              filters.date === ""
                ? "border-[#090F24] bg-[#090F24] text-white"
                : "border-slate-200 bg-white text-slate-700 hover:border-slate-300"
            }`}
          >
            All Dates
          </button>
          <button
            type="button"
            onClick={() => updateFilter("date", "2026-12-31")}
            className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition ${
              filters.date === "2026-12-31"
                ? "border-[#1D4ED8] bg-blue-50 text-[#1D4ED8]"
                : "border-slate-200 bg-white text-slate-700 hover:border-slate-300"
            }`}
          >
            <Calendar className="h-3.5 w-3.5" aria-hidden="true" />
            <span>31 Dec 2026</span>
          </button>
        </div>
        <input
          id="fw-filter-date"
          type="date"
          value={filters.date}
          onChange={(e) => updateFilter("date", e.target.value)}
          className="mt-2 min-h-[40px] w-full rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-sm text-[#090F24]"
        />
      </div>

      {activeFilterCount > 0 && (
        <button
          type="button"
          onClick={resetAllFilters}
          className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-slate-300 bg-slate-50 px-4 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-100"
        >
          <RotateCcw className="h-4 w-4" aria-hidden="true" />
          <span>Reset Filters</span>
        </button>
      )}
    </div>
  );

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8 lg:py-10">
      {/* Top Search, Quick Chips & Sort Bar */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
        <div className="flex flex-col gap-3 md:flex-row md:items-center">
          <div className="relative flex-1">
            <Search
              className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
              aria-hidden="true"
            />
            <label htmlFor="fw-catalog-search" className="sr-only">
              Search venues, events, or neighbourhoods
            </label>
            <input
              id="fw-catalog-search"
              type="search"
              placeholder="Search event, venue, DJ, or Pune locality..."
              value={filters.q}
              onChange={(e) => updateFilter("q", e.target.value)}
              className="min-h-[44px] w-full rounded-xl border border-slate-300 bg-slate-50/70 pl-10 pr-4 text-sm text-[#090F24] placeholder:text-slate-400 focus:bg-white"
            />
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setMobileFiltersOpen((prev) => !prev)}
              aria-expanded={mobileFiltersOpen}
              className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-[#090F24] transition hover:bg-slate-50 lg:hidden"
            >
              <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
              <span>Filters</span>
              {activeFilterCount > 0 && (
                <span className="inline-flex h-5 min-w-[20px] items-center justify-center rounded-full bg-[#F97316] px-1.5 text-[11px] font-bold text-white">
                  {activeFilterCount}
                </span>
              )}
            </button>

            <div className="flex flex-1 items-center gap-2 sm:flex-initial">
              <label htmlFor="fw-catalog-sort" className="sr-only">
                Sort events
              </label>
              <select
                id="fw-catalog-sort"
                value={filters.sort}
                onChange={(e) => updateFilter("sort", e.target.value)}
                className="min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-[#090F24] sm:w-52"
              >
                {SORT_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    Sort: {opt.label}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>

        {/* Quick Subcategory Chips */}
        {subcategories.length > 0 && (
          <div className="mt-3 flex items-center gap-2 overflow-x-auto pb-1">
            <button
              type="button"
              onClick={() => updateFilter("subcategory", "")}
              className={`inline-flex min-h-[38px] shrink-0 items-center rounded-full border px-3.5 py-1.5 text-xs font-semibold transition ${
                filters.subcategory === ""
                  ? "border-[#090F24] bg-[#090F24] text-white"
                  : "border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
              }`}
            >
              All Styles
            </button>
            {subcategories.map((sub) => {
              const active = filters.subcategory === sub.slug;
              return (
                <button
                  key={sub.id}
                  type="button"
                  onClick={() =>
                    updateFilter("subcategory", active ? "" : sub.slug)
                  }
                  className={`inline-flex min-h-[38px] shrink-0 items-center rounded-full border px-3.5 py-1.5 text-xs font-semibold transition ${
                    active
                      ? "border-[#1D4ED8] bg-[#1D4ED8] text-white"
                      : "border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
                  }`}
                >
                  {sub.name}
                </button>
              );
            })}
          </div>
        )}

        {/* Mobile Expandable Filter Panel */}
        {mobileFiltersOpen && (
          <div className="mt-4 border-t border-slate-200 pt-4 lg:hidden">
            {filterControls}
          </div>
        )}
      </div>

      {/* Main Content Split: Desktop Filter Sidebar + Results Grid */}
      <div className="mt-6 grid gap-6 lg:grid-cols-12">
        <aside className="hidden lg:col-span-3 lg:block">
          <div className="sticky top-24 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="mb-5 flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2 text-[#090F24]">
                <Filter className="h-4 w-4 text-[#1D4ED8]" aria-hidden="true" />
                <h2 className="font-display text-lg font-semibold">Filters</h2>
              </div>
              {activeFilterCount > 0 && (
                <span className="rounded-full bg-orange-50 px-2.5 py-0.5 text-xs font-semibold text-[#EA580C]">
                  {activeFilterCount} active
                </span>
              )}
            </div>
            {filterControls}
          </div>
        </aside>

        <div className="lg:col-span-9">
          {/* Status & Active Filter Pills */}
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-sm text-slate-700">
              <span className="fw-tabular font-semibold text-[#090F24]">
                {listings.length}
              </span>
              <span>
                {listings.length === 1 ? "celebration" : "celebrations"} found
              </span>
              {isLoading && (
                <span className="inline-flex items-center gap-1.5 text-xs text-[#1D4ED8]">
                  <Loader2
                    className="h-3.5 w-3.5 animate-spin"
                    aria-hidden="true"
                  />
                  <span>Updating...</span>
                </span>
              )}
            </div>

            {activeFilterCount > 0 && (
              <div className="flex flex-wrap items-center gap-2">
                {filters.locality && (
                  <button
                    type="button"
                    onClick={() => updateFilter("locality", "")}
                    className="inline-flex min-h-[32px] items-center gap-1 rounded-full bg-slate-200/80 px-3 py-1 text-xs font-medium text-[#090F24] hover:bg-slate-300/80"
                  >
                    <span>Area: {filters.locality}</span>
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                )}
                {filters.ticketType && (
                  <button
                    type="button"
                    onClick={() => updateFilter("ticketType", "")}
                    className="inline-flex min-h-[32px] items-center gap-1 rounded-full bg-slate-200/80 px-3 py-1 text-xs font-medium text-[#090F24] hover:bg-slate-300/80"
                  >
                    <span>Tier: {filters.ticketType}</span>
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                )}
                {(filters.minPrice || filters.maxPrice) && (
                  <button
                    type="button"
                    onClick={() =>
                      setFilters((prev) => ({
                        ...prev,
                        minPrice: "",
                        maxPrice: "",
                      }))
                    }
                    className="inline-flex min-h-[32px] items-center gap-1 rounded-full bg-slate-200/80 px-3 py-1 text-xs font-medium text-[#090F24] hover:bg-slate-300/80"
                  >
                    <span>
                      Budget:{" "}
                      {filters.minPrice ? `₹${filters.minPrice}` : "₹0"} –{" "}
                      {filters.maxPrice ? `₹${filters.maxPrice}` : "Any"}
                    </span>
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                )}
                {filters.date && (
                  <button
                    type="button"
                    onClick={() => updateFilter("date", "")}
                    className="inline-flex min-h-[32px] items-center gap-1 rounded-full bg-slate-200/80 px-3 py-1 text-xs font-medium text-[#090F24] hover:bg-slate-300/80"
                  >
                    <span>Date: {filters.date}</span>
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={resetAllFilters}
                  className="text-xs font-semibold text-[#1D4ED8] hover:underline"
                >
                  Clear all
                </button>
              </div>
            )}
          </div>

          {errorMessage && (
            <div
              role="alert"
              className="mb-5 rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-900"
            >
              {errorMessage}
            </div>
          )}

          {hasSampleInResults && (
            <div className="mb-5 rounded-2xl border border-amber-200 bg-amber-50/75 px-4 py-3 text-xs leading-relaxed text-amber-950">
              <strong>Sample Preview Notice:</strong> Listings labeled{" "}
              <em>Sample Preview Listing</em> are illustrative Pune NYE 2027
              records created for storefront verification and remain fully
              editable from Admin.
            </div>
          )}

          {listings.length > 0 ? (
            <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
              {listings.map((listing, idx) => (
                <EventCard
                  key={listing.id}
                  listing={listing}
                  priority={idx < 2}
                />
              ))}
            </div>
          ) : (
            <div className="rounded-3xl border border-slate-200 bg-white p-8 text-center shadow-sm sm:p-12">
              <h3 className="font-display text-xl font-semibold text-[#090F24]">
                No celebrations match those filters
              </h3>
              <p className="mx-auto mt-2 max-w-md text-sm text-slate-600">
                Try clearing one of your locality, budget, or pass tier filters
                to view more available venues.
              </p>
              <button
                type="button"
                onClick={resetAllFilters}
                className="mt-5 inline-flex min-h-[44px] items-center justify-center rounded-xl bg-[#F97316] px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-[#EA580C]"
              >
                {emptyStateCtaLabel}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
