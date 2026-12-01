"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  CalendarDays,
  CheckCircle2,
  ExternalLink,
  MapPin,
  Plus,
  RefreshCw,
  Search,
  Settings2,
  X,
} from "lucide-react";
import { AdminShell, useAdminSession } from "@/components/admin/AdminShell";
import {
  adminFetch,
  formatInrFromPaise,
  formatIstDateTime,
  hasClientPermission,
  istDatetimeLocalToIso,
  POSTER_PRESETS,
  slugifyValue,
} from "@/lib/admin-client";

type ListingStatus = "DRAFT" | "PUBLISHED" | "UNLISTED" | "CLOSED";
type BookingType =
  | "EVENT_TICKET"
  | "TIMED_SLOT"
  | "DATE_RANGE_STAY"
  | "REQUEST_INQUIRY";

interface AdminListingOptionSummary {
  id: string;
  name: string;
  pricePaise: number;
  totalInventory: number;
  soldCount: number;
  isActive: boolean;
}

interface AdminListingItem {
  id: string;
  slug: string;
  title: string;
  subtitle: string | null;
  status: ListingStatus;
  bookingType: BookingType;
  isFeatured: boolean;
  isSample: boolean;
  city: string;
  locality: string | null;
  venueName: string;
  posterUrl: string | null;
  startAt: string | null;
  endAt: string | null;
  bookingsCount: number;
  category: { id: string; slug: string; name: string };
  subcategory: { id: string; slug: string; name: string } | null;
  organizer: {
    id: string;
    brandName: string;
    legalName: string;
    authorizationStatus: string;
  };
  options: AdminListingOptionSummary[];
}

interface CategoryRef {
  id: string;
  slug: string;
  name: string;
  defaultBookingType: BookingType;
  subcategories: Array<{ id: string; slug: string; name: string; isActive: boolean }>;
}

interface OrganizerRef {
  id: string;
  brandName: string;
  legalName: string;
  authorizationStatus: string;
  isActive: boolean;
}

const STATUS_BADGE: Record<ListingStatus, string> = {
  PUBLISHED: "border-emerald-200 bg-emerald-50 text-emerald-700",
  DRAFT: "border-amber-200 bg-amber-50 text-amber-800",
  UNLISTED: "border-slate-200 bg-slate-100 text-slate-700",
  CLOSED: "border-rose-200 bg-rose-50 text-rose-700",
};

