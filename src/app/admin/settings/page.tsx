"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  CheckCircle2,
  Eye,
  FileText,
  RefreshCw,
  Save,
  Server,
  ShieldCheck,
} from "lucide-react";
import { AdminShell } from "@/components/admin/AdminShell";
import { PolicyMarkdown } from "@/components/common/PolicyMarkdown";
import { adminFetch, formatIstDateTime } from "@/lib/admin-client";

interface SitePolicyRow {
  id: string;
  key: string;
  title: string;
  contentMarkdown: string;
  updatedBy: { id: string; name: string; email: string } | null;
  createdAt: string;
  updatedAt: string;
}

interface HealthSummary {
  ok: boolean;
  database?: string;
  paymentMode?: string;
  emailMode?: string;
  whatsappMode?: string;
}

const POLICY_KEYS_ORDER = ["TERMS", "PRIVACY", "REFUND", "SUPPORT", "ABOUT"];

export default function AdminSettingsPage() {
  return (
    <AdminShell
      title="Policies & System Settings"
      subtitle="Manage configurable legal policies, support text, and verify live operational modes"
      requiredPermission="policies:manage"
    >
      <PoliciesSettingsWorkspace />
    </AdminShell>
  );
}

function PoliciesSettingsWorkspace() {
  const [policies, setPolicies] = useState<SitePolicyRow[]>([]);
  const [selectedKey, setSelectedKey] = useState("TERMS");
  const [title, setTitle] = useState("");
  const [contentMarkdown, setContentMarkdown] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [showPreview, setShowPreview] = useState(true);
  const [banner, setBanner] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);
  const [health, setHealth] = useState<HealthSummary | null>(null);

  const selectPolicyFromList = useCallback(
    (rows: SitePolicyRow[], key: string) => {
      const match = rows.find((r) => r.key === key) ?? rows[0];
      if (match) {
        setSelectedKey(match.key);
        setTitle(match.title);
        setContentMarkdown(match.contentMarkdown);
      } else {
        setSelectedKey(key);
        setTitle("");
        setContentMarkdown("");
      }
    },
    [],
  );

  const loadAll = useCallback(
    async (keepKey?: string) => {
      setLoading(true);
      const [policiesRes, healthRes] = await Promise.all([
        adminFetch<{ ok: true; policies: SitePolicyRow[] }>(
          "/api/admin/policies",
        ),
        adminFetch<HealthSummary>("/api/health"),
      ]);

      if (policiesRes.ok) {
        const sorted = [...policiesRes.data.policies].sort((a, b) => {
          const ai = POLICY_KEYS_ORDER.indexOf(a.key);
          const bi = POLICY_KEYS_ORDER.indexOf(b.key);
          return (ai === -1 ? 99 : ai) - (bi === -1 ? 99 : bi);
        });
        setPolicies(sorted);
        selectPolicyFromList(sorted, keepKey ?? selectedKey);
      } else {
        setBanner({ type: "error", text: policiesRes.error });
      }

      if (healthRes.ok) {
        setHealth(healthRes.data);
      }
      setLoading(false);
    },
    [selectPolicyFromList, selectedKey],
  );

  useEffect(() => {
    void loadAll("TERMS");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setBanner(null);
    setSaving(true);
    const res = await adminFetch<{ ok: true; policy: SitePolicyRow }>(
      "/api/admin/policies",
      {
        method: "PATCH",
        body: {
          key: selectedKey,
          title,
          contentMarkdown,
        },
      },
    );

    if (res.ok) {
      setBanner({
        type: "success",
        text: `${selectedKey} policy updated and logged in audit trail.`,
      });
      await loadAll(selectedKey);
    } else {
      setBanner({ type: "error", text: res.error });
    }
    setSaving(false);
  }

  const activePolicy = policies.find((p) => p.key === selectedKey);

  return (
    <div className="space-y-6">
      {/* Safe Operational Modes Strip */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Server className="h-5 w-5 text-[#1D4ED8]" />
            <h2 className="text-base font-semibold text-[#090F24]">
              Active Runtime Configuration (Read-Only)
            </h2>
          </div>
          <button
            type="button"
            onClick={() => void loadAll(selectedKey)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </button>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-4">
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
            <span className="text-xs text-slate-500">Database</span>
            <p className="mt-0.5 text-sm font-semibold text-slate-900">
              {health?.database ?? (health?.ok ? "Connected" : "Checking...")}
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
            <span className="text-xs text-slate-500">Payment Gateway Mode</span>
            <p className="mt-0.5 text-sm font-semibold uppercase text-slate-900">
              {health?.paymentMode ?? "sandbox"}
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
            <span className="text-xs text-slate-500">Email Transport</span>
            <p className="mt-0.5 text-sm font-semibold uppercase text-slate-900">
              {health?.emailMode ?? "sandbox"}
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
            <span className="text-xs text-slate-500">WhatsApp Transport</span>
            <p className="mt-0.5 text-sm font-semibold uppercase text-slate-900">
              {health?.whatsappMode ?? "sandbox"}
            </p>
          </div>
        </div>
        <p className="mt-3 flex items-center gap-1.5 text-xs text-slate-500">
          <ShieldCheck className="h-4 w-4 text-emerald-600" />
          Gateway secret keys, webhook secrets, and signing keys are isolated to
          server environment variables and never exposed to browser sessions.
        </p>
      </section>

      {banner && (
        <div
          className={`flex items-center gap-2 rounded-xl border px-4 py-3 text-sm ${
            banner.type === "success"
              ? "border-emerald-200 bg-emerald-50 text-emerald-900"
              : "border-red-200 bg-red-50 text-red-900"
          }`}
        >
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          {banner.text}
        </div>
      )}

      {/* Policy Selector Tabs */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
          <div className="flex flex-wrap gap-2">
            {POLICY_KEYS_ORDER.map((key) => {
              const active = selectedKey === key;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => selectPolicyFromList(policies, key)}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
                    active
                      ? "bg-[#090F24] text-white"
                      : "border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
                  }`}
                >
                  <FileText className="h-3.5 w-3.5" />
                  {key}
                </button>
              );
            })}
          </div>
          <button
            type="button"
            onClick={() => setShowPreview((p) => !p)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <Eye className="h-3.5 w-3.5" />
            {showPreview ? "Hide Preview" : "Show Live Preview"}
          </button>
        </div>

        <form onSubmit={handleSave} className="mt-5 space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Policy Title
              </label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm text-slate-900 focus:border-[#1D4ED8] focus:outline-none"
              />
            </div>
            <div className="flex items-end text-xs text-slate-500">
              {activePolicy ? (
                <div>
                  Last updated {formatIstDateTime(activePolicy.updatedAt)}
                  {activePolicy.updatedBy
                    ? ` by ${activePolicy.updatedBy.name}`
                    : ""}
                </div>
              ) : (
                <div>Not yet created — saving will create {selectedKey}</div>
              )}
            </div>
          </div>

          <div
            className={`grid grid-cols-1 gap-5 ${
              showPreview ? "lg:grid-cols-2" : ""
            }`}
          >
            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Policy Content (Markdown)
              </label>
              <textarea
                required
                rows={16}
                value={contentMarkdown}
                onChange={(e) => setContentMarkdown(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-300 p-3.5 font-mono text-xs leading-relaxed text-slate-900 focus:border-[#1D4ED8] focus:outline-none"
              />
            </div>

            {showPreview && (
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                <p className="mb-3 border-b border-slate-200 pb-2 text-xs font-semibold text-slate-500">
                  Public Page Preview (/policies/{selectedKey.toLowerCase()})
                </p>
                <h3 className="font-display text-xl font-bold text-[#090F24]">
                  {title || selectedKey}
                </h3>
                <div className="mt-3 max-h-[380px] overflow-y-auto pr-1 text-sm">
                  <PolicyMarkdown markdown={contentMarkdown} />
                </div>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-4">
            <p className="text-xs text-slate-500">
              Ensure all legal, GST, and cancellation terms are approved by
              FunWindo legal/tax advisers before publishing live events.
            </p>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 rounded-xl bg-[#F97316] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#EA580C] disabled:opacity-50"
            >
              <Save className="h-4 w-4" />
              {saving ? "Saving..." : `Save ${selectedKey} Policy`}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
