"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  CreditCard,
  Lock,
  RefreshCw,
  RotateCcw,
  Search,
  X,
} from "lucide-react";
import { AdminShell, useAdminSession } from "@/components/admin/AdminShell";
import {
  adminFetch,
  formatInrFromPaise,
  formatIstDateTime,
  hasClientPermission,
  rupeesInputToPaise,
} from "@/lib/admin-client";

interface RefundRecord {
  id: string;
  bookingId: string;
  paymentId: string;
  gatewayRefundId: string | null;
  amountPaise: number;
  reason: string;
  status: string;
  processedAt: string | null;
  createdAt: string;
  booking: {
    id: string;
    bookingReference: string;
    customerName: string;
    customerEmail: string;
    status: string;
    totalPaise: number;
    listing: { id: string; title: string };
  };
  payment: {
    id: string;
    gateway: string;
    gatewayOrderId: string;
    gatewayPaymentId: string | null;
    status: string;
  };
  initiatedBy: {
    id: string;
    name: string;
    email: string;
    role: string;
  } | null;
}

interface RefundsApiResponse {
  ok: true;
  refunds: RefundRecord[];
}

interface BookingPaymentSummary {
  id: string;
  bookingReference: string;
  status: string;
  customerName: string;
  customerEmail: string;
  totalPaise: number;
  confirmedAt: string | null;
  createdAt: string;
  listing: { id: string; title: string };
  payments: Array<{
    id: string;
    gateway: string;
    gatewayOrderId: string;
    gatewayPaymentId: string | null;
    amountPaise: number;
    status: string;
    verifiedAt: string | null;
    createdAt: string;
  }>;
}

interface BookingsListResponse {
  ok: true;
  bookings: BookingPaymentSummary[];
}

const REFUND_STATUS_BADGE: Record<string, string> = {
  PROCESSED: "border-emerald-200 bg-emerald-50 text-emerald-700",
  PENDING: "border-amber-200 bg-amber-50 text-amber-800",
  FAILED: "border-rose-200 bg-rose-50 text-rose-700",
};

const PAYMENT_STATUS_BADGE: Record<string, string> = {
  CAPTURED: "border-emerald-200 bg-emerald-50 text-emerald-700",
  REFUNDED: "border-purple-200 bg-purple-50 text-purple-700",
  AUTHORIZED: "border-blue-200 bg-blue-50 text-blue-700",
  CREATED: "border-amber-200 bg-amber-50 text-amber-800",
  FAILED: "border-rose-200 bg-rose-50 text-rose-700",
};

