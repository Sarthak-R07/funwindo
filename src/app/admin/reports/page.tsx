"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  BarChart3,
  Download,
  Filter,
  IndianRupee,
  RefreshCw,
} from "lucide-react";
import { AdminShell } from "@/components/admin/AdminShell";
import { adminFetch, formatInrFromPaise } from "@/lib/admin-client";

interface CommissionReportRow {
  listingId: string;
  listingSlug: string;
  listingTitle: string;
  organizerId: string;
  organizerBrandName: string;
  organizerLegalName: string;
  confirmedBookingsCount: number;
  refundedBookingsCount: number;
  ticketsSoldCount: number;
  gmvPaise: number;
  subtotalPaise: number;
  feePaise: number;
  taxPaise: number;
  commissionPaise: number;
  gatewayFeeEstPaise: number;
  refundedPaise: number;
  organizerPayablePaise: number;
}

interface CommissionReportTotals {
  confirmedBookingsCount: number;
  refundedBookingsCount: number;
  ticketsSoldCount: number;
  gmvPaise: number;
  subtotalPaise: number;
  feePaise: number;
  taxPaise: number;
  commissionPaise: number;
  gatewayFeeEstPaise: number;
  refundedPaise: number;
  organizerPayablePaise: number;
}

interface CommissionReportResponse {
  ok: true;
  rows: CommissionReportRow[];
  totals: CommissionReportTotals;
}

interface ListingOption {
  id: string;
  title: string;
}

interface OrganizerOption {
  id: string;
  brandName: string;
}

