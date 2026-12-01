"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Edit3,
  ExternalLink,
  Plus,
  Save,
  Ticket,
  Trash2,
  X,
} from "lucide-react";
import { AdminShell, useAdminSession } from "@/components/admin/AdminShell";
import {
  adminFetch,
  bpsToPercentInput,
  formatInrFromPaise,
  formatIstDateTime,
  hasClientPermission,
  isoToIstDatetimeLocal,
  istDatetimeLocalToIso,
  paiseToRupeesInput,
  percentInputToBps,
  POSTER_PRESETS,
  rupeesInputToPaise,
} from "@/lib/admin-client";

type ListingStatus = "DRAFT" | "PUBLISHED" | "UNLISTED" | "CLOSED";
type BookingType =
  | "EVENT_TICKET"
  | "TIMED_SLOT"
  | "DATE_RANGE_STAY"
  | "REQUEST_INQUIRY";

interface AttributeFieldDef {
  key: string;
  label: string;
  type: "text" | "boolean" | "select" | "number";
  required?: boolean;
  options?: string[];
}

interface AdminOptionRow {
  id: string;
  listingId: string;
  sku: string;
  name: string;
  description: string | null;
  inclusions: string[];
  pricePaise: number;
  taxRateBps: number;
  feePaise: number;
  totalInventory: number;
  soldCount: number;
  saleStartAt: string | null;
  saleEndAt: string | null;
  minPerOrder: number;
  maxPerOrder: number;
  validityNote: string | null;
  metadata: Record<string, unknown>;
  isActive: boolean;
  sortOrder: number;
}

interface AdminListingDetail {
  id: string;
  slug: string;
  title: string;
  subtitle: string | null;
  description: string;
  categoryId: string;
  subcategoryId: string | null;
  organizerId: string;
  bookingType: BookingType;
  status: ListingStatus;
  isFeatured: boolean;
  isSample: boolean;
  city: string;
  locality: string | null;
  venueName: string;
  fullAddress: string;
  mapUrl: string | null;
  latitude: number | null;
  longitude: number | null;
  posterUrl: string | null;
  galleryUrls: string[];
  startAt: string | null;
  endAt: string | null;
  highlights: string[];
  rules: string[];
  policies: Record<string, string>;
  categoryAttributes: Record<string, unknown>;
  commissionOverrideBps: number | null;
  seoTitle: string | null;
  seoDescription: string | null;
  ogImageUrl: string | null;
  category: {
    id: string;
    slug: string;
    name: string;
    attributeSchema: AttributeFieldDef[];
  };
  subcategory: {
    id: string;
    slug: string;
    name: string;
  } | null;
  organizer: {
    id: string;
    brandName: string;
    legalName: string;
    authorizationStatus: string;
    isActive: boolean;
  };
  options: AdminOptionRow[];
}

interface CategoryRef {
  id: string;
  slug: string;
  name: string;
  attributeSchema: AttributeFieldDef[];
  subcategories: Array<{ id: string; slug: string; name: string }>;
}

interface OrganizerRef {
  id: string;
  brandName: string;
  authorizationStatus: string;
}

