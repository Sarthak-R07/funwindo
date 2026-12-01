"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  Activity,
  ArrowUpRight,
  IndianRupee,
  RefreshCw,
  ShoppingBag,
  TicketCheck,
  TrendingUp,
} from "lucide-react";
import { AdminShell } from "@/components/admin/AdminShell";
import {
  adminFetch,
  formatInrFromPaise,
  formatIstDateTime,
} from "@/lib/admin-client";

interface DashboardResponse {
  ok: true;
  summary: {
    totalBookings: number;
    confirmedBookings: number;
    totalGmvPaise: number;
    totalCommissionPaise: number;
    totalOrganizerPayablePaise: number;
    bookingsByStatus: Record<string, { count: number; amountPaise: number }>;
  };
  eventWiseSales: Array<{
    listingId: string;
    slug: string;
    title: string;
    bookingsCount: number;
    ticketsSold: number;
    gmvPaise: number;
    commissionPaise: number;
  }>;
  upcomingEvents: Array<{
    id: string;
    slug: string;
    title: string;
    status: string;
    city: string;
    locality: string | null;
    startAt: string | null;
    totalInventory: number;
    soldCount: number;
  }>;
  funnelStats: Record<string, number>;
}

const STATUS_BADGE_MAP: Record<string, string> = {
  CONFIRMED: "bg-emerald-50 text-emerald-700 border-emerald-200",
  PENDING_PAYMENT: "bg-amber-50 text-amber-800 border-amber-200",
  FAILED: "bg-rose-50 text-rose-700 border-rose-200",
  EXPIRED: "bg-slate-100 text-slate-700 border-slate-200",
  CANCELLED: "bg-slate-100 text-slate-700 border-slate-200",
  REFUNDED: "bg-purple-50 text-purple-700 border-purple-200",
};

const LISTING_STATUS_MAP: Record<string, string> = {
  PUBLISHED: "bg-emerald-50 text-emerald-700 border-emerald-200",
  DRAFT: "bg-amber-50 text-amber-800 border-amber-200",
  UNLISTED: "bg-slate-100 text-slate-700 border-slate-200",
  CLOSED: "bg-rose-50 text-rose-700 border-rose-200",
};

const FUNNEL_PIPELINE: ReadonlyArray<{ key: string; label: string }> = [
  { key: "event_view", label: "Event Views" },
  { key: "ticket_select", label: "Tier Selections" },
  { key: "checkout_start", label: "Checkout Starts" },
  { key: "booking_confirmed", label: "Confirmed Bookings" },
  { key: "ticket_download", label: "PDF Downloads" },
];

const SECONDARY_TELEMETRY: ReadonlyArray<{ key: string; label: string }> = [
  { key: "page_view", label: "Page Views" },
  { key: "event_list_view", label: "Catalog Views" },
  { key: "customer_details_submit", label: "Buyer Details" },
  { key: "payment_initiated", label: "Payment Init" },
  { key: "payment_success", label: "Payment Success" },
  { key: "payment_failed", label: "Payment Failed" },
  { key: "whatsapp_click", label: "WhatsApp Clicks" },
  { key: "share_click", label: "Share Clicks" },
];

