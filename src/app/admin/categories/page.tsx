"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Edit3,
  FolderPlus,
  Layers,
  Plus,
  RefreshCw,
  Trash2,
  X,
} from "lucide-react";
import { AdminShell } from "@/components/admin/AdminShell";
import {
  adminFetch,
  POSTER_PRESETS,
  slugifyValue,
} from "@/lib/admin-client";

type BookingType =
  | "EVENT_TICKET"
  | "TIMED_SLOT"
  | "DATE_RANGE_STAY"
  | "REQUEST_INQUIRY";

type AttributeType = "text" | "boolean" | "select" | "number";

interface AttributeFieldDraft {
  key: string;
  label: string;
  type: AttributeType;
  required: boolean;
  optionsText: string;
}

interface AdminSubcategory {
  id: string;
  categoryId: string;
  slug: string;
  name: string;
  isActive: boolean;
  sortOrder: number;
}

interface AdminCategory {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  icon: string | null;
  bannerUrl: string | null;
  defaultBookingType: BookingType;
  attributeSchema: Array<{
    key: string;
    label: string;
    type: AttributeType;
    required?: boolean;
    options?: string[];
  }>;
  isActive: boolean;
  isFeatured: boolean;
  sortOrder: number;
  seoTitle: string | null;
  seoDescription: string | null;
  listingsCount: number;
  subcategories: AdminSubcategory[];
}

interface CategoriesListResponse {
  ok: true;
  categories: AdminCategory[];
}

const BOOKING_TYPES: ReadonlyArray<{ value: BookingType; label: string }> = [
  { value: "EVENT_TICKET", label: "Event Ticket (Pass / Seat)" },
  { value: "DATE_RANGE_STAY", label: "Date-Range Stay (Check-in / Out)" },
  { value: "TIMED_SLOT", label: "Timed Slot (Excursion / Activity)" },
  { value: "REQUEST_INQUIRY", label: "Request / Package Voucher" },
];

function toCamelKey(raw: string): string {
  const words = raw
    .trim()
    .replace(/[^a-zA-Z0-9\s_]/g, " ")
    .split(/\s+/)
    .filter(Boolean);
  if (words.length === 0) {
    return "";
  }
  return words
    .map((w, idx) =>
      idx === 0
        ? w.charAt(0).toLowerCase() + w.slice(1)
        : w.charAt(0).toUpperCase() + w.slice(1),
    )
    .join("")
    .replace(/[^a-zA-Z0-9_]/g, "");
}

