"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  RefreshCw,
  Search,
  ShieldCheck,
} from "lucide-react";
import { AdminShell } from "@/components/admin/AdminShell";
import { adminFetch, formatIstDateTime } from "@/lib/admin-client";

interface AuditLogEntry {
  id: string;
  actorUserId: string | null;
  entityType: string;
  entityId: string;
  action: string;
  beforeJson: unknown;
  afterJson: unknown;
  ipAddress: string | null;
  createdAt: string;
  actor: {
    id: string;
    name: string;
    email: string;
    role: string;
  } | null;
}

interface AuditLogsResponse {
  ok: true;
  total: number;
  limit: number;
  offset: number;
  logs: AuditLogEntry[];
}

export default function AdminAuditLogsPage() {
  return (
    <AdminShell
      title="Audit Logs"
      subtitle="Immutable trail of price, inventory, organizer, policy, ticket, and refund mutations"
      requiredPermission="audit:view"
    >
      <AuditLogsWorkspace />
    </AdminShell>
  );
}

function AuditLogsWorkspace() {
  const [logs, setLogs] = useState<AuditLogEntry[]>([]);
  const [total, setTotal] = useState(0);
  const [offset, setOffset] = useState(0);
  const limit = 30;
  const [entityType, setEntityType] = useState("");
  const [actionFilter, setActionFilter] = useState("");
  const [loading, setLoading] = useState(true);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadLogs = useCallback(async () => {
    setLoading(true);
    setError(null);
    const params = new URLSearchParams();
    params.set("limit", String(limit));
    params.set("offset", String(offset));
    if (entityType) {
      params.set("entityType", entityType);
    }
    if (actionFilter.trim()) {
      params.set("action", actionFilter.trim());
    }

    const res = await adminFetch<AuditLogsResponse>(
      `/api/admin/audit-logs?${params.toString()}`,
    );
    if (res.ok) {
      setLogs(res.data.logs);
      setTotal(res.data.total);
    } else {
      setError(res.error);
    }
    setLoading(false);
  }, [actionFilter, entityType, offset]);

  useEffect(() => {
    void loadLogs();
  }, [loadLogs]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex flex-wrap items-center gap-3">
          <select
            aria-label="Filter by entity type"
            value={entityType}
            onChange={(e) => {
              setOffset(0);
              setEntityType(e.target.value);
            }}
            className="rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-800"
          >
            <option value="">All Entities</option>
            <option value="Listing">Listing</option>
            <option value="ListingOption">ListingOption (Price/Inventory)</option>
            <option value="Category">Category</option>
            <option value="Subcategory">Subcategory</option>
            <option value="Organizer">Organizer</option>
            <option value="Booking">Booking</option>
            <option value="Ticket">Ticket</option>
            <option value="Refund">Refund</option>
            <option value="SitePolicy">SitePolicy</option>
            <option value="AdminUser">AdminUser</option>
          </select>

          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={actionFilter}
              onChange={(e) => {
                setOffset(0);
                setActionFilter(e.target.value);
              }}
              placeholder="Filter action (e.g. REFUND, PRICE)"
              className="rounded-xl border border-slate-300 py-2 pl-9 pr-3 text-sm text-slate-800 focus:border-[#1D4ED8] focus:outline-none"
            />
          </div>
        </div>

        <button
          type="button"
          onClick={() => void loadLogs()}
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
          Refresh
        </button>
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-900">
          {error}
        </div>
      )}

      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
            <thead className="bg-slate-50 text-xs font-semibold text-slate-600">
              <tr>
                <th className="px-4 py-3">Timestamp (IST)</th>
                <th className="px-4 py-3">Actor</th>
                <th className="px-4 py-3">Action</th>
                <th className="px-4 py-3">Entity</th>
                <th className="px-4 py-3 text-right">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {logs.length === 0 ? (
                <tr>
                  <td
                    colSpan={5}
                    className="px-4 py-8 text-center text-sm text-slate-500"
                  >
                    {loading ? "Loading audit logs..." : "No matching audit entries."}
                  </td>
                </tr>
              ) : (
                logs.map((entry) => {
                  const expanded = expandedId === entry.id;
                  return (
                    <React.Fragment key={entry.id}>
                      <tr className="hover:bg-slate-50/70">
                        <td className="whitespace-nowrap px-4 py-3 text-xs text-slate-600">
                          {formatIstDateTime(entry.createdAt)}
                        </td>
                        <td className="px-4 py-3 text-xs">
                          {entry.actor ? (
                            <>
                              <p className="font-semibold text-slate-900">
                                {entry.actor.name}
                              </p>
                              <p className="text-slate-500">
                                {entry.actor.role}
                                {entry.ipAddress ? ` · ${entry.ipAddress}` : ""}
                              </p>
                            </>
                          ) : (
                            <span className="text-slate-500">System</span>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <span className="inline-flex items-center gap-1 rounded-full bg-slate-900 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-white">
                            <ShieldCheck className="h-3 w-3 text-[#E2B74B]" />
                            {entry.action}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-xs">
                          <span className="font-semibold text-slate-800">
                            {entry.entityType}
                          </span>
                          <div className="font-mono text-[11px] text-slate-500">
                            {entry.entityId}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedId(expanded ? null : entry.id)
                            }
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
                          >
                            {expanded ? (
                              <>
                                Hide <ChevronUp className="h-3.5 w-3.5" />
                              </>
                            ) : (
                              <>
                                Diff <ChevronDown className="h-3.5 w-3.5" />
                              </>
                            )}
                          </button>
                        </td>
                      </tr>
                      {expanded && (
                        <tr className="bg-slate-50">
                          <td colSpan={5} className="px-4 py-4">
                            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                              <div>
                                <p className="mb-1 text-xs font-semibold text-slate-500">
                                  Before
                                </p>
                                <pre className="max-h-56 overflow-auto rounded-xl border border-slate-200 bg-white p-3 font-mono text-[11px] text-slate-700">
                                  {JSON.stringify(entry.beforeJson ?? null, null, 2)}
                                </pre>
                              </div>
                              <div>
                                <p className="mb-1 text-xs font-semibold text-slate-500">
                                  After
                                </p>
                                <pre className="max-h-56 overflow-auto rounded-xl border border-slate-200 bg-white p-3 font-mono text-[11px] text-slate-700">
                                  {JSON.stringify(entry.afterJson ?? null, null, 2)}
                                </pre>
                              </div>
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {total > limit && (
          <div className="flex items-center justify-between border-t border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-600">
            <span>
              Showing {offset + 1}–{Math.min(offset + limit, total)} of {total}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={offset === 0}
                onClick={() => setOffset((o) => Math.max(0, o - limit))}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 disabled:opacity-40"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
                Prev
              </button>
              <button
                type="button"
                disabled={offset + limit >= total}
                onClick={() => setOffset((o) => o + limit)}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 disabled:opacity-40"
              >
                Next
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