function ListingsManagerBody() {
  const router = useRouter();
  const { user } = useAdminSession();
  const canManageListings = hasClientPermission(user.role, "listings:manage");
  const canFetchCategories = hasClientPermission(user.role, "categories:manage");
  const canFetchOrganizers = hasClientPermission(user.role, "organizers:view");

  const [listings, setListings] = useState<AdminListingItem[]>([]);
  const [categories, setCategories] = useState<CategoryRef[]>([]);
  const [organizers, setOrganizers] = useState<OrganizerRef[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  // Filters
  const [statusFilter, setStatusFilter] = useState<string>("ALL");
  const [categoryFilter, setCategoryFilter] = useState<string>("");
  const [organizerFilter, setOrganizerFilter] = useState<string>("");
  const [searchQuery, setSearchQuery] = useState<string>("");

  // Create modal
  const [createOpen, setCreateOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [slugEdited, setSlugEdited] = useState(false);

  const [title, setTitle] = useState("");
  const [slug, setSlug] = useState("");
  const [subtitle, setSubtitle] = useState("");
  const [description, setDescription] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [subcategoryId, setSubcategoryId] = useState("");
  const [organizerId, setOrganizerId] = useState("");
  const [bookingType, setBookingType] = useState<BookingType>("EVENT_TICKET");
  const [initialStatus, setInitialStatus] = useState<ListingStatus>("DRAFT");
  const [city, setCity] = useState("Pune");
  const [locality, setLocality] = useState("");
  const [venueName, setVenueName] = useState("");
  const [fullAddress, setFullAddress] = useState("");
  const [startAtLocal, setStartAtLocal] = useState("2026-12-31T20:00");
  const [endAtLocal, setEndAtLocal] = useState("2027-01-01T01:30");
  const [posterUrl, setPosterUrl] = useState<string>(POSTER_PRESETS[0]?.url ?? "");
  const [isFeatured, setIsFeatured] = useState(false);
  const [isSample, setIsSample] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);

    const params = new URLSearchParams();
    if (statusFilter !== "ALL") {
      params.set("status", statusFilter);
    }
    if (categoryFilter) {
      params.set("categoryId", categoryFilter);
    }
    if (organizerFilter) {
      params.set("organizerId", organizerFilter);
    }
    if (searchQuery.trim()) {
      params.set("q", searchQuery.trim());
    }

    const qs = params.toString();
    const listingsRes = await adminFetch<{ ok: true; listings: AdminListingItem[] }>(
      `/api/admin/listings${qs ? `?${qs}` : ""}`,
    );

    if (!listingsRes.ok) {
      setError(listingsRes.error);
      setLoading(false);
      return;
    }

    setListings(listingsRes.data.listings);

    if (canFetchCategories) {
      const catRes = await adminFetch<{ ok: true; categories: CategoryRef[] }>(
        "/api/admin/categories",
      );
      if (catRes.ok) {
        setCategories(catRes.data.categories);
      }
    }

    if (canFetchOrganizers) {
      const orgRes = await adminFetch<{ ok: true; organizers: OrganizerRef[] }>(
        "/api/admin/organizers",
      );
      if (orgRes.ok) {
        setOrganizers(orgRes.data.organizers);
      }
    }

    setLoading(false);
  }, [
    canFetchCategories,
    canFetchOrganizers,
    categoryFilter,
    organizerFilter,
    searchQuery,
    statusFilter,
  ]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const selectedCategoryObj = useMemo(
    () => categories.find((c) => c.id === categoryId) ?? null,
    [categories, categoryId],
  );

  const selectedOrganizerObj = useMemo(
    () => organizers.find((o) => o.id === organizerId) ?? null,
    [organizers, organizerId],
  );

  const openCreateModal = () => {
    const defaultCat = categories[0];
    const defaultOrg =
      organizers.find((o) => o.authorizationStatus === "AUTHORIZED") ??
      organizers[0];
    setTitle("");
    setSlug("");
    setSlugEdited(false);
    setSubtitle("");
    setDescription("");
    setCategoryId(defaultCat?.id ?? "");
    setSubcategoryId(defaultCat?.subcategories[0]?.id ?? "");
    setOrganizerId(defaultOrg?.id ?? "");
    setBookingType(defaultCat?.defaultBookingType ?? "EVENT_TICKET");
    setInitialStatus("DRAFT");
    setCity("Pune");
    setLocality("");
    setVenueName("");
    setFullAddress("");
    setStartAtLocal("2026-12-31T20:00");
    setEndAtLocal("2027-01-01T01:30");
    setPosterUrl(POSTER_PRESETS[0]?.url ?? "");
    setIsFeatured(false);
    setIsSample(false);
    setCreateError(null);
    setCreateOpen(true);
  };

  const handleQuickStatus = async (
    listing: AdminListingItem,
    nextStatus: ListingStatus,
  ) => {
    if (
      nextStatus === "PUBLISHED" &&
      listing.organizer.authorizationStatus !== "AUTHORIZED"
    ) {
      const proceed = window.confirm(
        `Warning: Organizer "${listing.organizer.brandName}" has status ${listing.organizer.authorizationStatus} (not AUTHORIZED). Continue publishing "${listing.title}"?`,
      );
      if (!proceed) {
        return;
      }
    }

    setError(null);
    const res = await adminFetch(`/api/admin/listings/${listing.id}`, {
      method: "PATCH",
      body: { status: nextStatus },
    });
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setFeedback(`"${listing.title}" status changed to ${nextStatus}.`);
    await loadData();
  };

  const handleCreateListing = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreateError(null);

    if (!categoryId || !organizerId) {
      setCreateError("Please select both a Category and an Organizer.");
      return;
    }

    setCreating(true);
    const res = await adminFetch<{ ok: true; listing: { id: string } }>(
      "/api/admin/listings",
      {
        method: "POST",
        body: {
          title: title.trim(),
          slug: slug.trim().toLowerCase(),
          subtitle: subtitle.trim() || null,
          description: description.trim(),
          categoryId,
          subcategoryId: subcategoryId || null,
          organizerId,
          bookingType,
          status: initialStatus,
          isFeatured,
          isSample,
          city: city.trim(),
          locality: locality.trim() || null,
          venueName: venueName.trim(),
          fullAddress: fullAddress.trim(),
          posterUrl: posterUrl.trim() || null,
          startAt: istDatetimeLocalToIso(startAtLocal),
          endAt: istDatetimeLocalToIso(endAtLocal),
        },
      },
    );

    setCreating(false);
    if (!res.ok) {
      setCreateError(res.error);
      return;
    }

    setCreateOpen(false);
    router.push(`/admin/listings/${res.data.listing.id}`);
  };

  return (
    <div className="space-y-5">
      {/* Filter & Actions Bar */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="grid flex-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search title, slug, venue..."
                className="w-full rounded-xl border border-slate-200 py-2 pl-9 pr-3 text-xs focus:border-[#1D4ED8] focus:outline-none"
              />
            </div>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700"
              aria-label="Filter by status"
            >
              <option value="ALL">All Statuses</option>
              <option value="PUBLISHED">Published</option>
              <option value="DRAFT">Draft</option>
              <option value="UNLISTED">Unlisted</option>
              <option value="CLOSED">Closed</option>
            </select>

            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700"
              aria-label="Filter by category"
            >
              <option value="">All Categories</option>
              {categories.map((cat) => (
                <option key={cat.id} value={cat.id}>
                  {cat.name}
                </option>
              ))}
            </select>

            <select
              value={organizerFilter}
              onChange={(e) => setOrganizerFilter(e.target.value)}
              className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700"
              aria-label="Filter by organizer"
            >
              <option value="">All Organizers</option>
              {organizers.map((org) => (
                <option key={org.id} value={org.id}>
                  {org.brandName}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void loadData()}
              disabled={loading}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
              Refresh
            </button>
            {canManageListings && (
              <button
                type="button"
                onClick={openCreateModal}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#090F24] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#1A1038]"
              >
                <Plus className="h-3.5 w-3.5 text-[#E2B74B]" />
                Create Listing
              </button>
            )}
          </div>
        </div>
      </div>

      {error && (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-700">
          {error}
        </div>
      )}
      {feedback && (
        <div className="flex items-center justify-between gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800">
          <span className="inline-flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            {feedback}
          </span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="text-xs font-semibold underline"
          >
            Dismiss
          </button>
        </div>
      )}

      {loading && listings.length === 0 ? (
        <div className="space-y-3">
          {Array.from({ length: 4 }).map((_, i) => (
            <div
              key={i}
              className="h-36 animate-pulse rounded-2xl border border-slate-200 bg-white"
            />
          ))}
        </div>
      ) : listings.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center">
          <p className="font-display text-lg font-bold text-[#090F24]">
            No matching listings found
          </p>
          <p className="mt-1 text-sm text-slate-500">
            Adjust your filters or create a new event/experience listing.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {listings.map((item) => {
            const totalInv = item.options.reduce(
              (s, o) => s + o.totalInventory,
              0,
            );
            const totalSold = item.options.reduce(
              (s, o) => s + o.soldCount,
              0,
            );
            const minPrice = item.options.length
              ? Math.min(...item.options.map((o) => o.pricePaise))
              : null;
            const orgAuthorized =
              item.organizer.authorizationStatus === "AUTHORIZED";

            return (
              <article
                key={item.id}
                className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs transition hover:border-slate-300 sm:p-5"
              >
                <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
                  <div className="h-28 w-full shrink-0 overflow-hidden rounded-xl border border-slate-200 bg-[#090F24] sm:h-24 sm:w-36">
                    {item.posterUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={item.posterUrl}
                        alt={item.title}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center text-xs text-slate-400">
                        No Poster
                      </div>
                    )}
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                          STATUS_BADGE[item.status]
                        }`}
                      >
                        {item.status}
                      </span>
                      <span className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-[11px] font-medium text-slate-700">
                        {item.category.name}
                        {item.subcategory ? ` • ${item.subcategory.name}` : ""}
                      </span>
                      {item.isFeatured && (
                        <span className="rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-800">
                          Featured
                        </span>
                      )}
                      {item.isSample && (
                        <span className="rounded-full border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-[11px] font-semibold text-indigo-700">
                          Illustrative Sample
                        </span>
                      )}
                    </div>

                    <h2 className="mt-2 font-display text-lg font-bold text-[#090F24]">
                      <Link
                        href={`/admin/listings/${item.id}`}
                        className="hover:text-[#1D4ED8]"
                      >
                        {item.title}
                      </Link>
                    </h2>

                    <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600">
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="h-3.5 w-3.5 text-[#F97316]" />
                        {item.venueName}
                        {item.locality ? `, ${item.locality}` : ""}, {item.city}
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <CalendarDays className="h-3.5 w-3.5 text-[#1D4ED8]" />
                        {formatIstDateTime(item.startAt)}
                      </span>
                    </div>

                    <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
                      <span className="text-slate-600">
                        Organizer:{" "}
                        <strong className="text-[#090F24]">
                          {item.organizer.brandName}
                        </strong>{" "}
                        {orgAuthorized ? (
                          <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700">
                            AUTHORIZED
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded bg-rose-50 px-1.5 py-0.5 text-[10px] font-semibold text-rose-700">
                            <AlertTriangle className="h-3 w-3" />
                            {item.organizer.authorizationStatus}
                          </span>
                        )}
                      </span>
                      <span className="text-slate-600 fw-tabular">
                        Tiers: <strong>{item.options.length}</strong>{" "}
                        {minPrice !== null && `(from ${formatInrFromPaise(minPrice)})`}
                      </span>
                      <span className="text-slate-600 fw-tabular">
                        Inventory:{" "}
                        <strong>
                          {totalSold} / {totalInv}
                        </strong>{" "}
                        sold • <strong>{item.bookingsCount}</strong> orders
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0 sm:flex-col sm:items-end">
                    <Link
                      href={`/admin/listings/${item.id}`}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-[#090F24] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#1A1038]"
                    >
                      <Settings2 className="h-3.5 w-3.5 text-[#E2B74B]" />
                      Manage Event & Tiers
                    </Link>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <Link
                        href={`/events/${item.slug}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                      >
                        Preview
                        <ExternalLink className="h-3 w-3" />
                      </Link>

                      {canManageListings && item.status !== "PUBLISHED" && (
                        <button
                          type="button"
                          onClick={() =>
                            void handleQuickStatus(item, "PUBLISHED")
                          }
                          className="rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-100"
                        >
                          Publish
                        </button>
                      )}
                      {canManageListings && item.status === "PUBLISHED" && (
                        <button
                          type="button"
                          onClick={() =>
                            void handleQuickStatus(item, "UNLISTED")
                          }
                          className="rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-xs font-semibold text-amber-800 hover:bg-amber-100"
                        >
                          Unpublish
                        </button>
                      )}
                      {canManageListings && item.status !== "CLOSED" && (
                        <button
                          type="button"
                          onClick={() => void handleQuickStatus(item, "CLOSED")}
                          className="rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-100"
                        >
                          Close
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Create Listing Modal */}
      {createOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
          <div className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 pb-4">
              <div>
                <h2 className="font-display text-xl font-bold text-[#090F24]">
                  Create New Listing
                </h2>
                <p className="text-xs text-slate-500">
                  Create the event shell first, then configure dynamic attributes & ticket tiers.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {createError && (
              <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm font-medium text-rose-700">
                {createError}
              </div>
            )}

            <form onSubmit={handleCreateListing} className="mt-5 space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 uppercase">
                    Category *
                  </label>
                  <select
                    required
                    value={categoryId}
                    onChange={(e) => {
                      const nextId = e.target.value;
                      setCategoryId(nextId);
                      const cat = categories.find((c) => c.id === nextId);
                      if (cat) {
                        setBookingType(cat.defaultBookingType);
                        setSubcategoryId(cat.subcategories[0]?.id ?? "");
                      }
                    }}
                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                  >
                    <option value="">Select category...</option>
                    {categories.map((cat) => (
                      <option key={cat.id} value={cat.id}>
                        {cat.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 uppercase">
                    Subcategory
                  </label>
                  <select
                    value={subcategoryId}
                    onChange={(e) => setSubcategoryId(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                  >
                    <option value="">None</option>
                    {(selectedCategoryObj?.subcategories ?? []).map((sub) => (
                      <option key={sub.id} value={sub.id}>
                        {sub.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 uppercase">
                    Organizer *
                  </label>
                  <select
                    required
                    value={organizerId}
                    onChange={(e) => setOrganizerId(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                  >
                    <option value="">Select organizer...</option>
                    {organizers.map((org) => (
                      <option key={org.id} value={org.id}>
                        {org.brandName} ({org.authorizationStatus})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 uppercase">
                    Booking Type
                  </label>
                  <select
                    value={bookingType}
                    onChange={(e) =>
                      setBookingType(e.target.value as BookingType)
                    }
                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                  >
                    <option value="EVENT_TICKET">EVENT_TICKET</option>
                    <option value="DATE_RANGE_STAY">DATE_RANGE_STAY</option>
                    <option value="TIMED_SLOT">TIMED_SLOT</option>
                    <option value="REQUEST_INQUIRY">REQUEST_INQUIRY</option>
                  </select>
                </div>
              </div>

              {selectedOrganizerObj &&
                selectedOrganizerObj.authorizationStatus !== "AUTHORIZED" && (
                  <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
                    <span>
                      <strong>Organizer Authorization Warning:</strong>{" "}
                      {selectedOrganizerObj.brandName} is currently{" "}
                      <strong>{selectedOrganizerObj.authorizationStatus}</strong>.
                      Keep listing in DRAFT until authorization is verified.
                    </span>
                  </div>
                )}

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 uppercase">
                    Event / Listing Title *
                  </label>
                  <input
                    type="text"
                    required
                    minLength={3}
                    value={title}
                    onChange={(e) => {
                      const val = e.target.value;
                      setTitle(val);
                      if (!slugEdited) {
                        setSlug(slugifyValue(val));
                      }
                    }}
                    placeholder="e.g. Koregaon Park Midnight Gala 2027"
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 uppercase">
                    URL Slug *
                  </label>
                  <input
                    type="text"
                    required
                    minLength={2}
                    value={slug}
                    onChange={(e) => {
                      setSlugEdited(true);
                      setSlug(e.target.value);
                    }}
                    placeholder="koregaon-park-midnight-gala-2027"
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 uppercase">
                  Subtitle
                </label>
                <input
                  type="text"
                  value={subtitle}
                  onChange={(e) => setSubtitle(e.target.value)}
                  placeholder="Short punchy tagline for event cards & hero"
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 uppercase">
                  Description * (min 10 chars)
                </label>
                <textarea
                  rows={3}
                  required
                  minLength={10}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Full celebration overview, entertainment, hospitality & venue ambiance..."
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              <div className="grid gap-4 sm:grid-cols-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 uppercase">
                    City *
                  </label>
                  <input
                    type="text"
                    required
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 uppercase">
                    Locality
                  </label>
                  <input
                    type="text"
                    value={locality}
                    onChange={(e) => setLocality(e.target.value)}
                    placeholder="Koregaon Park / Baner"
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 uppercase">
                    Venue Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={venueName}
                    onChange={(e) => setVenueName(e.target.value)}
                    placeholder="The Terrace Lounge"
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 uppercase">
                  Full Venue Address *
                </label>
                <input
                  type="text"
                  required
                  minLength={5}
                  value={fullAddress}
                  onChange={(e) => setFullAddress(e.target.value)}
                  placeholder="Lane 7, Koregaon Park, Pune, Maharashtra 411001"
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 uppercase">
                    Starts At (IST)
                  </label>
                  <input
                    type="datetime-local"
                    value={startAtLocal}
                    onChange={(e) => setStartAtLocal(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 uppercase">
                    Ends At (IST)
                  </label>
                  <input
                    type="datetime-local"
                    value={endAtLocal}
                    onChange={(e) => setEndAtLocal(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 uppercase">
                  Poster Image URL
                </label>
                <input
                  type="text"
                  value={posterUrl}
                  onChange={(e) => setPosterUrl(e.target.value)}
                  placeholder="/posters/kopa-nye-galaxia.svg"
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {POSTER_PRESETS.map((preset) => (
                    <button
                      key={preset.url}
                      type="button"
                      onClick={() => setPosterUrl(preset.url)}
                      className={`rounded-lg border px-2 py-1 text-[11px] font-medium ${
                        posterUrl === preset.url
                          ? "border-[#1D4ED8] bg-blue-50 text-[#1D4ED8]"
                          : "border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100"
                      }`}
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 uppercase">
                    Initial Status
                  </label>
                  <select
                    value={initialStatus}
                    onChange={(e) =>
                      setInitialStatus(e.target.value as ListingStatus)
                    }
                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                  >
                    <option value="DRAFT">DRAFT</option>
                    <option value="PUBLISHED">PUBLISHED</option>
                  </select>
                </div>
                <div className="flex items-end pb-2">
                  <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700">
                    <input
                      type="checkbox"
                      checked={isFeatured}
                      onChange={(e) => setIsFeatured(e.target.checked)}
                      className="h-4 w-4 rounded border-slate-300"
                    />
                    Featured on Homepage
                  </label>
                </div>
                <div className="flex items-end pb-2">
                  <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700">
                    <input
                      type="checkbox"
                      checked={isSample}
                      onChange={(e) => setIsSample(e.target.checked)}
                      className="h-4 w-4 rounded border-slate-300"
                    />
                    Illustrative Sample
                  </label>
                </div>
              </div>

              <div className="flex justify-end gap-3 border-t border-slate-200 pt-4">
                <button
                  type="button"
                  onClick={() => setCreateOpen(false)}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creating}
                  className="rounded-xl bg-[#090F24] px-5 py-2 text-sm font-semibold text-white hover:bg-[#1A1038] disabled:opacity-60"
                >
                  {creating ? "Creating..." : "Create & Add Ticket Tiers"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

export default function AdminListingsPage() {
  return (
    <AdminShell
      title="Events & Listings"
      subtitle="Publish, unpublish, edit venue details & manage ticket inventory"
      requiredPermission={["listings:manage", "dashboard:view"]}
    >
      <ListingsManagerBody />
    </AdminShell>
  );
}