export default function AdminCategoriesPage() {
  const [categories, setCategories] = useState<AdminCategory[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  // Category modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editingCategory, setEditingCategory] = useState<AdminCategory | null>(
    null,
  );
  const [slugManuallyEdited, setSlugManuallyEdited] = useState(false);
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [description, setDescription] = useState("");
  const [icon, setIcon] = useState("sparkles");
  const [bannerUrl, setBannerUrl] = useState("");
  const [defaultBookingType, setDefaultBookingType] =
    useState<BookingType>("EVENT_TICKET");
  const [sortOrder, setSortOrder] = useState("1");
  const [isActive, setIsActive] = useState(true);
  const [isFeatured, setIsFeatured] = useState(false);
  const [seoTitle, setSeoTitle] = useState("");
  const [seoDescription, setSeoDescription] = useState("");
  const [attributes, setAttributes] = useState<AttributeFieldDraft[]>([]);
  const [savingCategory, setSavingCategory] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);

  // Subcategory modal state
  const [subModalOpen, setSubModalOpen] = useState(false);
  const [subTargetCategory, setSubTargetCategory] =
    useState<AdminCategory | null>(null);
  const [editingSub, setEditingSub] = useState<AdminSubcategory | null>(null);
  const [subName, setSubName] = useState("");
  const [subSlug, setSubSlug] = useState("");
  const [subSlugEdited, setSubSlugEdited] = useState(false);
  const [subSortOrder, setSubSortOrder] = useState("1");
  const [subActive, setSubActive] = useState(true);
  const [savingSub, setSavingSub] = useState(false);
  const [subError, setSubError] = useState<string | null>(null);

  const loadCategories = useCallback(async () => {
    setLoading(true);
    setError(null);
    const res = await adminFetch<CategoriesListResponse>("/api/admin/categories");
    if (!res.ok) {
      setError(res.error);
      setLoading(false);
      return;
    }
    setCategories(res.data.categories);
    setLoading(false);
  }, []);

  useEffect(() => {
    void loadCategories();
  }, [loadCategories]);

  const openCreateCategory = () => {
    setEditingCategory(null);
    setSlugManuallyEdited(false);
    setName("");
    setSlug("");
    setDescription("");
    setIcon("sparkles");
    setBannerUrl(POSTER_PRESETS[0]?.url ?? "");
    setDefaultBookingType("EVENT_TICKET");
    setSortOrder(String(categories.length + 1));
    setIsActive(true);
    setIsFeatured(false);
    setSeoTitle("");
    setSeoDescription("");
    setAttributes([]);
    setModalError(null);
    setModalOpen(true);
  };

  const openEditCategory = (cat: AdminCategory) => {
    setEditingCategory(cat);
    setSlugManuallyEdited(true);
    setName(cat.name);
    setSlug(cat.slug);
    setDescription(cat.description ?? "");
    setIcon(cat.icon ?? "sparkles");
    setBannerUrl(cat.bannerUrl ?? "");
    setDefaultBookingType(cat.defaultBookingType);
    setSortOrder(String(cat.sortOrder));
    setIsActive(cat.isActive);
    setIsFeatured(cat.isFeatured);
    setSeoTitle(cat.seoTitle ?? "");
    setSeoDescription(cat.seoDescription ?? "");
    setAttributes(
      (Array.isArray(cat.attributeSchema) ? cat.attributeSchema : []).map(
        (field) => ({
          key: field.key,
          label: field.label,
          type: field.type,
          required: Boolean(field.required),
          optionsText: Array.isArray(field.options)
            ? field.options.join(", ")
            : "",
        }),
      ),
    );
    setModalError(null);
    setModalOpen(true);
  };

  const handleAddAttribute = () => {
    setAttributes((prev) => [
      ...prev,
      {
        key: "",
        label: "",
        type: "text",
        required: false,
        optionsText: "",
      },
    ]);
  };

  const handleUpdateAttribute = (
    idx: number,
    patch: Partial<AttributeFieldDraft>,
  ) => {
    setAttributes((prev) =>
      prev.map((item, i) => {
        if (i !== idx) {
          return item;
        }
        const next = { ...item, ...patch };
        if (patch.label !== undefined && !item.key) {
          next.key = toCamelKey(patch.label);
        }
        return next;
      }),
    );
  };

  const handleMoveAttribute = (idx: number, direction: -1 | 1) => {
    setAttributes((prev) => {
      const target = idx + direction;
      if (target < 0 || target >= prev.length) {
        return prev;
      }
      const copy = [...prev];
      const [moved] = copy.splice(idx, 1);
      copy.splice(target, 0, moved);
      return copy;
    });
  };

  const handleSaveCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    setModalError(null);

    const parsedSchema = [];
    for (const attr of attributes) {
      const cleanKey = attr.key.trim();
      const cleanLabel = attr.label.trim();
      if (!cleanKey || !cleanLabel) {
        setModalError("Every attribute field must have both a key and a label.");
        return;
      }
      if (!/^[a-zA-Z][a-zA-Z0-9_]*$/.test(cleanKey)) {
        setModalError(
          `Attribute key "${cleanKey}" must start with a letter and contain only letters, numbers, or underscores.`,
        );
        return;
      }
      const optionsList =
        attr.type === "select"
          ? attr.optionsText
              .split(",")
              .map((s) => s.trim())
              .filter(Boolean)
          : undefined;
      if (attr.type === "select" && (!optionsList || optionsList.length === 0)) {
        setModalError(
          `Select attribute "${cleanLabel}" requires at least one comma-separated option.`,
        );
        return;
      }
      parsedSchema.push({
        key: cleanKey,
        label: cleanLabel,
        type: attr.type,
        required: attr.required,
        ...(optionsList ? { options: optionsList } : {}),
      });
    }

    setSavingCategory(true);
    const payload = {
      kind: "category" as const,
      name: name.trim(),
      slug: slug.trim().toLowerCase(),
      description: description.trim() || null,
      icon: icon.trim() || null,
      bannerUrl: bannerUrl.trim() || null,
      defaultBookingType,
      attributeSchema: parsedSchema,
      isActive,
      isFeatured,
      sortOrder: Math.max(0, Number.parseInt(sortOrder, 10) || 0),
      seoTitle: seoTitle.trim() || null,
      seoDescription: seoDescription.trim() || null,
    };

    const res = editingCategory
      ? await adminFetch(`/api/admin/categories/${editingCategory.id}`, {
          method: "PATCH",
          body: payload,
        })
      : await adminFetch("/api/admin/categories", {
          method: "POST",
          body: payload,
        });

    setSavingCategory(false);
    if (!res.ok) {
      setModalError(res.error);
      return;
    }

    setModalOpen(false);
    setFeedback(
      editingCategory
        ? `Updated category "${payload.name}".`
        : `Created category "${payload.name}".`,
    );
    await loadCategories();
  };

  const handleQuickPatchCategory = async (
    cat: AdminCategory,
    patch: Record<string, unknown>,
    message: string,
  ) => {
    setError(null);
    const res = await adminFetch(`/api/admin/categories/${cat.id}`, {
      method: "PATCH",
      body: { kind: "category", ...patch },
    });
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setFeedback(message);
    await loadCategories();
  };

  const handleDeleteCategory = async (cat: AdminCategory) => {
    if (!window.confirm(`Delete category "${cat.name}"? This cannot be undone.`)) {
      return;
    }
    setError(null);
    const res = await adminFetch(`/api/admin/categories/${cat.id}`, {
      method: "DELETE",
    });
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setFeedback(`Deleted category "${cat.name}".`);
    await loadCategories();
  };

  const openCreateSubcategory = (cat: AdminCategory) => {
    setSubTargetCategory(cat);
    setEditingSub(null);
    setSubName("");
    setSubSlug("");
    setSubSlugEdited(false);
    setSubSortOrder(String(cat.subcategories.length + 1));
    setSubActive(true);
    setSubError(null);
    setSubModalOpen(true);
  };

  const openEditSubcategory = (cat: AdminCategory, sub: AdminSubcategory) => {
    setSubTargetCategory(cat);
    setEditingSub(sub);
    setSubName(sub.name);
    setSubSlug(sub.slug);
    setSubSlugEdited(true);
    setSubSortOrder(String(sub.sortOrder));
    setSubActive(sub.isActive);
    setSubError(null);
    setSubModalOpen(true);
  };

  const handleSaveSubcategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!subTargetCategory) {
      return;
    }
    setSubError(null);
    setSavingSub(true);

    const res = editingSub
      ? await adminFetch(`/api/admin/categories/${editingSub.id}`, {
          method: "PATCH",
          body: {
            kind: "subcategory",
            name: subName.trim(),
            slug: subSlug.trim().toLowerCase(),
            sortOrder: Math.max(0, Number.parseInt(subSortOrder, 10) || 0),
            isActive: subActive,
          },
        })
      : await adminFetch("/api/admin/categories", {
          method: "POST",
          body: {
            kind: "subcategory",
            categoryId: subTargetCategory.id,
            name: subName.trim(),
            slug: subSlug.trim().toLowerCase(),
            sortOrder: Math.max(0, Number.parseInt(subSortOrder, 10) || 0),
            isActive: subActive,
          },
        });

    setSavingSub(false);
    if (!res.ok) {
      setSubError(res.error);
      return;
    }
    setSubModalOpen(false);
    setFeedback(
      editingSub
        ? `Updated subcategory "${subName.trim()}".`
        : `Added subcategory "${subName.trim()}" under ${subTargetCategory.name}.`,
    );
    await loadCategories();
  };

  const handleToggleSubcategory = async (sub: AdminSubcategory) => {
    setError(null);
    const res = await adminFetch(`/api/admin/categories/${sub.id}`, {
      method: "PATCH",
      body: { kind: "subcategory", isActive: !sub.isActive },
    });
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setFeedback(
      `${sub.name} is now ${!sub.isActive ? "Active" : "Inactive"}.`,
    );
    await loadCategories();
  };

  const handleDeleteSubcategory = async (sub: AdminSubcategory) => {
    if (!window.confirm(`Delete subcategory "${sub.name}"?`)) {
      return;
    }
    setError(null);
    const res = await adminFetch(
      `/api/admin/categories/${sub.id}?kind=subcategory`,
      { method: "DELETE" },
    );
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setFeedback(`Deleted subcategory "${sub.name}".`);
    await loadCategories();
  };

  return (
    <AdminShell
      title="Categories & Attribute Schemas"
      subtitle="No-code marketplace categories, subcategories, booking modes & dynamic listing fields"
      requiredPermission="categories:manage"
      actions={
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void loadCategories()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            <span className="hidden sm:inline">Refresh</span>
          </button>
          <button
            type="button"
            onClick={openCreateCategory}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#090F24] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#1A1038]"
          >
            <FolderPlus className="h-3.5 w-3.5 text-[#E2B74B]" />
            <span>New Category</span>
          </button>
        </div>
      }
    >
      {error && (
        <div className="mb-5 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-700">
          {error}
        </div>
      )}
      {feedback && (
        <div className="mb-5 flex items-center justify-between gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800">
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

      {loading && categories.length === 0 ? (
        <div className="space-y-4">
          {Array.from({ length: 3 }).map((_, i) => (
            <div
              key={i}
              className="h-40 animate-pulse rounded-2xl border border-slate-200 bg-white"
            />
          ))}
        </div>
      ) : (
        <div className="space-y-5">
          {categories.map((cat, index) => (
            <section
              key={cat.id}
              className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs"
            >
              <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-[#090F24] text-xs font-bold text-[#E2B74B] fw-tabular">
                      #{cat.sortOrder}
                    </span>
                    <h2 className="font-display text-lg font-bold text-[#090F24]">
                      {cat.name}
                    </h2>
                    <code className="rounded-md bg-slate-100 px-2 py-0.5 text-xs text-slate-600">
                      /{cat.slug}
                    </code>
                    <span
                      className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                        cat.isActive
                          ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                          : "border-slate-200 bg-slate-100 text-slate-600"
                      }`}
                    >
                      {cat.isActive ? "Active on Storefront" : "Hidden / Inactive"}
                    </span>
                    {cat.isFeatured && (
                      <span className="rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800">
                        Featured
                      </span>
                    )}
                    <span className="rounded-full border border-blue-200 bg-blue-50 px-2.5 py-0.5 text-[11px] font-semibold text-blue-700">
                      {cat.defaultBookingType}
                    </span>
                  </div>

                  {cat.description && (
                    <p className="mt-2 text-sm text-slate-600">
                      {cat.description}
                    </p>
                  )}

                  <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                    <span className="font-semibold text-slate-700">
                      {cat.listingsCount} listing{cat.listingsCount === 1 ? "" : "s"}
                    </span>
                    <span>•</span>
                    <span>
                      {cat.attributeSchema?.length ?? 0} custom attribute field
                      {(cat.attributeSchema?.length ?? 0) === 1 ? "" : "s"}:
                    </span>
                    {(cat.attributeSchema ?? []).map((attr) => (
                      <span
                        key={attr.key}
                        className="rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] text-slate-700"
                      >
                        {attr.label}{" "}
                        <span className="text-slate-400">({attr.type})</span>
                      </span>
                    ))}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() =>
                      void handleQuickPatchCategory(
                        cat,
                        { sortOrder: Math.max(0, cat.sortOrder - 1) },
                        `Moved "${cat.name}" priority up.`,
                      )
                    }
                    disabled={index === 0}
                    title="Decrease sort order"
                    className="rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-50 disabled:opacity-40"
                  >
                    <ArrowUp className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      void handleQuickPatchCategory(
                        cat,
                        { sortOrder: cat.sortOrder + 1 },
                        `Moved "${cat.name}" priority down.`,
                      )
                    }
                    title="Increase sort order"
                    className="rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-50"
                  >
                    <ArrowDown className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      void handleQuickPatchCategory(
                        cat,
                        { isActive: !cat.isActive },
                        `${cat.name} is now ${!cat.isActive ? "Active" : "Inactive"}.`,
                      )
                    }
                    className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    {cat.isActive ? "Deactivate" : "Activate"}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      void handleQuickPatchCategory(
                        cat,
                        { isFeatured: !cat.isFeatured },
                        `${cat.name} featured status updated.`,
                      )
                    }
                    className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    {cat.isFeatured ? "Unfeature" : "Feature"}
                  </button>
                  <button
                    type="button"
                    onClick={() => openEditCategory(cat)}
                    className="inline-flex items-center gap-1 rounded-xl bg-[#1D4ED8] px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700"
                  >
                    <Edit3 className="h-3.5 w-3.5" />
                    Edit Schema
                  </button>
                  {cat.listingsCount === 0 && (
                    <button
                      type="button"
                      onClick={() => void handleDeleteCategory(cat)}
                      className="inline-flex items-center gap-1 rounded-xl border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-100"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>

              {/* Subcategories strip */}
              <div className="mt-4 border-t border-slate-100 pt-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold tracking-wide text-slate-500 uppercase">
                    <Layers className="h-3.5 w-3.5 text-[#F97316]" />
                    Subcategories ({cat.subcategories.length})
                  </span>
                  <button
                    type="button"
                    onClick={() => openCreateSubcategory(cat)}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-semibold text-[#090F24] hover:bg-slate-100"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Add Subcategory
                  </button>
                </div>

                {cat.subcategories.length === 0 ? (
                  <p className="mt-2 text-xs text-slate-400">
                    No subcategories yet. Add one to enable granular catalog filtering.
                  </p>
                ) : (
                  <div className="mt-2.5 flex flex-wrap gap-2">
                    {cat.subcategories.map((sub) => (
                      <div
                        key={sub.id}
                        className={`inline-flex items-center gap-2 rounded-xl border px-3 py-1.5 text-xs ${
                          sub.isActive
                            ? "border-slate-200 bg-slate-50 text-slate-800"
                            : "border-slate-200 bg-slate-100/70 text-slate-400 line-through"
                        }`}
                      >
                        <span className="font-semibold">{sub.name}</span>
                        <code className="text-[11px] text-slate-500">
                          {sub.slug}
                        </code>
                        <button
                          type="button"
                          onClick={() => void handleToggleSubcategory(sub)}
                          className="rounded px-1.5 py-0.5 text-[11px] font-semibold text-[#1D4ED8] hover:bg-blue-50"
                        >
                          {sub.isActive ? "Hide" : "Enable"}
                        </button>
                        <button
                          type="button"
                          onClick={() => openEditSubcategory(cat, sub)}
                          className="text-slate-500 hover:text-slate-900"
                          aria-label={`Edit ${sub.name}`}
                        >
                          <Edit3 className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDeleteSubcategory(sub)}
                          className="text-rose-500 hover:text-rose-700"
                          aria-label={`Delete ${sub.name}`}
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </section>
          ))}
        </div>
      )}

      {/* Category Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
          <div className="max-h-[92vh] w-full max-w-3xl overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 pb-4">
              <div>
                <h2 className="font-display text-xl font-bold text-[#090F24]">
                  {editingCategory
                    ? `Edit Category: ${editingCategory.name}`
                    : "Create Marketplace Category"}
                </h2>
                <p className="text-xs text-slate-500">
                  Configure booking model, storefront visibility, SEO, and custom listing attributes without code changes.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                aria-label="Close modal"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {modalError && (
              <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm font-medium text-rose-700">
                {modalError}
              </div>
            )}

            <form onSubmit={handleSaveCategory} className="mt-5 space-y-5">
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 uppercase">
                    Category Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => {
                      const nextName = e.target.value;
                      setName(nextName);
                      if (!slugManuallyEdited) {
                        setSlug(slugifyValue(nextName));
                      }
                    }}
                    placeholder="e.g. Boutique Stays & Villas"
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-[#1D4ED8] focus:outline-none"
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
                    onChange={(e) => {
                      setSlugManuallyEdited(true);
                      setSlug(e.target.value);
                    }}
                    placeholder="e.g. stays"
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-mono focus:border-[#1D4ED8] focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 uppercase">
                  Description
                </label>
                <textarea
                  rows={2}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Short editorial description shown on category landing headers"
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-[#1D4ED8] focus:outline-none"
                />
              </div>

              <div className="grid gap-4 sm:grid-cols-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 uppercase">
                    Default Booking Type
                  </label>
                  <select
                    value={defaultBookingType}
                    onChange={(e) =>
                      setDefaultBookingType(e.target.value as BookingType)
                    }
                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm focus:border-[#1D4ED8] focus:outline-none"
                  >
                    {BOOKING_TYPES.map((bt) => (
                      <option key={bt.value} value={bt.value}>
                        {bt.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 uppercase">
                    Icon Key
                  </label>
                  <input
                    type="text"
                    value={icon}
                    onChange={(e) => setIcon(e.target.value)}
                    placeholder="sparkles | bed-double | compass | wine"
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-[#1D4ED8] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 uppercase">
                    Sort Order
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={10000}
                    value={sortOrder}
                    onChange={(e) => setSortOrder(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm fw-tabular focus:border-[#1D4ED8] focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 uppercase">
                    Banner Image URL
                  </label>
                  <input
                    type="text"
                    value={bannerUrl}
                    onChange={(e) => setBannerUrl(e.target.value)}
                    placeholder="/posters/kopa-nye-galaxia.svg"
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-[#1D4ED8] focus:outline-none"
                  />
                </div>
                <div className="flex flex-wrap items-end gap-4 pb-2">
                  <label className="inline-flex items-center gap-2 text-sm font-medium text-slate-700">
                    <input
                      type="checkbox"
                      checked={isActive}
                      onChange={(e) => setIsActive(e.target.checked)}
                      className="h-4 w-4 rounded border-slate-300 text-[#1D4ED8]"
                    />
                    Active on Storefront
                  </label>
                  <label className="inline-flex items-center gap-2 text-sm font-medium text-slate-700">
                    <input
                      type="checkbox"
                      checked={isFeatured}
                      onChange={(e) => setIsFeatured(e.target.checked)}
                      className="h-4 w-4 rounded border-slate-300 text-[#F97316]"
                    />
                    Featured
                  </label>
                </div>
              </div>

              {/* Dynamic Attribute Schema Builder */}
              <div className="rounded-2xl border border-slate-200 bg-slate-50/80 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-bold text-[#090F24]">
                      Dynamic Attribute Schema Builder
                    </h3>
                    <p className="text-xs text-slate-500">
                      Define custom fields rendered automatically on listings in this category.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleAddAttribute}
                    className="inline-flex items-center gap-1 rounded-xl bg-[#090F24] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#1A1038]"
                  >
                    <Plus className="h-3.5 w-3.5 text-[#E2B74B]" />
                    Add Field
                  </button>
                </div>

                {attributes.length === 0 ? (
                  <p className="mt-3 text-xs text-slate-500">
                    No custom fields defined yet. Click &quot;Add Field&quot; to add category-specific attributes (e.g. Dress Code, Check-in Time, Difficulty).
                  </p>
                ) : (
                  <div className="mt-3 space-y-3">
                    {attributes.map((attr, idx) => (
                      <div
                        key={idx}
                        className="rounded-xl border border-slate-200 bg-white p-3 space-y-2.5"
                      >
                        <div className="grid gap-2.5 sm:grid-cols-12">
                          <div className="sm:col-span-4">
                            <label className="block text-[11px] font-semibold text-slate-500 uppercase">
                              Label *
                            </label>
                            <input
                              type="text"
                              value={attr.label}
                              onChange={(e) =>
                                handleUpdateAttribute(idx, {
                                  label: e.target.value,
                                })
                              }
                              placeholder="e.g. Meal Plan"
                              className="mt-0.5 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                            />
                          </div>
                          <div className="sm:col-span-3">
                            <label className="block text-[11px] font-semibold text-slate-500 uppercase">
                              Field Key *
                            </label>
                            <input
                              type="text"
                              value={attr.key}
                              onChange={(e) =>
                                handleUpdateAttribute(idx, {
                                  key: e.target.value,
                                })
                              }
                              placeholder="mealPlan"
                              className="mt-0.5 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-mono"
                            />
                          </div>
                          <div className="sm:col-span-3">
                            <label className="block text-[11px] font-semibold text-slate-500 uppercase">
                              Input Type
                            </label>
                            <select
                              value={attr.type}
                              onChange={(e) =>
                                handleUpdateAttribute(idx, {
                                  type: e.target.value as AttributeType,
                                })
                              }
                              className="mt-0.5 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                            >
                              <option value="text">Text</option>
                              <option value="number">Number</option>
                              <option value="boolean">Yes / No Toggle</option>
                              <option value="select">Select Dropdown</option>
                            </select>
                          </div>
                          <div className="sm:col-span-2 flex items-end justify-end gap-1 pb-0.5">
                            <button
                              type="button"
                              onClick={() => handleMoveAttribute(idx, -1)}
                              disabled={idx === 0}
                              className="rounded-lg border border-slate-200 p-1.5 text-slate-500 hover:bg-slate-50 disabled:opacity-30"
                              aria-label="Move up"
                            >
                              <ArrowUp className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleMoveAttribute(idx, 1)}
                              disabled={idx === attributes.length - 1}
                              className="rounded-lg border border-slate-200 p-1.5 text-slate-500 hover:bg-slate-50 disabled:opacity-30"
                              aria-label="Move down"
                            >
                              <ArrowDown className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setAttributes((prev) =>
                                  prev.filter((_, i) => i !== idx),
                                )
                              }
                              className="rounded-lg border border-rose-200 bg-rose-50 p-1.5 text-rose-600 hover:bg-rose-100"
                              aria-label="Remove field"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-4">
                          <label className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700">
                            <input
                              type="checkbox"
                              checked={attr.required}
                              onChange={(e) =>
                                handleUpdateAttribute(idx, {
                                  required: e.target.checked,
                                })
                              }
                              className="h-3.5 w-3.5 rounded border-slate-300"
                            />
                            Required field
                          </label>

                          {attr.type === "select" && (
                            <div className="flex-1 min-w-[220px]">
                              <input
                                type="text"
                                value={attr.optionsText}
                                onChange={(e) =>
                                  handleUpdateAttribute(idx, {
                                    optionsText: e.target.value,
                                  })
                                }
                                placeholder="Comma-separated options, e.g. Room Only, Breakfast Included, All Meals"
                                className="w-full rounded-lg border border-slate-300 px-2.5 py-1 text-xs"
                              />
                            </div>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 uppercase">
                    SEO Title
                  </label>
                  <input
                    type="text"
                    value={seoTitle}
                    onChange={(e) => setSeoTitle(e.target.value)}
                    placeholder="Optional custom meta title"
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 uppercase">
                    SEO Description
                  </label>
                  <input
                    type="text"
                    value={seoDescription}
                    onChange={(e) => setSeoDescription(e.target.value)}
                    placeholder="Optional meta description"
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-3 border-t border-slate-200 pt-4">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingCategory}
                  className="rounded-xl bg-[#090F24] px-5 py-2 text-sm font-semibold text-white hover:bg-[#1A1038] disabled:opacity-60"
                >
                  {savingCategory
                    ? "Saving..."
                    : editingCategory
                      ? "Save Category"
                      : "Create Category"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Subcategory Modal */}
      {subModalOpen && subTargetCategory && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <div>
                <h2 className="font-display text-lg font-bold text-[#090F24]">
                  {editingSub ? "Edit Subcategory" : "Add Subcategory"}
                </h2>
                <p className="text-xs text-slate-500">
                  Category: <strong>{subTargetCategory.name}</strong>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSubModalOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {subError && (
              <div className="mt-3 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
                {subError}
              </div>
            )}

            <form onSubmit={handleSaveSubcategory} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 uppercase">
                  Subcategory Name *
                </label>
                <input
                  type="text"
                  required
                  value={subName}
                  onChange={(e) => {
                    const next = e.target.value;
                    setSubName(next);
                    if (!subSlugEdited) {
                      setSubSlug(slugifyValue(next));
                    }
                  }}
                  placeholder="e.g. Rooftop & Lounge Celebrations"
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 uppercase">
                  Slug *
                </label>
                <input
                  type="text"
                  required
                  value={subSlug}
                  onChange={(e) => {
                    setSubSlugEdited(true);
                    setSubSlug(e.target.value);
                  }}
                  placeholder="e.g. rooftop"
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-mono"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 uppercase">
                    Sort Order
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={subSortOrder}
                    onChange={(e) => setSubSortOrder(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm fw-tabular"
                  />
                </div>
                <div className="flex items-end pb-2">
                  <label className="inline-flex items-center gap-2 text-sm font-medium text-slate-700">
                    <input
                      type="checkbox"
                      checked={subActive}
                      onChange={(e) => setSubActive(e.target.checked)}
                      className="h-4 w-4 rounded border-slate-300"
                    />
                    Active
                  </label>
                </div>
              </div>
              <div className="flex justify-end gap-2 border-t border-slate-200 pt-4">
                <button
                  type="button"
                  onClick={() => setSubModalOpen(false)}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingSub}
                  className="rounded-xl bg-[#090F24] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1A1038] disabled:opacity-60"
                >
                  {savingSub ? "Saving..." : "Save Subcategory"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </AdminShell>
  );
}