function CommissionReportsBody() {
  const [report, setReport] = useState<CommissionReportResponse | null>(null);
  const [listings, setListings] = useState<ListingOption[]>([]);
  const [organizers, setOrganizers] = useState<OrganizerOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [downloadingCsv, setDownloadingCsv] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [listingId, setListingId] = useState("ALL");
  const [organizerId, setOrganizerId] = useState("ALL");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");

  const queryString = useMemo(() => {
    const params = new URLSearchParams();
    if (listingId !== "ALL") {
      params.set("listingId", listingId);
    }
    if (organizerId !== "ALL") {
      params.set("organizerId", organizerId);
    }
    if (fromDate) {
      params.set("from", `${fromDate}T00:00:00+05:30`);
    }
    if (toDate) {
      params.set("to", `${toDate}T23:59:59.999+05:30`);
    }
    return params.toString();
  }, [fromDate, listingId, organizerId, toDate]);

  const loadFilterOptions = useCallback(async () => {
    const [listingsRes, organizersRes] = await Promise.all([
      adminFetch<{ ok: true; listings: ListingOption[] }>("/api/admin/listings"),
      adminFetch<{ ok: true; organizers: OrganizerOption[] }>(
        "/api/admin/organizers",
      ),
    ]);
    if (listingsRes.ok) {
      setListings(listingsRes.data.listings);
    }
    if (organizersRes.ok) {
      setOrganizers(organizersRes.data.organizers);
    }
  }, []);

  const loadReport = useCallback(async () => {
    setLoading(true);
    setError(null);

    const url = queryString
      ? `/api/admin/reports/commission?${queryString}`
      : "/api/admin/reports/commission";
    const res = await adminFetch<CommissionReportResponse>(url);
    if (!res.ok) {
      setError(res.error);
      setLoading(false);
      return;
    }

    setReport(res.data);
    setLoading(false);
  }, [queryString]);

  useEffect(() => {
    void loadFilterOptions();
  }, [loadFilterOptions]);

  useEffect(() => {
    void loadReport();
  }, [loadReport]);

  const handleExportCsv = async () => {
    setDownloadingCsv(true);
    setError(null);

    try {
      const csvUrl = `/api/admin/reports/commission?format=csv${queryString ? `&${queryString}` : ""}`;
      const response = await fetch(csvUrl, {
        credentials: "same-origin",
        cache: "no-store",
      });
      if (!response.ok) {
        setError(`CSV export failed with status ${response.status}`);
        setDownloadingCsv(false);
        return;
      }

      const blob = await response.blob();
      const objectUrl = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = objectUrl;
      link.download = "funwindo-commission-report.csv";
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(objectUrl);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to export CSV report",
      );
    } finally {
      setDownloadingCsv(false);
    }
  };

  const resetFilters = () => {
    setListingId("ALL");
    setOrganizerId("ALL");
    setFromDate("");
    setToDate("");
  };

  const totals = report?.totals;

  return (
    <div className="space-y-6">
      {/* Filters & CSV Export */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-semibold tracking-wider text-slate-500 uppercase">
            <Filter className="h-3.5 w-3.5" />
            Reconciliation Filters
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={resetFilters}
              className="rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50"
            >
              Reset
            </button>
            <button
              type="button"
              onClick={() => void loadReport()}
              disabled={loading}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
              Refresh
            </button>
            <button
              type="button"
              onClick={() => void handleExportCsv()}
              disabled={downloadingCsv || loading}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#090F24] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#1A1038] disabled:opacity-50"
            >
              <Download className="h-3.5 w-3.5 text-[#E2B74B]" />
              {downloadingCsv ? "Exporting..." : "Export CSV"}
            </button>
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label className="block text-[11px] font-semibold text-slate-600">
              Event / Listing
            </label>
            <select
              value={listingId}
              onChange={(e) => setListingId(e.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800 focus:border-[#1D4ED8] focus:outline-none"
            >
              <option value="ALL">All Events</option>
              {listings.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.title}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-600">
              Organizer
            </label>
            <select
              value={organizerId}
              onChange={(e) => setOrganizerId(e.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800 focus:border-[#1D4ED8] focus:outline-none"
            >
              <option value="ALL">All Organizers</option>
              {organizers.map((org) => (
                <option key={org.id} value={org.id}>
                  {org.brandName}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-600">
              From Date (IST)
            </label>
            <input
              type="date"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-xs text-slate-800 focus:border-[#1D4ED8] focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-600">
              To Date (IST)
            </label>
            <input
              type="date"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-xs text-slate-800 focus:border-[#1D4ED8] focus:outline-none"
            />
          </div>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          {error}
        </div>
      )}

      {/* Totals Summary Cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>Gross GMV</span>
            <IndianRupee className="h-4 w-4 text-[#1D4ED8]" />
          </div>
          <p className="mt-2 font-display text-xl font-bold text-[#090F24]">
            {formatInrFromPaise(totals?.gmvPaise ?? 0)}
          </p>
          <p className="mt-1 text-[11px] text-slate-500">
            {totals?.confirmedBookingsCount ?? 0} bookings · {totals?.ticketsSoldCount ?? 0} tickets
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>FunWindo Commission</span>
            <BarChart3 className="h-4 w-4 text-[#F97316]" />
          </div>
          <p className="mt-2 font-display text-xl font-bold text-[#090F24]">
            {formatInrFromPaise(totals?.commissionPaise ?? 0)}
          </p>
          <p className="mt-1 text-[11px] text-slate-500">
            Platform margin earned
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <p className="text-xs font-semibold text-slate-500">Gateway Fees Est.</p>
          <p className="mt-2 font-display text-xl font-bold text-slate-800">
            {formatInrFromPaise(totals?.gatewayFeeEstPaise ?? 0)}
          </p>
          <p className="mt-1 text-[11px] text-slate-500">
            Fee+Tax: {formatInrFromPaise((totals?.feePaise ?? 0) + (totals?.taxPaise ?? 0))}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <p className="text-xs font-semibold text-slate-500">Refunds Excluded</p>
          <p className="mt-2 font-display text-xl font-bold text-purple-700">
            {formatInrFromPaise(totals?.refundedPaise ?? 0)}
          </p>
          <p className="mt-1 text-[11px] text-slate-500">
            {totals?.refundedBookingsCount ?? 0} refunded orders
          </p>
        </div>

        <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-5 shadow-xs">
          <p className="text-xs font-semibold text-emerald-800">
            Net Organizer Payable
          </p>
          <p className="mt-2 font-display text-xl font-bold text-emerald-900">
            {formatInrFromPaise(totals?.organizerPayablePaise ?? 0)}
          </p>
          <p className="mt-1 text-[11px] text-emerald-700">
            After commission & gateway fees
          </p>
        </div>
      </div>

      {/* Event-wise & Organizer-wise Table */}
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
        <div className="border-b border-slate-200 px-5 py-3.5">
          <h2 className="font-display text-base font-bold text-[#090F24]">
            Event & Organizer Settlement Breakdown
          </h2>
          <p className="text-xs text-slate-500">
            Refunded bookings are excluded from GMV, commission, and net organizer payable totals.
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
            <thead className="bg-slate-50 text-[11px] font-semibold tracking-wider text-slate-500 uppercase">
              <tr>
                <th className="px-4 py-3">Event</th>
                <th className="px-4 py-3">Organizer</th>
                <th className="px-4 py-3 text-right">Confirmed</th>
                <th className="px-4 py-3 text-right">Tickets</th>
                <th className="px-4 py-3 text-right">GMV</th>
                <th className="px-4 py-3 text-right">Commission</th>
                <th className="px-4 py-3 text-right">Gateway Fee</th>
                <th className="px-4 py-3 text-right">Refunds</th>
                <th className="px-4 py-3 text-right">Net Payable</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading && !report ? (
                <tr>
                  <td colSpan={9} className="px-4 py-10 text-center text-sm text-slate-500">
                    Calculating commission ledger...
                  </td>
                </tr>
              ) : !report || report.rows.length === 0 ? (
                <tr>
                  <td colSpan={9} className="px-4 py-10 text-center text-sm text-slate-500">
                    No confirmed or refunded bookings matched the selected filters.
                  </td>
                </tr>
              ) : (
                report.rows.map((row) => (
                  <tr
                    key={`${row.listingId}-${row.organizerId}`}
                    className="hover:bg-slate-50/70"
                  >
                    <td className="px-4 py-3.5 align-top">
                      <p className="font-semibold text-[#090F24]">
                        {row.listingTitle}
                      </p>
                      <p className="font-mono text-[11px] text-slate-400">
                        /{row.listingSlug}
                      </p>
                    </td>
                    <td className="px-4 py-3.5 align-top">
                      <p className="font-medium text-slate-800">
                        {row.organizerBrandName}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        {row.organizerLegalName}
                      </p>
                    </td>
                    <td className="px-4 py-3.5 text-right align-top font-medium text-slate-800">
                      {row.confirmedBookingsCount}
                    </td>
                    <td className="px-4 py-3.5 text-right align-top text-slate-700">
                      {row.ticketsSoldCount}
                    </td>
                    <td className="px-4 py-3.5 text-right align-top font-semibold text-[#090F24]">
                      {formatInrFromPaise(row.gmvPaise)}
                    </td>
                    <td className="px-4 py-3.5 text-right align-top font-semibold text-[#F97316]">
                      {formatInrFromPaise(row.commissionPaise)}
                    </td>
                    <td className="px-4 py-3.5 text-right align-top text-slate-600">
                      {formatInrFromPaise(row.gatewayFeeEstPaise)}
                    </td>
                    <td className="px-4 py-3.5 text-right align-top text-purple-700">
                      {row.refundedPaise > 0
                        ? `${formatInrFromPaise(row.refundedPaise)} (${row.refundedBookingsCount})`
                        : "—"}
                    </td>
                    <td className="px-4 py-3.5 text-right align-top font-bold text-emerald-700">
                      {formatInrFromPaise(row.organizerPayablePaise)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
            {totals && report && report.rows.length > 0 && (
              <tfoot className="border-t-2 border-slate-200 bg-slate-50 font-bold text-[#090F24]">
                <tr>
                  <td colSpan={2} className="px-4 py-3">
                    TOTAL ({report.rows.length} row{report.rows.length === 1 ? "" : "s"})
                  </td>
                  <td className="px-4 py-3 text-right">
                    {totals.confirmedBookingsCount}
                  </td>
                  <td className="px-4 py-3 text-right">
                    {totals.ticketsSoldCount}
                  </td>
                  <td className="px-4 py-3 text-right">
                    {formatInrFromPaise(totals.gmvPaise)}
                  </td>
                  <td className="px-4 py-3 text-right text-[#F97316]">
                    {formatInrFromPaise(totals.commissionPaise)}
                  </td>
                  <td className="px-4 py-3 text-right text-slate-700">
                    {formatInrFromPaise(totals.gatewayFeeEstPaise)}
                  </td>
                  <td className="px-4 py-3 text-right text-purple-700">
                    {formatInrFromPaise(totals.refundedPaise)}
                  </td>
                  <td className="px-4 py-3 text-right text-emerald-800">
                    {formatInrFromPaise(totals.organizerPayablePaise)}
                  </td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </div>
    </div>
  );
}

export default function AdminReportsPage() {
  return (
    <AdminShell
      title="Commission & Settlement Reports"
      subtitle="Event-wise & organizer-wise GMV, FunWindo margin, refunds & net payable CSV reconciliation"
      requiredPermission="reports:commission"
    >
      <CommissionReportsBody />
    </AdminShell>
  );
}