export default function AdminDashboardPage() {
  const [data, setData] = useState<DashboardResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setError(null);
    const res = await adminFetch<DashboardResponse>("/api/admin/dashboard");
    if (!res.ok) {
      setError(res.error);
      setLoading(false);
      return;
    }
    setData(res.data);
    setLoading(false);
  }, []);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard]);

  const statusEntries = Object.entries(data?.summary.bookingsByStatus ?? {});

  return (
    <AdminShell
      title="Operations Dashboard"
      subtitle="Live GMV, bookings, inventory capacity & conversion funnel"
      requiredPermission="dashboard:view"
      actions={
        <button
          type="button"
          onClick={() => void loadDashboard()}
          disabled={loading}
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
          Refresh
        </button>
      }
    >
      {error && (
        <div className="mb-6 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-700">
          {error}
        </div>
      )}

      {loading && !data ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
          {Array.from({ length: 5 }).map((_, idx) => (
            <div
              key={idx}
              className="h-28 animate-pulse rounded-2xl border border-slate-200 bg-white p-5"
            />
          ))}
        </div>
      ) : (
        data && (
          <div className="space-y-6">
            {/* KPI Cards */}
            <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
                <div className="flex items-center justify-between text-xs font-semibold text-slate-500 uppercase">
                  <span>Total Bookings</span>
                  <ShoppingBag className="h-4 w-4 text-[#1D4ED8]" />
                </div>
                <p className="mt-2 font-display text-2xl font-bold text-[#090F24] fw-tabular">
                  {data.summary.totalBookings}
                </p>
                <p className="mt-1 text-xs text-slate-500">All statuses combined</p>
              </div>

              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
                <div className="flex items-center justify-between text-xs font-semibold text-slate-500 uppercase">
                  <span>Confirmed Orders</span>
                  <TicketCheck className="h-4 w-4 text-emerald-600" />
                </div>
                <p className="mt-2 font-display text-2xl font-bold text-emerald-700 fw-tabular">
                  {data.summary.confirmedBookings}
                </p>
                <p className="mt-1 text-xs text-slate-500">Verified & QR issued</p>
              </div>

              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
                <div className="flex items-center justify-between text-xs font-semibold text-slate-500 uppercase">
                  <span>Gross GMV</span>
                  <IndianRupee className="h-4 w-4 text-[#F97316]" />
                </div>
                <p className="mt-2 font-display text-2xl font-bold text-[#090F24] fw-tabular">
                  {formatInrFromPaise(data.summary.totalGmvPaise)}
                </p>
                <p className="mt-1 text-xs text-slate-500">Confirmed collections</p>
              </div>

              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
                <div className="flex items-center justify-between text-xs font-semibold text-slate-500 uppercase">
                  <span>FunWindo Commission</span>
                  <TrendingUp className="h-4 w-4 text-[#1D4ED8]" />
                </div>
                <p className="mt-2 font-display text-2xl font-bold text-[#1D4ED8] fw-tabular">
                  {formatInrFromPaise(data.summary.totalCommissionPaise)}
                </p>
                <p className="mt-1 text-xs text-slate-500">Platform revenue</p>
              </div>

              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
                <div className="flex items-center justify-between text-xs font-semibold text-slate-500 uppercase">
                  <span>Organizer Payable</span>
                  <IndianRupee className="h-4 w-4 text-slate-600" />
                </div>
                <p className="mt-2 font-display text-2xl font-bold text-[#090F24] fw-tabular">
                  {formatInrFromPaise(data.summary.totalOrganizerPayablePaise)}
                </p>
                <p className="mt-1 text-xs text-slate-500">Net settlement due</p>
              </div>
            </section>

            {/* Booking Status Breakdown */}
            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-display text-base font-bold text-[#090F24]">
                  Bookings by Status
                </h2>
                <Link
                  href="/admin/bookings"
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#1D4ED8] hover:underline"
                >
                  Open Bookings Console <ArrowUpRight className="h-3.5 w-3.5" />
                </Link>
              </div>
              {statusEntries.length === 0 ? (
                <p className="mt-3 text-sm text-slate-500">
                  No bookings recorded yet.
                </p>
              ) : (
                <div className="mt-4 flex flex-wrap gap-2.5">
                  {statusEntries.map(([status, stats]) => (
                    <div
                      key={status}
                      className={`inline-flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-semibold ${
                        STATUS_BADGE_MAP[status] ??
                        "bg-slate-100 text-slate-700 border-slate-200"
                      }`}
                    >
                      <span>{status.replace(/_/g, " ")}</span>
                      <span className="rounded-md bg-white/80 px-1.5 py-0.5 fw-tabular text-[#090F24]">
                        {stats.count}
                      </span>
                      <span className="fw-tabular opacity-85">
                        ({formatInrFromPaise(stats.amountPaise)})
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* Event-wise Sales + Upcoming Inventory */}
            <div className="grid gap-6 lg:grid-cols-12">
              <section className="lg:col-span-7 rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="font-display text-base font-bold text-[#090F24]">
                    Event-Wise Confirmed Sales
                  </h2>
                  <Link
                    href="/admin/reports"
                    className="inline-flex items-center gap-1 text-xs font-semibold text-[#1D4ED8] hover:underline"
                  >
                    Commission Reports <ArrowUpRight className="h-3.5 w-3.5" />
                  </Link>
                </div>

                {data.eventWiseSales.length === 0 ? (
                  <p className="mt-4 text-sm text-slate-500">
                    Confirmed sales will appear here once buyers complete checkout.
                  </p>
                ) : (
                  <div className="mt-4 overflow-x-auto">
                    <table className="w-full min-w-[480px] text-left text-sm">
                      <thead>
                        <tr className="border-b border-slate-200 text-xs font-semibold text-slate-500 uppercase">
                          <th className="pb-2.5 pr-3">Event</th>
                          <th className="pb-2.5 px-2 text-right">Orders</th>
                          <th className="pb-2.5 px-2 text-right">Tickets</th>
                          <th className="pb-2.5 px-2 text-right">GMV</th>
                          <th className="pb-2.5 pl-2 text-right">Commission</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {data.eventWiseSales.map((row) => (
                          <tr key={row.listingId} className="hover:bg-slate-50/70">
                            <td className="py-3 pr-3">
                              <Link
                                href={`/admin/listings/${row.listingId}`}
                                className="font-semibold text-[#090F24] hover:text-[#1D4ED8]"
                              >
                                {row.title}
                              </Link>
                              <div className="text-xs text-slate-400">
                                /{row.slug}
                              </div>
                            </td>
                            <td className="py-3 px-2 text-right fw-tabular text-slate-700">
                              {row.bookingsCount}
                            </td>
                            <td className="py-3 px-2 text-right fw-tabular text-slate-700">
                              {row.ticketsSold}
                            </td>
                            <td className="py-3 px-2 text-right font-semibold fw-tabular text-[#090F24]">
                              {formatInrFromPaise(row.gmvPaise)}
                            </td>
                            <td className="py-3 pl-2 text-right font-semibold fw-tabular text-[#1D4ED8]">
                              {formatInrFromPaise(row.commissionPaise)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>

              <section className="lg:col-span-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="font-display text-base font-bold text-[#090F24]">
                    Upcoming Event Inventory
                  </h2>
                  <Link
                    href="/admin/listings"
                    className="inline-flex items-center gap-1 text-xs font-semibold text-[#1D4ED8] hover:underline"
                  >
                    All Listings <ArrowUpRight className="h-3.5 w-3.5" />
                  </Link>
                </div>

                {data.upcomingEvents.length === 0 ? (
                  <p className="mt-4 text-sm text-slate-500">
                    No upcoming published or draft events found.
                  </p>
                ) : (
                  <div className="mt-4 space-y-4">
                    {data.upcomingEvents.map((ev) => {
                      const pct =
                        ev.totalInventory > 0
                          ? Math.min(
                              100,
                              Math.round((ev.soldCount / ev.totalInventory) * 100),
                            )
                          : 0;
                      return (
                        <div
                          key={ev.id}
                          className="rounded-xl border border-slate-100 bg-slate-50/70 p-3.5"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <Link
                                href={`/admin/listings/${ev.id}`}
                                className="block truncate text-sm font-semibold text-[#090F24] hover:text-[#1D4ED8]"
                              >
                                {ev.title}
                              </Link>
                              <p className="mt-0.5 text-xs text-slate-500">
                                {ev.locality ? `${ev.locality}, ` : ""}
                                {ev.city} • {formatIstDateTime(ev.startAt)}
                              </p>
                            </div>
                            <span
                              className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                                LISTING_STATUS_MAP[ev.status] ??
                                "bg-slate-100 text-slate-700 border-slate-200"
                              }`}
                            >
                              {ev.status}
                            </span>
                          </div>
                          <div className="mt-2.5">
                            <div className="flex items-center justify-between text-xs text-slate-600 fw-tabular">
                              <span>
                                {ev.soldCount} / {ev.totalInventory} sold
                              </span>
                              <span className="font-semibold text-[#090F24]">
                                {pct}%
                              </span>
                            </div>
                            <div className="mt-1 h-2 w-full overflow-hidden rounded-full bg-slate-200">
                              <div
                                className="h-full rounded-full bg-[#F97316] transition-all"
                                style={{ width: `${pct}%` }}
                              />
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            </div>

            {/* Funnel Telemetry */}
            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
              <div className="flex items-center gap-2">
                <Activity className="h-4 w-4 text-[#F97316]" />
                <h2 className="font-display text-base font-bold text-[#090F24]">
                  Conversion Funnel & Telemetry
                </h2>
              </div>

              <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
                {FUNNEL_PIPELINE.map((stage, index) => {
                  const count = data.funnelStats[stage.key] ?? 0;
                  const prevKey =
                    index > 0 ? FUNNEL_PIPELINE[index - 1].key : null;
                  const prevCount = prevKey
                    ? (data.funnelStats[prevKey] ?? 0)
                    : 0;
                  const convPct =
                    prevKey && prevCount > 0
                      ? Math.round((count / prevCount) * 100)
                      : null;

                  return (
                    <div
                      key={stage.key}
                      className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5"
                    >
                      <p className="text-xs font-semibold text-slate-500 uppercase">
                        {stage.label}
                      </p>
                      <p className="mt-1.5 font-display text-2xl font-bold text-[#090F24] fw-tabular">
                        {count}
                      </p>
                      <p className="mt-1 text-[11px] text-slate-500">
                        {convPct !== null
                          ? `${convPct}% of previous step`
                          : "Top of funnel"}
                      </p>
                    </div>
                  );
                })}
              </div>

              <div className="mt-4 flex flex-wrap gap-2 border-t border-slate-100 pt-4">
                {SECONDARY_TELEMETRY.map((item) => (
                  <span
                    key={item.key}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs text-slate-600"
                  >
                    <span>{item.label}:</span>
                    <strong className="fw-tabular text-[#090F24]">
                      {data.funnelStats[item.key] ?? 0}
                    </strong>
                  </span>
                ))}
              </div>
            </section>
          </div>
        )
      )}
    </AdminShell>
  );
}