function PaymentsAndRefundsBody() {
  const { user } = useAdminSession();
  const canExecuteRefund = hasClientPermission(user.role, "refunds:execute");
  const canViewBookings = hasClientPermission(user.role, "bookings:view");

  const [refunds, setRefunds] = useState<RefundRecord[]>([]);
  const [bookings, setBookings] = useState<BookingPaymentSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const [searchInput, setSearchInput] = useState("");
  const [activeTab, setActiveTab] = useState<"refunds" | "payments">("refunds");

  // Refund modal
  const [modalOpen, setModalOpen] = useState(false);
  const [targetRef, setTargetRef] = useState("");
  const [maxAmountPaise, setMaxAmountPaise] = useState<number | null>(null);
  const [amountRupees, setAmountRupees] = useState("");
  const [reason, setReason] = useState("");
  const [restockInventory, setRestockInventory] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);

    const refQuery = searchInput.trim()
      ? `?bookingReference=${encodeURIComponent(searchInput.trim())}`
      : "";

    const [refundsRes, bookingsRes] = await Promise.all([
      adminFetch<RefundsApiResponse>(`/api/admin/refunds${refQuery}`),
      canViewBookings
        ? adminFetch<BookingsListResponse>(
            `/api/admin/bookings?limit=100${searchInput.trim() ? `&q=${encodeURIComponent(searchInput.trim())}` : ""}`,
          )
        : Promise.resolve(null),
    ]);

    if (!refundsRes.ok) {
      setError(refundsRes.error);
      setLoading(false);
      return;
    }

    setRefunds(refundsRes.data.refunds);
    if (bookingsRes && bookingsRes.ok) {
      setBookings(bookingsRes.data.bookings);
    }
    setLoading(false);
  }, [canViewBookings, searchInput]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const metrics = useMemo(() => {
    const processedRefunds = refunds.filter((r) => r.status === "PROCESSED");
    const totalRefundedPaise = processedRefunds.reduce(
      (sum, r) => sum + r.amountPaise,
      0,
    );
    const capturedBookings = bookings.filter(
      (b) =>
        b.status === "CONFIRMED" &&
        b.payments.some((p) => p.status === "CAPTURED"),
    );
    const capturedPaise = capturedBookings.reduce(
      (sum, b) => sum + b.totalPaise,
      0,
    );

    return {
      processedCount: processedRefunds.length,
      totalRefundedPaise,
      capturedCount: capturedBookings.length,
      capturedPaise,
    };
  }, [bookings, refunds]);

  const openRefundModal = (preset?: {
    bookingReference: string;
    totalPaise: number;
  }) => {
    if (!canExecuteRefund) {
      return;
    }
    setTargetRef(preset?.bookingReference ?? "");
    setMaxAmountPaise(preset?.totalPaise ?? null);
    setAmountRupees("");
    setReason("");
    setRestockInventory(true);
    setModalError(null);
    setModalOpen(true);
  };

  const handleRefundSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canExecuteRefund) {
      return;
    }

    const cleanRef = targetRef.trim().toUpperCase();
    if (!cleanRef) {
      setModalError("Booking reference is required.");
      return;
    }
    const cleanReason = reason.trim();
    if (cleanReason.length < 3) {
      setModalError("Refund reason must be at least 3 characters.");
      return;
    }

    let amountPaise: number | undefined;
    if (amountRupees.trim() !== "") {
      const parsed = rupeesInputToPaise(amountRupees);
      if (parsed === null || parsed <= 0) {
        setModalError("Enter a valid positive partial refund amount in INR.");
        return;
      }
      amountPaise = parsed;
    }

    setSubmitting(true);
    setModalError(null);
    setFeedback(null);

    const res = await adminFetch<{
      ok: true;
      refund: {
        bookingReference: string;
        amountPaise: number;
        gatewayRefundId: string | null;
      };
      restockedInventory: boolean;
    }>("/api/admin/refunds", {
      method: "POST",
      body: {
        bookingReference: cleanRef,
        ...(amountPaise !== undefined ? { amountPaise } : {}),
        reason: cleanReason,
        restockInventory,
      },
    });

    setSubmitting(false);
    if (!res.ok) {
      setModalError(res.error);
      return;
    }

    setModalOpen(false);
    setFeedback(
      `Refund processed for ${res.data.refund.bookingReference} (${formatInrFromPaise(res.data.refund.amountPaise)}${res.data.refund.gatewayRefundId ? ` · Ref ${res.data.refund.gatewayRefundId}` : ""}).`,
    );
    await loadData();
  };

  return (
    <div className="space-y-6">
      {/* KPI Summary */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <p className="text-xs font-semibold text-slate-500">
            Captured Bookings (Loaded)
          </p>
          <p className="mt-2 font-display text-2xl font-bold text-[#090F24]">
            {metrics.capturedCount}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {formatInrFromPaise(metrics.capturedPaise)} settled
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <p className="text-xs font-semibold text-slate-500">
            Processed Refunds
          </p>
          <p className="mt-2 font-display text-2xl font-bold text-[#090F24]">
            {metrics.processedCount}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {refunds.length} total refund records
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <p className="text-xs font-semibold text-slate-500">
            Total Refunded Amount
          </p>
          <p className="mt-2 font-display text-2xl font-bold text-purple-700">
            {formatInrFromPaise(metrics.totalRefundedPaise)}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Excluded from organizer payout
          </p>
        </div>
        <div className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <p className="text-xs font-semibold text-slate-500">Refund Controls</p>
          {canExecuteRefund ? (
            <button
              type="button"
              onClick={() => openRefundModal()}
              className="mt-2 inline-flex items-center justify-center gap-2 rounded-xl bg-[#F97316] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-orange-600"
            >
              <RotateCcw className="h-4 w-4" />
              Initiate Refund
            </button>
          ) : (
            <div className="mt-2 flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-500">
              <Lock className="h-3.5 w-3.5 shrink-0" />
              Requires Finance or Super Admin
            </div>
          )}
        </div>
      </div>

      {/* Search & Tabs */}
      <div className="flex flex-col justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:flex-row sm:items-center">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setActiveTab("refunds")}
            className={`rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
              activeTab === "refunds"
                ? "bg-[#090F24] text-white"
                : "bg-slate-100 text-slate-700 hover:bg-slate-200"
            }`}
          >
            Refunds Ledger ({refunds.length})
          </button>
          {canViewBookings && (
            <button
              type="button"
              onClick={() => setActiveTab("payments")}
              className={`rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
                activeTab === "payments"
                  ? "bg-[#090F24] text-white"
                  : "bg-slate-100 text-slate-700 hover:bg-slate-200"
              }`}
            >
              Gateway Payment References ({bookings.length})
            </button>
          )}
        </div>

        <div className="flex items-center gap-2">
          <div className="relative flex-1 sm:w-64">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Filter booking ref (FW27-...)"
              className="w-full rounded-xl border border-slate-300 py-2 pr-3 pl-9 text-xs text-slate-900 focus:border-[#1D4ED8] focus:outline-none"
            />
          </div>
          <button
            type="button"
            onClick={() => void loadData()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </button>
        </div>
      </div>

      {feedback && (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{feedback}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="text-xs font-semibold underline"
          >
            Dismiss
          </button>
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          {error}
        </div>
      )}

      {activeTab === "refunds" ? (
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
              <thead className="bg-slate-50 text-[11px] font-semibold tracking-wider text-slate-500 uppercase">
                <tr>
                  <th className="px-4 py-3">Booking & Event</th>
                  <th className="px-4 py-3">Gateway Refund Ref</th>
                  <th className="px-4 py-3">Amount</th>
                  <th className="px-4 py-3">Reason</th>
                  <th className="px-4 py-3">Initiated By</th>
                  <th className="px-4 py-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loading && refunds.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-10 text-center text-sm text-slate-500">
                      Loading refunds...
                    </td>
                  </tr>
                ) : refunds.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-10 text-center text-sm text-slate-500">
                      No refunds recorded yet.
                    </td>
                  </tr>
                ) : (
                  refunds.map((refund) => (
                    <tr key={refund.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3.5 align-top">
                        <p className="font-mono text-xs font-bold text-[#090F24]">
                          {refund.booking.bookingReference}
                        </p>
                        <p className="mt-0.5 max-w-[220px] truncate text-xs font-medium text-slate-700">
                          {refund.booking.listing.title}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          {refund.booking.customerName}
                        </p>
                      </td>
                      <td className="px-4 py-3.5 align-top">
                        <p className="font-mono text-xs text-slate-800">
                          {refund.gatewayRefundId || "—"}
                        </p>
                        <p className="mt-0.5 font-mono text-[11px] text-slate-500">
                          {refund.payment.gateway} · {refund.payment.gatewayPaymentId || refund.payment.gatewayOrderId}
                        </p>
                      </td>
                      <td className="px-4 py-3.5 align-top">
                        <p className="font-semibold text-[#090F24]">
                          {formatInrFromPaise(refund.amountPaise)}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          of {formatInrFromPaise(refund.booking.totalPaise)}
                        </p>
                      </td>
                      <td className="px-4 py-3.5 align-top">
                        <p className="max-w-xs text-xs text-slate-700">
                          {refund.reason}
                        </p>
                        <p className="mt-0.5 text-[11px] text-slate-400">
                          {formatIstDateTime(refund.processedAt ?? refund.createdAt)}
                        </p>
                      </td>
                      <td className="px-4 py-3.5 align-top text-xs text-slate-600">
                        {refund.initiatedBy ? (
                          <div>
                            <p className="font-medium text-slate-800">
                              {refund.initiatedBy.name}
                            </p>
                            <p className="text-[11px] text-slate-500">
                              {refund.initiatedBy.role}
                            </p>
                          </div>
                        ) : (
                          "—"
                        )}
                      </td>
                      <td className="px-4 py-3.5 align-top">
                        <span
                          className={`inline-flex rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                            REFUND_STATUS_BADGE[refund.status] ??
                            "border-slate-200 bg-slate-100 text-slate-700"
                          }`}
                        >
                          {refund.status}
                        </span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
              <thead className="bg-slate-50 text-[11px] font-semibold tracking-wider text-slate-500 uppercase">
                <tr>
                  <th className="px-4 py-3">Booking</th>
                  <th className="px-4 py-3">Gateway References</th>
                  <th className="px-4 py-3">Amount</th>
                  <th className="px-4 py-3">Payment Status</th>
                  <th className="px-4 py-3 text-right">Refund Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {bookings.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-10 text-center text-sm text-slate-500">
                      No payment records matched your search.
                    </td>
                  </tr>
                ) : (
                  bookings.map((booking) => {
                    const payment = booking.payments[0];
                    const canRefundRow =
                      canExecuteRefund &&
                      booking.status === "CONFIRMED" &&
                      payment?.status === "CAPTURED";

                    return (
                      <tr key={booking.id} className="hover:bg-slate-50/70">
                        <td className="px-4 py-3.5 align-top">
                          <p className="font-mono text-xs font-bold text-[#090F24]">
                            {booking.bookingReference}
                          </p>
                          <p className="mt-0.5 max-w-[220px] truncate text-xs text-slate-600">
                            {booking.listing.title}
                          </p>
                          <p className="text-[11px] text-slate-500">
                            {booking.customerName} ({booking.status})
                          </p>
                        </td>
                        <td className="px-4 py-3.5 align-top">
                          {payment ? (
                            <div className="space-y-0.5">
                              <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-800">
                                <CreditCard className="h-3.5 w-3.5 text-[#1D4ED8]" />
                                {payment.gateway}
                              </p>
                              <p className="font-mono text-[11px] text-slate-600">
                                Order: {payment.gatewayOrderId}
                              </p>
                              <p className="font-mono text-[11px] text-slate-500">
                                Payment: {payment.gatewayPaymentId || "—"}
                              </p>
                            </div>
                          ) : (
                            <span className="text-xs text-slate-400">No attempt</span>
                          )}
                        </td>
                        <td className="px-4 py-3.5 align-top">
                          <p className="font-semibold text-[#090F24]">
                            {formatInrFromPaise(booking.totalPaise)}
                          </p>
                          <p className="text-[11px] text-slate-500">
                            {formatIstDateTime(payment?.verifiedAt ?? booking.createdAt)}
                          </p>
                        </td>
                        <td className="px-4 py-3.5 align-top">
                          {payment ? (
                            <span
                              className={`inline-flex rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                                PAYMENT_STATUS_BADGE[payment.status] ??
                                "border-slate-200 bg-slate-100 text-slate-700"
                              }`}
                            >
                              {payment.status}
                            </span>
                          ) : (
                            <span className="text-xs text-slate-400">—</span>
                          )}
                        </td>
                        <td className="px-4 py-3.5 text-right align-top">
                          {canRefundRow ? (
                            <button
                              type="button"
                              onClick={() =>
                                openRefundModal({
                                  bookingReference: booking.bookingReference,
                                  totalPaise: booking.totalPaise,
                                })
                              }
                              className="inline-flex items-center gap-1 rounded-xl border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-100"
                            >
                              <RotateCcw className="h-3.5 w-3.5" />
                              Refund
                            </button>
                          ) : (
                            <span className="text-xs text-slate-400">
                              {booking.status === "REFUNDED"
                                ? "Refunded"
                                : canExecuteRefund
                                  ? "Not eligible"
                                  : "Restricted"}
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Initiate Refund Modal (FINANCE / SUPER_ADMIN only) */}
      {modalOpen && canExecuteRefund && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="fixed inset-0 bg-slate-950/55 backdrop-blur-xs"
            onClick={() => setModalOpen(false)}
            aria-hidden="true"
          />
          <div className="relative z-10 w-full max-w-lg rounded-3xl border border-slate-200 bg-white p-6 shadow-2xl">
            <div className="flex items-start justify-between gap-4 border-b border-slate-100 pb-4">
              <div>
                <h2 className="font-display text-lg font-bold text-[#090F24]">
                  Initiate Gateway Refund
                </h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  Voids booking passes, updates payment status, and records an immutable AuditLog entry.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleRefundSubmit} className="mt-4 space-y-4">
              {modalError && (
                <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{modalError}</span>
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  Booking Reference *
                </label>
                <input
                  type="text"
                  required
                  value={targetRef}
                  onChange={(e) => setTargetRef(e.target.value)}
                  placeholder="FW27-XXXXXX"
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5 font-mono text-sm text-slate-900 uppercase focus:border-[#1D4ED8] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  Partial Refund Amount in INR (optional — leave blank for full refund
                  {maxAmountPaise !== null
                    ? ` of ${formatInrFromPaise(maxAmountPaise)}`
                    : ""}
                  )
                </label>
                <input
                  type="number"
                  min="1"
                  step="0.01"
                  value={amountRupees}
                  onChange={(e) => setAmountRupees(e.target.value)}
                  placeholder="Full captured amount"
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm text-slate-900 focus:border-[#1D4ED8] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  Mandatory Refund Reason *
                </label>
                <textarea
                  required
                  minLength={3}
                  rows={3}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="e.g. Customer requested cancellation within organizer policy window"
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-[#1D4ED8] focus:outline-none"
                />
              </div>

              <label className="flex items-center gap-2.5 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs font-medium text-slate-700">
                <input
                  type="checkbox"
                  checked={restockInventory}
                  onChange={(e) => setRestockInventory(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-[#1D4ED8]"
                />
                Restock ticket tier inventory after refund
              </label>

              <div className="flex justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="rounded-xl bg-rose-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-rose-700 disabled:opacity-50"
                >
                  {submitting ? "Processing Refund..." : "Confirm & Refund"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

export default function AdminPaymentsPage() {
  return (
    <AdminShell
      title="Payments & Refunds"
      subtitle="Gateway payment references, webhook verification & role-restricted refund execution"
      requiredPermission={["payments:view", "refunds:execute"]}
    >
      <PaymentsAndRefundsBody />
    </AdminShell>
  );
}