function ListingDetailEditorBody({ listingId }: { listingId: string }) {
  const { user } = useAdminSession();
  const canManageListings = hasClientPermission(user.role, "listings:manage");
  const canManageTickets = hasClientPermission(user.role, "tickets:manage");
  const canFetchCategories = hasClientPermission(user.role, "categories:manage");
  const canFetchOrganizers = hasClientPermission(user.role, "organizers:view");

  const [listing, setListing] = useState<AdminListingDetail | null>(null);
  const [categories, setCategories] = useState<CategoryRef[]>([]);
  const [organizers, setOrganizers] = useState<OrganizerRef[]>([]);
  const [loading, setLoading] = useState(true);
  const [savingListing, setSavingListing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  // Listing form fields
  const [title, setTitle] = useState("");
  const [slug, setSlug] = useState("");
  const [subtitle, setSubtitle] = useState("");
  const [description, setDescription] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [subcategoryId, setSubcategoryId] = useState("");
  const [organizerId, setOrganizerId] = useState("");
  const [bookingType, setBookingType] = useState<BookingType>("EVENT_TICKET");
  const [status, setStatus] = useState<ListingStatus>("DRAFT");
  const [isFeatured, setIsFeatured] = useState(false);
  const [isSample, setIsSample] = useState(false);
  const [commissionOverridePct, setCommissionOverridePct] = useState("");

  const [city, setCity] = useState("");
  const [locality, setLocality] = useState("");
  const [venueName, setVenueName] = useState("");
  const [fullAddress, setFullAddress] = useState("");
  const [mapUrl, setMapUrl] = useState("");
  const [latitude, setLatitude] = useState("");
  const [longitude, setLongitude] = useState("");
  const [startAtLocal, setStartAtLocal] = useState("");
  const [endAtLocal, setEndAtLocal] = useState("");

  const [posterUrl, setPosterUrl] = useState("");
  const [galleryText, setGalleryText] = useState("");
  const [highlightsText, setHighlightsText] = useState("");
  const [rulesText, setRulesText] = useState("");
  const [policyEntries, setPolicyEntries] = useState<
    Array<{ key: string; value: string }>
  >([]);
  const [categoryAttributes, setCategoryAttributes] = useState<
    Record<string, unknown>
  >({});

  const [seoTitle, setSeoTitle] = useState("");
  const [seoDescription, setSeoDescription] = useState("");
  const [ogImageUrl, setOgImageUrl] = useState("");

  // Tier Modal state
  const [tierModalOpen, setTierModalOpen] = useState(false);
  const [editingOption, setEditingOption] = useState<AdminOptionRow | null>(
    null,
  );
  const [savingTier, setSavingTier] = useState(false);
  const [tierError, setTierError] = useState<string | null>(null);

  const [tierName, setTierName] = useState("");
  const [tierSku, setTierSku] = useState("");
  const [tierDescription, setTierDescription] = useState("");
  const [tierPriceInr, setTierPriceInr] = useState("1999");
  const [tierFeeInr, setTierFeeInr] = useState("99");
  const [tierGstPct, setTierGstPct] = useState("18");
  const [tierInventory, setTierInventory] = useState("100");
  const [tierMinOrder, setTierMinOrder] = useState("1");
  const [tierMaxOrder, setTierMaxOrder] = useState("6");
  const [tierEntitlementCount, setTierEntitlementCount] = useState("1");
  const [tierSaleStartLocal, setTierSaleStartLocal] = useState("");
  const [tierSaleEndLocal, setTierSaleEndLocal] = useState("");
  const [tierValidityNote, setTierValidityNote] = useState("");
  const [tierInclusionsText, setTierInclusionsText] = useState("");
  const [tierSortOrder, setTierSortOrder] = useState("1");
  const [tierActive, setTierActive] = useState(true);

  const hydrateListingForm = (data: AdminListingDetail) => {
    setListing(data);
    setTitle(data.title);
    setSlug(data.slug);
    setSubtitle(data.subtitle ?? "");
    setDescription(data.description);
    setCategoryId(data.categoryId);
    setSubcategoryId(data.subcategoryId ?? "");
    setOrganizerId(data.organizerId);
    setBookingType(data.bookingType);
    setStatus(data.status);
    setIsFeatured(data.isFeatured);
    setIsSample(data.isSample);
    setCommissionOverridePct(
      data.commissionOverrideBps !== null &&
        data.commissionOverrideBps !== undefined
        ? bpsToPercentInput(data.commissionOverrideBps)
        : "",
    );

    setCity(data.city);
    setLocality(data.locality ?? "");
    setVenueName(data.venueName);
    setFullAddress(data.fullAddress);
    setMapUrl(data.mapUrl ?? "");
    setLatitude(
      typeof data.latitude === "number" ? String(data.latitude) : "",
    );
    setLongitude(
      typeof data.longitude === "number" ? String(data.longitude) : "",
    );
    setStartAtLocal(isoToIstDatetimeLocal(data.startAt));
    setEndAtLocal(isoToIstDatetimeLocal(data.endAt));

    setPosterUrl(data.posterUrl ?? "");
    setGalleryText(
      Array.isArray(data.galleryUrls) ? data.galleryUrls.join("\n") : "",
    );
    setHighlightsText(
      Array.isArray(data.highlights) ? data.highlights.join("\n") : "",
    );
    setRulesText(Array.isArray(data.rules) ? data.rules.join("\n") : "");

    const rawPolicies =
      data.policies && typeof data.policies === "object" ? data.policies : {};
    setPolicyEntries(
      Object.entries(rawPolicies).map(([key, value]) => ({
        key,
        value: typeof value === "string" ? value : String(value ?? ""),
      })),
    );

    setCategoryAttributes(
      data.categoryAttributes && typeof data.categoryAttributes === "object"
        ? data.categoryAttributes
        : {},
    );

    setSeoTitle(data.seoTitle ?? "");
    setSeoDescription(data.seoDescription ?? "");
    setOgImageUrl(data.ogImageUrl ?? "");
  };

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);

    const listingRes = await adminFetch<{ ok: true; listing: AdminListingDetail }>(
      `/api/admin/listings/${listingId}`,
    );
    if (!listingRes.ok) {
      setError(listingRes.error);
      setLoading(false);
      return;
    }

    hydrateListingForm(listingRes.data.listing);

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
  }, [canFetchCategories, canFetchOrganizers, listingId]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const activeCategorySchema = useMemo<AttributeFieldDef[]>(() => {
    const matched = categories.find((c) => c.id === categoryId);
    if (matched && Array.isArray(matched.attributeSchema)) {
      return matched.attributeSchema;
    }
    if (listing && Array.isArray(listing.category.attributeSchema)) {
      return listing.category.attributeSchema;
    }
    return [];
  }, [categories, categoryId, listing]);

  const activeSubcategories = useMemo(() => {
    const matched = categories.find((c) => c.id === categoryId);
    return matched?.subcategories ?? [];
  }, [categories, categoryId]);

  const activeOrganizerAuthStatus = useMemo(() => {
    const matched = organizers.find((o) => o.id === organizerId);
    return matched?.authorizationStatus ?? listing?.organizer.authorizationStatus;
  }, [listing?.organizer.authorizationStatus, organizerId, organizers]);

  const handleSaveListing = async (
    e: React.FormEvent,
    overrideStatus?: ListingStatus,
  ) => {
    e.preventDefault();
    setError(null);
    setFeedback(null);

    const nextStatus = overrideStatus ?? status;
    if (
      nextStatus === "PUBLISHED" &&
      activeOrganizerAuthStatus &&
      activeOrganizerAuthStatus !== "AUTHORIZED"
    ) {
      const proceed = window.confirm(
        `Organizer authorization status is "${activeOrganizerAuthStatus}" (not AUTHORIZED). Are you sure you want to publish this listing?`,
      );
      if (!proceed) {
        return;
      }
    }

    let parsedCommissionBps: number | null = null;
    if (commissionOverridePct.trim()) {
      const bps = percentInputToBps(commissionOverridePct);
      if (bps === null) {
        setError("Commission override percentage must be between 0 and 100.");
        return;
      }
      parsedCommissionBps = bps;
    }

    const policiesObj: Record<string, string> = {};
    for (const row of policyEntries) {
      const k = row.key.trim();
      if (k) {
        policiesObj[k] = row.value.trim();
      }
    }

    const latVal = latitude.trim() ? Number.parseFloat(latitude) : null;
    const lngVal = longitude.trim() ? Number.parseFloat(longitude) : null;

    setSavingListing(true);
    const res = await adminFetch(`/api/admin/listings/${listingId}`, {
      method: "PATCH",
      body: {
        title: title.trim(),
        slug: slug.trim().toLowerCase(),
        subtitle: subtitle.trim() || null,
        description: description.trim(),
        categoryId,
        subcategoryId: subcategoryId || null,
        organizerId,
        bookingType,
        status: nextStatus,
        isFeatured,
        isSample,
        commissionOverrideBps: parsedCommissionBps,
        city: city.trim(),
        locality: locality.trim() || null,
        venueName: venueName.trim(),
        fullAddress: fullAddress.trim(),
        mapUrl: mapUrl.trim() || null,
        latitude: latVal !== null && Number.isFinite(latVal) ? latVal : null,
        longitude: lngVal !== null && Number.isFinite(lngVal) ? lngVal : null,
        posterUrl: posterUrl.trim() || null,
        galleryUrls: galleryText
          .split(/\r?\n/)
          .map((s) => s.trim())
          .filter(Boolean),
        startAt: istDatetimeLocalToIso(startAtLocal),
        endAt: istDatetimeLocalToIso(endAtLocal),
        highlights: highlightsText
          .split(/\r?\n/)
          .map((s) => s.trim())
          .filter(Boolean),
        rules: rulesText
          .split(/\r?\n/)
          .map((s) => s.trim())
          .filter(Boolean),
        policies: policiesObj,
        categoryAttributes,
        seoTitle: seoTitle.trim() || null,
        seoDescription: seoDescription.trim() || null,
        ogImageUrl: ogImageUrl.trim() || null,
      },
    });

    setSavingListing(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }

    setStatus(nextStatus);
    setFeedback("Listing details, attributes, and SEO metadata saved.");
    await loadAll();
  };

  const openAddTier = () => {
    setEditingOption(null);
    setTierName("");
    setTierSku("");
    setTierDescription("");
    setTierPriceInr("1999");
    setTierFeeInr("99");
    setTierGstPct("18");
    setTierInventory("100");
    setTierMinOrder("1");
    setTierMaxOrder("6");
    setTierEntitlementCount("1");
    setTierSaleStartLocal("");
    setTierSaleEndLocal("");
    setTierValidityNote("");
    setTierInclusionsText("");
    setTierSortOrder(String((listing?.options.length ?? 0) + 1));
    setTierActive(true);
    setTierError(null);
    setTierModalOpen(true);
  };

  const openEditTier = (opt: AdminOptionRow) => {
    setEditingOption(opt);
    setTierName(opt.name);
    setTierSku(opt.sku);
    setTierDescription(opt.description ?? "");
    setTierPriceInr(paiseToRupeesInput(opt.pricePaise));
    setTierFeeInr(paiseToRupeesInput(opt.feePaise));
    setTierGstPct(bpsToPercentInput(opt.taxRateBps));
    setTierInventory(String(opt.totalInventory));
    setTierMinOrder(String(opt.minPerOrder));
    setTierMaxOrder(String(opt.maxPerOrder));
    const ent = Number(opt.metadata?.entitlementCount ?? 1);
    setTierEntitlementCount(
      Number.isInteger(ent) && ent >= 1 ? String(ent) : "1",
    );
    setTierSaleStartLocal(isoToIstDatetimeLocal(opt.saleStartAt));
    setTierSaleEndLocal(isoToIstDatetimeLocal(opt.saleEndAt));
    setTierValidityNote(opt.validityNote ?? "");
    setTierInclusionsText(
      Array.isArray(opt.inclusions) ? opt.inclusions.join("\n") : "",
    );
    setTierSortOrder(String(opt.sortOrder));
    setTierActive(opt.isActive);
    setTierError(null);
    setTierModalOpen(true);
  };

  const handleSaveTier = async (e: React.FormEvent) => {
    e.preventDefault();
    setTierError(null);

    const pricePaise = rupeesInputToPaise(tierPriceInr);
    const feePaise = rupeesInputToPaise(tierFeeInr);
    const taxRateBps = percentInputToBps(tierGstPct);
    const totalInventory = Number.parseInt(tierInventory, 10);
    const minPerOrder = Number.parseInt(tierMinOrder, 10);
    const maxPerOrder = Number.parseInt(tierMaxOrder, 10);
    const entitlementCount = Number.parseInt(tierEntitlementCount, 10);

    if (pricePaise === null || feePaise === null || taxRateBps === null) {
      setTierError("Enter valid non-negative INR prices, fee, and GST %.");
      return;
    }
    if (!Number.isInteger(totalInventory) || totalInventory < 0) {
      setTierError("Total inventory must be a non-negative integer.");
      return;
    }
    if (
      !Number.isInteger(minPerOrder) ||
      !Number.isInteger(maxPerOrder) ||
      minPerOrder < 1 ||
      maxPerOrder < minPerOrder
    ) {
      setTierError("Max per order must be >= Min per order (at least 1).");
      return;
    }
    if (!Number.isInteger(entitlementCount) || entitlementCount < 1) {
      setTierError("Guests per pass (entitlementCount) must be at least 1.");
      return;
    }

    const nextMetadata = {
      ...(editingOption?.metadata ?? {}),
      entitlementCount,
    };

    const payload = {
      sku: tierSku.trim().toUpperCase(),
      name: tierName.trim(),
      description: tierDescription.trim() || null,
      inclusions: tierInclusionsText
        .split(/\r?\n/)
        .map((s) => s.trim())
        .filter(Boolean),
      pricePaise,
      taxRateBps,
      feePaise,
      totalInventory,
      saleStartAt: istDatetimeLocalToIso(tierSaleStartLocal),
      saleEndAt: istDatetimeLocalToIso(tierSaleEndLocal),
      minPerOrder,
      maxPerOrder,
      validityNote: tierValidityNote.trim() || null,
      metadata: nextMetadata,
      isActive: tierActive,
      sortOrder: Math.max(0, Number.parseInt(tierSortOrder, 10) || 0),
    };

    setSavingTier(true);
    const res = editingOption
      ? await adminFetch(`/api/admin/options/${editingOption.id}`, {
          method: "PATCH",
          body: payload,
        })
      : await adminFetch("/api/admin/options", {
          method: "POST",
          body: {
            listingId,
            ...payload,
          },
        });

    setSavingTier(false);
    if (!res.ok) {
      setTierError(res.error);
      return;
    }

    setTierModalOpen(false);
    setFeedback(
      editingOption
        ? `Updated ticket tier "${payload.name}".`
        : `Added ticket tier "${payload.name}".`,
    );
    await loadAll();
  };

  const handleToggleOptionActive = async (opt: AdminOptionRow) => {
    setError(null);
    const res = await adminFetch(`/api/admin/options/${opt.id}`, {
      method: "PATCH",
      body: { isActive: !opt.isActive },
    });
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setFeedback(
      `Ticket tier "${opt.name}" is now ${!opt.isActive ? "Active" : "Inactive"}.`,
    );
    await loadAll();
  };

  const handleDeleteOption = async (opt: AdminOptionRow) => {
    if (
      !window.confirm(
        `Delete ticket tier "${opt.name}"? Tiers with existing bookings cannot be deleted.`,
      )
    ) {
      return;
    }
    setError(null);
    const res = await adminFetch(`/api/admin/options/${opt.id}`, {
      method: "DELETE",
    });
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setFeedback(`Deleted ticket tier "${opt.name}".`);
    await loadAll();
  };

  if (loading && !listing) {
    return (
      <div className="space-y-4">
        <div className="h-24 animate-pulse rounded-2xl bg-white border border-slate-200" />
        <div className="h-96 animate-pulse rounded-2xl bg-white border border-slate-200" />
      </div>
    );
  }

  if (!listing) {
    return (
      <div className="rounded-2xl border border-rose-200 bg-white p-8 text-center">
        <p className="font-display text-lg font-bold text-[#090F24]">
          {error ?? "Listing not found"}
        </p>
        <Link
          href="/admin/listings"
          className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-[#090F24] px-4 py-2 text-xs font-semibold text-white"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Listings
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Top Action Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs">
        <div className="flex items-center gap-3 min-w-0">
          <Link
            href="/admin/listings"
            className="inline-flex items-center gap-1 rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            All Listings
          </Link>
          <div className="min-w-0">
            <p className="truncate font-display text-base font-bold text-[#090F24]">
              {listing.title}
            </p>
            <p className="truncate text-xs text-slate-500">
              /{listing.slug} • Status: <strong>{listing.status}</strong>
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            href={`/events/${listing.slug}`}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            View Public Page
            <ExternalLink className="h-3.5 w-3.5" />
          </Link>
          {canManageListings && listing.status !== "PUBLISHED" && (
            <button
              type="button"
              onClick={(e) => void handleSaveListing(e, "PUBLISHED")}
              disabled={savingListing}
              className="rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
            >
              Save & Publish
            </button>
          )}
          {canManageListings && listing.status === "PUBLISHED" && (
            <button
              type="button"
              onClick={(e) => void handleSaveListing(e, "UNLISTED")}
              disabled={savingListing}
              className="rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2 text-xs font-semibold text-amber-900 hover:bg-amber-100"
            >
              Unpublish
            </button>
          )}
        </div>
      </div>

      {activeOrganizerAuthStatus && activeOrganizerAuthStatus !== "AUTHORIZED" && (
        <div className="flex items-start gap-2.5 rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-950">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
          <div>
            <strong>Organizer Authorization Check:</strong>{" "}
            {listing.organizer.brandName} currently has status{" "}
            <strong>{activeOrganizerAuthStatus}</strong>. Verify written authorization and venue safety permits in{" "}
            <Link href="/admin/organizers" className="font-semibold underline">
              Organizers
            </Link>{" "}
            before publishing to customers.
          </div>
        </div>
      )}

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

      {/* Ticket Tiers / Options Panel */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
          <div className="flex items-center gap-2">
            <Ticket className="h-5 w-5 text-[#F97316]" />
            <div>
              <h2 className="font-display text-lg font-bold text-[#090F24]">
                Ticket Tiers & Inventory ({listing.options.length})
              </h2>
              <p className="text-xs text-slate-500">
                All prices, convenience fees, GST rates, sale windows, and order limits are live in PostgreSQL.
              </p>
            </div>
          </div>

          {canManageTickets && (
            <button
              type="button"
              onClick={openAddTier}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#090F24] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#1A1038]"
            >
              <Plus className="h-3.5 w-3.5 text-[#E2B74B]" />
              Add Ticket Tier
            </button>
          )}
        </div>

        {listing.options.length === 0 ? (
          <p className="mt-4 text-sm text-slate-500">
            No ticket tiers configured yet. Add at least one tier so buyers can book passes.
          </p>
        ) : (
          <div className="mt-4 grid gap-4 md:grid-cols-2">
            {listing.options.map((opt) => {
              const remaining = Math.max(0, opt.totalInventory - opt.soldCount);
              const pct =
                opt.totalInventory > 0
                  ? Math.min(
                      100,
                      Math.round((opt.soldCount / opt.totalInventory) * 100),
                    )
                  : 0;
              const entitlement = Number(opt.metadata?.entitlementCount ?? 1);

              return (
                <div
                  key={opt.id}
                  className={`rounded-2xl border p-4 ${
                    opt.isActive
                      ? "border-slate-200 bg-slate-50/50"
                      : "border-slate-200 bg-slate-100/80 opacity-80"
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="font-display text-base font-bold text-[#090F24]">
                          {opt.name}
                        </h3>
                        <code className="rounded bg-slate-200/70 px-1.5 py-0.5 text-[11px] text-slate-700">
                          {opt.sku}
                        </code>
                        <span
                          className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                            opt.isActive
                              ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                              : "border-slate-300 bg-slate-200 text-slate-600"
                          }`}
                        >
                          {opt.isActive ? "Active" : "Paused"}
                        </span>
                        <span className="rounded-full border border-blue-200 bg-blue-50 px-2 py-0.5 text-[10px] font-semibold text-blue-700">
                          {entitlement} guest{entitlement === 1 ? "" : "s"} / pass
                        </span>
                      </div>
                      {opt.description && (
                        <p className="mt-1 text-xs text-slate-600">
                          {opt.description}
                        </p>
                      )}
                    </div>

                    {canManageTickets && (
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => openEditTier(opt)}
                          className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-700 hover:bg-slate-50"
                          title="Edit tier"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleToggleOptionActive(opt)}
                          className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                        >
                          {opt.isActive ? "Pause" : "Enable"}
                        </button>
                        {opt.soldCount === 0 && (
                          <button
                            type="button"
                            onClick={() => void handleDeleteOption(opt)}
                            className="rounded-lg border border-rose-200 bg-rose-50 p-1.5 text-rose-600 hover:bg-rose-100"
                            title="Delete tier"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="mt-3 grid grid-cols-3 gap-2 rounded-xl bg-white p-2.5 text-xs border border-slate-100">
                    <div>
                      <span className="text-slate-400">Base Price</span>
                      <p className="font-bold text-[#090F24] fw-tabular">
                        {formatInrFromPaise(opt.pricePaise)}
                      </p>
                    </div>
                    <div>
                      <span className="text-slate-400">Conv. Fee</span>
                      <p className="font-semibold text-slate-700 fw-tabular">
                        {formatInrFromPaise(opt.feePaise)}
                      </p>
                    </div>
                    <div>
                      <span className="text-slate-400">GST</span>
                      <p className="font-semibold text-slate-700 fw-tabular">
                        {bpsToPercentInput(opt.taxRateBps)}%
                      </p>
                    </div>
                  </div>

                  <div className="mt-3">
                    <div className="flex items-center justify-between text-xs fw-tabular">
                      <span className="text-slate-600">
                        Sold: <strong>{opt.soldCount}</strong> /{" "}
                        {opt.totalInventory} ({remaining} left)
                      </span>
                      <span className="text-slate-500">
                        Limits: {opt.minPerOrder}–{opt.maxPerOrder}/order
                      </span>
                    </div>
                    <div className="mt-1 h-2 w-full overflow-hidden rounded-full bg-slate-200">
                      <div
                        className="h-full rounded-full bg-[#1D4ED8]"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>

                  {(opt.saleStartAt || opt.saleEndAt) && (
                    <p className="mt-2 text-[11px] text-slate-500">
                      Sale Window:{" "}
                      {opt.saleStartAt
                        ? formatIstDateTime(opt.saleStartAt)
                        : "Immediate"}{" "}
                      →{" "}
                      {opt.saleEndAt
                        ? formatIstDateTime(opt.saleEndAt)
                        : "Event start"}
                    </p>
                  )}

                  {Array.isArray(opt.inclusions) && opt.inclusions.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-1">
                      {opt.inclusions.map((inc, idx) => (
                        <span
                          key={idx}
                          className="rounded bg-white px-2 py-0.5 text-[11px] text-slate-600 border border-slate-200"
                        >
                          {inc}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Main Listing Editor Form */}
      <form onSubmit={(e) => void handleSaveListing(e)} className="space-y-6">
        {/* Core Details */}
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs space-y-4">
          <h2 className="font-display text-lg font-bold text-[#090F24]">
            Core Details & Classification
          </h2>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 uppercase">
                Title *
              </label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                disabled={!canManageListings}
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
                value={slug}
                onChange={(e) => setSlug(e.target.value)}
                disabled={!canManageListings}
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 uppercase">
                Status
              </label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as ListingStatus)}
                disabled={!canManageListings}
                className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                <option value="DRAFT">DRAFT</option>
                <option value="PUBLISHED">PUBLISHED</option>
                <option value="UNLISTED">UNLISTED</option>
                <option value="CLOSED">CLOSED</option>
              </select>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 uppercase">
                Category
              </label>
              <select
                value={categoryId}
                onChange={(e) => {
                  setCategoryId(e.target.value);
                  setSubcategoryId("");
                }}
                disabled={!canManageListings || categories.length === 0}
                className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                {categories.length === 0 ? (
                  <option value={listing.category.id}>
                    {listing.category.name}
                  </option>
                ) : (
                  categories.map((cat) => (
                    <option key={cat.id} value={cat.id}>
                      {cat.name}
                    </option>
                  ))
                )}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 uppercase">
                Subcategory
              </label>
              <select
                value={subcategoryId}
                onChange={(e) => setSubcategoryId(e.target.value)}
                disabled={!canManageListings}
                className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                <option value="">None</option>
                {activeSubcategories.length > 0
                  ? activeSubcategories.map((sub) => (
                      <option key={sub.id} value={sub.id}>
                        {sub.name}
                      </option>
                    ))
                  : listing.subcategory && (
                      <option value={listing.subcategory.id}>
                        {listing.subcategory.name}
                      </option>
                    )}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 uppercase">
                Organizer
              </label>
              <select
                value={organizerId}
                onChange={(e) => setOrganizerId(e.target.value)}
                disabled={!canManageListings || organizers.length === 0}
                className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                {organizers.length === 0 ? (
                  <option value={listing.organizer.id}>
                    {listing.organizer.brandName}
                  </option>
                ) : (
                  organizers.map((org) => (
                    <option key={org.id} value={org.id}>
                      {org.brandName} ({org.authorizationStatus})
                    </option>
                  ))
                )}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 uppercase">
                Booking Type
              </label>
              <select
                value={bookingType}
                onChange={(e) => setBookingType(e.target.value as BookingType)}
                disabled={!canManageListings}
                className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                <option value="EVENT_TICKET">EVENT_TICKET</option>
                <option value="DATE_RANGE_STAY">DATE_RANGE_STAY</option>
                <option value="TIMED_SLOT">TIMED_SLOT</option>
                <option value="REQUEST_INQUIRY">REQUEST_INQUIRY</option>
              </select>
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
              disabled={!canManageListings}
              className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 uppercase">
              Description *
            </label>
            <textarea
              rows={4}
              required
              minLength={10}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              disabled={!canManageListings}
              className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 uppercase">
                Commission Override (% — optional)
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                max="100"
                value={commissionOverridePct}
                onChange={(e) => setCommissionOverridePct(e.target.value)}
                placeholder="Blank = organizer default"
                disabled={!canManageListings}
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm fw-tabular"
              />
            </div>
            <div className="flex items-end pb-2">
              <label className="inline-flex items-center gap-2 text-sm font-medium text-slate-700">
                <input
                  type="checkbox"
                  checked={isFeatured}
                  onChange={(e) => setIsFeatured(e.target.checked)}
                  disabled={!canManageListings}
                  className="h-4 w-4 rounded border-slate-300"
                />
                Featured on Homepage
              </label>
            </div>
            <div className="flex items-end pb-2">
              <label className="inline-flex items-center gap-2 text-sm font-medium text-slate-700">
                <input
                  type="checkbox"
                  checked={isSample}
                  onChange={(e) => setIsSample(e.target.checked)}
                  disabled={!canManageListings}
                  className="h-4 w-4 rounded border-slate-300"
                />
                Mark as Illustrative Sample
              </label>
            </div>
          </div>
        </section>

        {/* Dynamic Category Attributes */}
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs space-y-4">
          <div>
            <h2 className="font-display text-lg font-bold text-[#090F24]">
              Category Attributes ({listing.category.name})
            </h2>
            <p className="text-xs text-slate-500">
              Dynamically generated from this category&apos;s{" "}
              <code>attributeSchema</code>. Edit fields in Categories Manager without code changes.
            </p>
          </div>

          {activeCategorySchema.length === 0 ? (
            <p className="text-xs text-slate-500">
              This category has no custom attribute fields defined.
            </p>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2">
              {activeCategorySchema.map((field) => {
                const rawVal = categoryAttributes[field.key];
                if (field.type === "boolean") {
                  return (
                    <label
                      key={field.key}
                      className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-3 text-sm font-medium text-slate-800"
                    >
                      <span>
                        {field.label}
                        {field.required ? " *" : ""}
                      </span>
                      <input
                        type="checkbox"
                        checked={Boolean(rawVal)}
                        disabled={!canManageListings}
                        onChange={(e) =>
                          setCategoryAttributes((prev) => ({
                            ...prev,
                            [field.key]: e.target.checked,
                          }))
                        }
                        className="h-4 w-4 rounded border-slate-300 text-[#1D4ED8]"
                      />
                    </label>
                  );
                }

                if (field.type === "select") {
                  return (
                    <div key={field.key}>
                      <label className="block text-xs font-semibold text-slate-700 uppercase">
                        {field.label}
                        {field.required ? " *" : ""}
                      </label>
                      <select
                        required={Boolean(field.required)}
                        disabled={!canManageListings}
                        value={typeof rawVal === "string" ? rawVal : ""}
                        onChange={(e) =>
                          setCategoryAttributes((prev) => ({
                            ...prev,
                            [field.key]: e.target.value,
                          }))
                        }
                        className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                      >
                        <option value="">Select {field.label}...</option>
                        {(field.options ?? []).map((opt) => (
                          <option key={opt} value={opt}>
                            {opt}
                          </option>
                        ))}
                      </select>
                    </div>
                  );
                }

                if (field.type === "number") {
                  return (
                    <div key={field.key}>
                      <label className="block text-xs font-semibold text-slate-700 uppercase">
                        {field.label}
                        {field.required ? " *" : ""}
                      </label>
                      <input
                        type="number"
                        required={Boolean(field.required)}
                        disabled={!canManageListings}
                        value={
                          typeof rawVal === "number" || typeof rawVal === "string"
                            ? String(rawVal)
                            : ""
                        }
                        onChange={(e) =>
                          setCategoryAttributes((prev) => ({
                            ...prev,
                            [field.key]:
                              e.target.value === ""
                                ? ""
                                : Number(e.target.value),
                          }))
                        }
                        className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm fw-tabular"
                      />
                    </div>
                  );
                }

                return (
                  <div key={field.key}>
                    <label className="block text-xs font-semibold text-slate-700 uppercase">
                      {field.label}
                      {field.required ? " *" : ""}
                    </label>
                    <input
                      type="text"
                      required={Boolean(field.required)}
                      disabled={!canManageListings}
                      value={typeof rawVal === "string" ? rawVal : String(rawVal ?? "")}
                      onChange={(e) =>
                        setCategoryAttributes((prev) => ({
                          ...prev,
                          [field.key]: e.target.value,
                        }))
                      }
                      className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                    />
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Venue & Schedule */}
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs space-y-4">
          <h2 className="font-display text-lg font-bold text-[#090F24]">
            Schedule, Venue & Location
          </h2>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold text-slate-700 uppercase">
                Starts At (IST)
              </label>
              <input
                type="datetime-local"
                value={startAtLocal}
                onChange={(e) => setStartAtLocal(e.target.value)}
                disabled={!canManageListings}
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
                disabled={!canManageListings}
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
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
                disabled={!canManageListings}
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
                disabled={!canManageListings}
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
                disabled={!canManageListings}
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 uppercase">
              Full Address *
            </label>
            <input
              type="text"
              required
              value={fullAddress}
              onChange={(e) => setFullAddress(e.target.value)}
              disabled={!canManageListings}
              className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 uppercase">
                Google Maps URL
              </label>
              <input
                type="text"
                value={mapUrl}
                onChange={(e) => setMapUrl(e.target.value)}
                disabled={!canManageListings}
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 uppercase">
                Latitude
              </label>
              <input
                type="number"
                step="any"
                value={latitude}
                onChange={(e) => setLatitude(e.target.value)}
                disabled={!canManageListings}
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm fw-tabular"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 uppercase">
                Longitude
              </label>
              <input
                type="number"
                step="any"
                value={longitude}
                onChange={(e) => setLongitude(e.target.value)}
                disabled={!canManageListings}
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm fw-tabular"
              />
            </div>
          </div>
        </section>

        {/* Media, Highlights, Rules, Policies */}
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs space-y-4">
          <h2 className="font-display text-lg font-bold text-[#090F24]">
            Media, Highlights, Rules & Policies
          </h2>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold text-slate-700 uppercase">
                Poster Image URL
              </label>
              <input
                type="text"
                value={posterUrl}
                onChange={(e) => setPosterUrl(e.target.value)}
                disabled={!canManageListings}
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
              <div className="mt-2 flex flex-wrap gap-1.5">
                {POSTER_PRESETS.map((preset) => (
                  <button
                    key={preset.url}
                    type="button"
                    disabled={!canManageListings}
                    onClick={() => setPosterUrl(preset.url)}
                    className={`rounded-lg border px-2 py-1 text-[11px] font-medium ${
                      posterUrl === preset.url
                        ? "border-[#1D4ED8] bg-blue-50 text-[#1D4ED8]"
                        : "border-slate-200 bg-slate-50 text-slate-600"
                    }`}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 uppercase">
                Gallery Image URLs (one per line)
              </label>
              <textarea
                rows={3}
                value={galleryText}
                onChange={(e) => setGalleryText(e.target.value)}
                disabled={!canManageListings}
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-xs font-mono"
              />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold text-slate-700 uppercase">
                Event Highlights (one per line)
              </label>
              <textarea
                rows={4}
                value={highlightsText}
                onChange={(e) => setHighlightsText(e.target.value)}
                disabled={!canManageListings}
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 uppercase">
                Venue & Entry Rules (one per line)
              </label>
              <textarea
                rows={4}
                value={rulesText}
                onChange={(e) => setRulesText(e.target.value)}
                disabled={!canManageListings}
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>

          {/* Listing-level policy overrides */}
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold tracking-wide text-[#090F24] uppercase">
                Listing-Specific Policy Overrides
              </h3>
              {canManageListings && (
                <button
                  type="button"
                  onClick={() =>
                    setPolicyEntries((prev) => [
                      ...prev,
                      { key: "", value: "" },
                    ])
                  }
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-[#090F24]"
                >
                  <Plus className="h-3 w-3" /> Add Policy Row
                </button>
              )}
            </div>
            <div className="mt-3 space-y-2">
              {policyEntries.map((row, idx) => (
                <div key={idx} className="flex flex-wrap gap-2">
                  <input
                    type="text"
                    value={row.key}
                    disabled={!canManageListings}
                    onChange={(e) =>
                      setPolicyEntries((prev) =>
                        prev.map((item, i) =>
                          i === idx ? { ...item, key: e.target.value } : item,
                        ),
                      )
                    }
                    placeholder="Key (e.g. refundPolicy)"
                    className="w-40 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-mono"
                  />
                  <input
                    type="text"
                    value={row.value}
                    disabled={!canManageListings}
                    onChange={(e) =>
                      setPolicyEntries((prev) =>
                        prev.map((item, i) =>
                          i === idx ? { ...item, value: e.target.value } : item,
                        ),
                      )
                    }
                    placeholder="Policy text displayed on event page"
                    className="flex-1 min-w-[200px] rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                  />
                  {canManageListings && (
                    <button
                      type="button"
                      onClick={() =>
                        setPolicyEntries((prev) =>
                          prev.filter((_, i) => i !== idx),
                        )
                      }
                      className="rounded-lg border border-rose-200 bg-rose-50 px-2 text-rose-600"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* SEO & Open Graph */}
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs space-y-4">
          <h2 className="font-display text-lg font-bold text-[#090F24]">
            SEO & Open Graph Metadata
          </h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold text-slate-700 uppercase">
                SEO Title
              </label>
              <input
                type="text"
                value={seoTitle}
                onChange={(e) => setSeoTitle(e.target.value)}
                disabled={!canManageListings}
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 uppercase">
                OG Share Image URL
              </label>
              <input
                type="text"
                value={ogImageUrl}
                onChange={(e) => setOgImageUrl(e.target.value)}
                disabled={!canManageListings}
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 uppercase">
              SEO Description
            </label>
            <textarea
              rows={2}
              value={seoDescription}
              onChange={(e) => setSeoDescription(e.target.value)}
              disabled={!canManageListings}
              className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
        </section>

        {canManageListings && (
          <div className="sticky bottom-4 z-20 flex justify-end">
            <button
              type="submit"
              disabled={savingListing}
              className="inline-flex items-center gap-2 rounded-2xl bg-[#090F24] px-6 py-3 text-sm font-semibold text-white shadow-xl hover:bg-[#1A1038] disabled:opacity-60"
            >
              <Save className="h-4 w-4 text-[#E2B74B]" />
              {savingListing ? "Saving Changes..." : "Save Listing Changes"}
            </button>
          </div>
        )}
      </form>

      {/* Ticket Tier Modal */}
      {tierModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
          <div className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 pb-4">
              <div>
                <h2 className="font-display text-xl font-bold text-[#090F24]">
                  {editingOption
                    ? `Edit Ticket Tier: ${editingOption.name}`
                    : "Add Ticket Tier"}
                </h2>
                <p className="text-xs text-slate-500">
                  Configure INR pricing, convenience fee, GST, sale window, and inventory limits.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setTierModalOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {tierError && (
              <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm font-medium text-rose-700">
                {tierError}
              </div>
            )}

            <form onSubmit={handleSaveTier} className="mt-5 space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 uppercase">
                    Tier Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={tierName}
                    onChange={(e) => setTierName(e.target.value)}
                    placeholder="e.g. Early Bird Couple Pass"
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 uppercase">
                    SKU * (uppercase alphanumeric / -)
                  </label>
                  <input
                    type="text"
                    required
                    value={tierSku}
                    onChange={(e) => setTierSku(e.target.value.toUpperCase())}
                    placeholder="KOPA-COUPLE-EB"
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-mono uppercase"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 uppercase">
                  Description
                </label>
                <input
                  type="text"
                  value={tierDescription}
                  onChange={(e) => setTierDescription(e.target.value)}
                  placeholder="Entry for 2 guests with curated welcome drinks"
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              <div className="grid gap-4 sm:grid-cols-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 uppercase">
                    Base Price (₹) *
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    required
                    value={tierPriceInr}
                    onChange={(e) => setTierPriceInr(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm fw-tabular"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 uppercase">
                    Convenience Fee (₹)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    required
                    value={tierFeeInr}
                    onChange={(e) => setTierFeeInr(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm fw-tabular"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 uppercase">
                    GST Rate (%)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    max="100"
                    required
                    value={tierGstPct}
                    onChange={(e) => setTierGstPct(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm fw-tabular"
                  />
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 uppercase">
                    Total Inventory *
                  </label>
                  <input
                    type="number"
                    min={editingOption?.soldCount ?? 0}
                    required
                    value={tierInventory}
                    onChange={(e) => setTierInventory(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm fw-tabular"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 uppercase">
                    Min / Order
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={50}
                    required
                    value={tierMinOrder}
                    onChange={(e) => setTierMinOrder(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm fw-tabular"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 uppercase">
                    Max / Order
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={50}
                    required
                    value={tierMaxOrder}
                    onChange={(e) => setTierMaxOrder(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm fw-tabular"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 uppercase">
                    Guests / Pass
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={20}
                    required
                    value={tierEntitlementCount}
                    onChange={(e) => setTierEntitlementCount(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm fw-tabular"
                  />
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 uppercase">
                    Sale Starts (IST — optional)
                  </label>
                  <input
                    type="datetime-local"
                    value={tierSaleStartLocal}
                    onChange={(e) => setTierSaleStartLocal(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 uppercase">
                    Sale Ends (IST — optional)
                  </label>
                  <input
                    type="datetime-local"
                    value={tierSaleEndLocal}
                    onChange={(e) => setTierSaleEndLocal(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-3">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 uppercase">
                    Validity Note
                  </label>
                  <input
                    type="text"
                    value={tierValidityNote}
                    onChange={(e) => setTierValidityNote(e.target.value)}
                    placeholder="Valid 31 Dec 8:00 PM – 1 Jan 1:30 AM IST"
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 uppercase">
                    Sort Order
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={tierSortOrder}
                    onChange={(e) => setTierSortOrder(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm fw-tabular"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 uppercase">
                  Inclusions (one per line)
                </label>
                <textarea
                  rows={3}
                  value={tierInclusionsText}
                  onChange={(e) => setTierInclusionsText(e.target.value)}
                  placeholder="Unlimited gourmet buffet&#10;2 welcome beverages&#10;Dedicated VIP lane entry"
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              <label className="inline-flex items-center gap-2 text-sm font-medium text-slate-700">
                <input
                  type="checkbox"
                  checked={tierActive}
                  onChange={(e) => setTierActive(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300"
                />
                Tier Active (available for purchase within sale window)
              </label>

              <div className="flex justify-end gap-3 border-t border-slate-200 pt-4">
                <button
                  type="button"
                  onClick={() => setTierModalOpen(false)}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingTier}
                  className="rounded-xl bg-[#090F24] px-5 py-2 text-sm font-semibold text-white hover:bg-[#1A1038] disabled:opacity-60"
                >
                  {savingTier
                    ? "Saving..."
                    : editingOption
                      ? "Save Ticket Tier"
                      : "Create Ticket Tier"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

export default function AdminListingDetailPage() {
  const params = useParams<{ id: string }>();
  const listingId = params?.id ?? "";

  return (
    <AdminShell
      title="Event & Ticket Tier Builder"
      subtitle="Edit listing details, dynamic category attributes, SEO & ticket inventory"
      requiredPermission={["listings:manage", "dashboard:view"]}
    >
      <ListingDetailEditorBody listingId={listingId} />
    </AdminShell>
  );
}
