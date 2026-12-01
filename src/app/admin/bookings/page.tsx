"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Mail,
  MessageSquare,
  RefreshCw,
  RotateCcw,
  Search,
  Send,
  ShieldAlert,
  Ticket,
  X,
  XCircle,
} from "lucide-react";
import { AdminShell, useAdminSession } from "@/components/admin/AdminShell";
import {
  adminFetch,
  formatInrFromPaise,
  formatIstDateTime,
  hasClientPermission,
} from "@/lib/admin-client";

type BookingStatus =
  | "PENDING_PAYMENT"
  | "CONFIRMED"
  | "FAILED"
  | "EXPIRED"
  | "CANCELLED"
  | "REFUNDED";

type TicketStatus =
  | "ISSUED"
  | "CHECKED_IN"
  | "CANCELLED"
  | "REFUNDED"
  | "VOID";

interface AdminBookingItem {
  id: string;
  optionId: string;
  optionNameSnapshot: string;
  unitPricePaise: number;
  unitFeePaise: number;
  unitTaxPaise: number;
  quantity: number;
  lineTotalPaise: number;
}

interface AdminBookingPayment {
  id: string;
  gateway: string;
  gatewayOrderId: string;
  gatewayPaymentId: string | null;
  amountPaise: number;
  currency: string;
  status: string;
  failureReason: string | null;
  verifiedAt: string | null;
  createdAt: string;
}

interface AdminBookingTicket {
  id: string;
  ticketCode: string;
  optionId: string;
  entitlementCount: number;
  status: TicketStatus;
  checkedInAt: string | null;
  revokedAt: string | null;
  revokeReason: string | null;
  createdAt: string;
}

interface AdminBookingRefund {
  id: string;
  gatewayRefundId: string | null;
  amountPaise: number;
  reason: string;
  status: string;
  processedAt: string | null;
  createdAt: string;
}

interface AdminBookingNotification {
  id: string;
  channel: string;
  templateKey: string;
  status: string;
  errorMessage: string | null;
  createdAt: string;
}

interface AdminBookingRow {
  id: string;
  bookingReference: string;
  bookingType: string;
  status: BookingStatus;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  customerOptInWhatsApp: boolean;
  guestCount: number;
  subtotalPaise: number;
  feePaise: number;
  taxPaise: number;
  discountPaise: number;
  totalPaise: number;
  commissionRateBps: number;
  commissionPaise: number;
  gatewayFeeEstPaise: number;
  organizerPayablePaise: number;
  sourceCampaign: string | null;
  expiresAt: string;
  confirmedAt: string | null;
  createdAt: string;
  listing: {
    id: string;
    slug: string;
    title: string;
    venueName: string;
    startAt: string | null;
  };
  organizer: {
    id: string;
    brandName: string;
  };
  items: AdminBookingItem[];
  payments: AdminBookingPayment[];
  tickets: AdminBookingTicket[];
  refunds: AdminBookingRefund[];
  notifications: AdminBookingNotification[];
}

interface BookingsApiResponse {
  ok: true;
  total: number;
  limit: number;
  offset: number;
  bookings: AdminBookingRow[];
}

interface ListingOptionRef {
  id: string;
  title: string;
}

interface ListingsApiResponse {
  ok: true;
  listings: ListingOptionRef[];
}

const BOOKING_STATUS_BADGE: Record<BookingStatus, string> = {
  CONFIRMED: "border-emerald-200 bg-emerald-50 text-emerald-700",
  PENDING_PAYMENT: "border-amber-200 bg-amber-50 text-amber-800",
  FAILED: "border-rose-200 bg-rose-50 text-rose-700",
  EXPIRED: "border-slate-200 bg-slate-100 text-slate-600",
  CANCELLED: "border-slate-200 bg-slate-100 text-slate-600",
  REFUNDED: "border-purple-200 bg-purple-50 text-purple-700",
};

const TICKET_STATUS_BADGE: Record<TicketStatus, string> = {
  ISSUED: "border-emerald-200 bg-emerald-50 text-emerald-700",
  CHECKED_IN: "border-blue-200 bg-blue-50 text-blue-700",
  VOID: "border-rose-200 bg-rose-50 text-rose-700",
  REFUNDED: "border-purple-200 bg-purple-50 text-purple-700",
  CANCELLED: "border-slate-200 bg-slate-100 text-slate-600",
};

const PAGE_LIMIT = 25;

function BookingsConsoleBody() {
  const { user } = useAdminSession();
  const canResend = hasClientPermission(user.role, "bookings:resend");
  const canRevokeReissue = hasClientPermission(
    user.role,
    "tickets:revoke_reissue",
  );

  const [bookings, setBookings] = useState<AdminBookingRow[]>([]);
  const [total, setTotal] = useState(0);
  const [offset, setOffset] = useState(0);
  const [listings, setListings] = useState<ListingOptionRef[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  // Filters
  const [searchInput, setSearchInput] = useState("");
  const [appliedQuery, setAppliedQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("ALL");
  const [listingFilter, setListingFilter] = useState<string>("ALL");

  // Detail Drawer
  const [selectedBookingId, setSelectedBookingId] = useState<string | null>(
    null,
  );
  const selectedBooking =
    bookings.find((b) => b.id === selectedBookingId) ?? null;

  // Resend state
  const [rotateAccessToken, setRotateAccessToken] = useState(false);
  const [resending, setResending] = useState(false);

  // Ticket action prompt state
  const [ticketPrompt, setTicketPrompt] = useState<{
    ticket: AdminBookingTicket;
    action: "REVOKE" | "REISSUE";
  } | null>(null);
  const [ticketReason, setTicketReason] = useState("");
  const [ticketSubmitting, setTicketSubmitting] = useState(false);
  const [drawerError, setDrawerError] = useState<string | null>(null);

  const loadListings = useCallback(async () => {
    const res = await adminFetch<ListingsApiResponse>("/api/admin/listings");
    if (res.ok) {
      setListings(
        res.data.listings.map((l) => ({ id: l.id, title: l.title })),
      );
    }
  }, []);

  const loadBookings = useCallback(async () => {
    setLoading(true);
    setError(null);

    const params = new URLSearchParams();
    params.set("limit", String(PAGE_LIMIT));
    params.set("offset", String(offset));
    if (appliedQuery.trim()) {
      params.set("q", appliedQuery.trim());
    }
    if (statusFilter !== "ALL") {
      params.set("status", statusFilter);
    }
    if (listingFilter !== "ALL") {
      params.set("listingId", listingFilter);
    }

    const res = await adminFetch<BookingsApiResponse>(
      `/api/admin/bookings?${params.toString()}`,
    );
    if (!res.ok) {
      setError(res.error);
      setLoading(false);
      return;
    }

    setBookings(res.data.bookings);
    setTotal(res.data.total);
    setLoading(false);
  }, [appliedQuery, listingFilter, offset, statusFilter]);

  useEffect(() => {
    void loadListings();
  }, [loadListings]);

  useEffect(() => {
    void loadBookings();
  }, [loadBookings]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setOffset(0);
    setAppliedQuery(searchInput);
  };

  const handleResetFilters = () => {
    setSearchInput("");
    setAppliedQuery("");
    setStatusFilter("ALL");
    setListingFilter("ALL");
    setOffset(0);
  };

  const handleResendConfirmation = async () => {
    if (!selectedBooking || !canResend) {
      return;
    }
    setResending(true);
    setDrawerError(null);
    setFeedback(null);

    const res = await adminFetch<{
      ok: true;
      bookingReference: string;
    }>("/api/admin/bookings", {
      method: "POST",
      body: {
        bookingId: selectedBooking.id,
        rotateAccessToken,
      },
    });

    setResending(false);
    if (!res.ok) {
      setDrawerError(res.error);
      return;
    }

    setRotateAccessToken(false);
    setFeedback(
      `Resent confirmation notifications for ${res.data.bookingReference}${rotateAccessToken ? " (access token rotated)" : ""}.`,
    );
    await loadBookings();
  };

  const handleTicketActionSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ticketPrompt || !canRevokeReissue) {
      return;
    }

    const trimmedReason = ticketReason.trim();
    if (trimmedReason.length < 3) {
      setDrawerError("Audit reason must be at least 3 characters.");
      return;
    }

    setTicketSubmitting(true);
    setDrawerError(null);
    setFeedback(null);

    const res = await adminFetch<{
      ok: true;
      action: "REVOKE" | "REISSUE";
      revokedTicket: { ticketCode: string };
      newTicket?: { ticketCode: string };
    }>(`/api/admin/tickets/${ticketPrompt.ticket.id}`, {
      method: "PATCH",
      body: {
        action: ticketPrompt.action,
        reason: trimmedReason,
      },
    });

    setTicketSubmitting(false);
    if (!res.ok) {
      setDrawerError(res.error);
      return;
    }

    const msg =
      res.data.action === "REISSUE" && res.data.newTicket
        ? `Reissued pass ${res.data.revokedTicket.ticketCode} -> new active pass ${res.data.newTicket.ticketCode}.`
        : `Revoked pass ${res.data.revokedTicket.ticketCode} (VOID).`;

    setTicketPrompt(null);
    setTicketReason("");
    setFeedback(msg);
    await loadBookings();
  };

  const fromIdx = total === 0 ? 0 : offset + 1;
  const toIdx = Math.min(offset + bookings.length, total);

  return (
    <div className="space-y-6">
      {/* Filter Bar */}
      <form
        onSubmit={handleSearchSubmit}
        className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs"
      >
        <div className="grid gap-3 md:grid-cols-12">
          <div className="relative md:col-span-5">
            <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search ref (FW27-...), name, email, phone, or pay_..."
              className="w-full rounded-xl border border-slate-300 py-2.5 pr-3 pl-10 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#1D4ED8] focus:outline-none"
            />
          </div>

          <div className="md:col-span-2">
            <select
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setOffset(0);
              }}
              aria-label="Filter by booking status"
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-800 focus:border-[#1D4ED8] focus:outline-none"
            >
              <option value="ALL">All Statuses</option>
              <option value="CONFIRMED">Confirmed</option>
              <option value="PENDING_PAYMENT">Pending Payment</option>
              <option value="FAILED">Failed</option>
              <option value="EXPIRED">Expired</option>
              <option value="CANCELLED">Cancelled</option>
              <option value="REFUNDED">Refunded</option>
            </select>
          </div>

          <div className="md:col-span-3">
            <select
              value={listingFilter}
              onChange={(e) => {
                setListingFilter(e.target.value);
                setOffset(0);
              }}
              aria-label="Filter by event"
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-800 focus:border-[#1D4ED8] focus:outline-none"
            >
              <option value="ALL">All Events</option>
              {listings.map((listing) => (
                <option key={listing.id} value={listing.id}>
                  {listing.title}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-2 md:col-span-2">
            <button
              type="submit"
              className="flex-1 rounded-xl bg-[#090F24] px-3 py-2.5 text-sm font-semibold text-white transition hover:bg-[#1A1038]"
            >
              Search
            </button>
            <button
              type="button"
              onClick={handleResetFilters}
              className="rounded-xl border border-slate-300 px-3 py-2.5 text-xs font-semibold text-slate-600 hover:bg-slate-50"
            >
              Reset
            </button>
          </div>
        </div>
      </form>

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

      {/* Bookings Table */}
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
          <div className="text-xs font-medium text-slate-500">
            Showing <span className="font-semibold text-slate-800">{fromIdx}–{toIdx}</span> of{" "}
            <span className="font-semibold text-slate-800">{total}</span> bookings
          </div>
          <button
            type="button"
            onClick={() => void loadBookings()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
            <thead className="bg-slate-50 text-[11px] font-semibold tracking-wider text-slate-500 uppercase">
              <tr>
                <th className="px-4 py-3">Booking Ref</th>
                <th className="px-4 py-3">Event</th>
                <th className="px-4 py-3">Customer</th>
                <th className="px-4 py-3">Passes & Total</th>
                <th className="px-4 py-3">Payment Ref</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Inspect</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading && bookings.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-sm text-slate-500">
                    Loading bookings...
                  </td>
                </tr>
              ) : bookings.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-sm text-slate-500">
                    No bookings matched your filter criteria.
                  </td>
                </tr>
              ) : (
                bookings.map((booking) => {
                  const latestPayment = booking.payments[0];
                  const activeTickets = booking.tickets.filter(
                    (t) => t.status === "ISSUED" || t.status === "CHECKED_IN",
                  ).length;

                  return (
                    <tr
                      key={booking.id}
                      className={`transition hover:bg-slate-50/70 ${
                        selectedBookingId === booking.id ? "bg-blue-50/40" : ""
                      }`}
                    >
                      <td className="px-4 py-3.5 align-top">
                        <p className="font-mono text-xs font-bold text-[#090F24]">
                          {booking.bookingReference}
                        </p>
                        <p className="mt-0.5 text-[11px] text-slate-500">
                          {formatIstDateTime(booking.createdAt)}
                        </p>
                      </td>
                      <td className="px-4 py-3.5 align-top">
                        <p className="max-w-[220px] truncate font-semibold text-slate-900">
                          {booking.listing.title}
                        </p>
                        <p className="text-xs text-slate-500">
                          {booking.organizer.brandName}
                        </p>
                      </td>
                      <td className="px-4 py-3.5 align-top">
                        <p className="font-medium text-slate-900">
                          {booking.customerName}
                        </p>
                        <p className="text-xs text-slate-500">
                          {booking.customerEmail}
                        </p>
                        <p className="text-xs text-slate-500">
                          {booking.customerPhone}
                        </p>
                      </td>
                      <td className="px-4 py-3.5 align-top">
                        <p className="font-semibold text-[#090F24]">
                          {formatInrFromPaise(booking.totalPaise)}
                        </p>
                        <p className="text-xs text-slate-500">
                          {booking.guestCount} guest(s) · {activeTickets}/{booking.tickets.length} passes
                        </p>
                      </td>
                      <td className="px-4 py-3.5 align-top">
                        {latestPayment ? (
                          <div>
                            <p className="font-mono text-[11px] text-slate-700">
                              {latestPayment.gatewayPaymentId ||
                                latestPayment.gatewayOrderId}
                            </p>
                            <p className="text-[11px] text-slate-500">
                              {latestPayment.gateway} · {latestPayment.status}
                            </p>
                          </div>
                        ) : (
                          <span className="text-xs text-slate-400">No payment</span>
                        )}
                      </td>
                      <td className="px-4 py-3.5 align-top">
                        <span
                          className={`inline-flex rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${BOOKING_STATUS_BADGE[booking.status]}`}
                        >
                          {booking.status}
                        </span>
                      </td>
                      <td className="px-4 py-3.5 text-right align-top">
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedBookingId(booking.id);
                            setDrawerError(null);
                            setTicketPrompt(null);
                            setTicketReason("");
                          }}
                          className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-[#1D4ED8] hover:border-[#1D4ED8] hover:bg-blue-50"
                        >
                          Details
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        {total > PAGE_LIMIT && (
          <div className="flex items-center justify-between border-t border-slate-200 px-5 py-3">
            <button
              type="button"
              disabled={offset === 0 || loading}
              onClick={() => setOffset((prev) => Math.max(0, prev - PAGE_LIMIT))}
              className="inline-flex items-center gap-1 rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40"
            >
              <ChevronLeft className="h-4 w-4" />
              Previous
            </button>
            <span className="text-xs text-slate-500">
              Page {Math.floor(offset / PAGE_LIMIT) + 1} of{" "}
              {Math.max(1, Math.ceil(total / PAGE_LIMIT))}
            </span>
            <button
              type="button"
              disabled={offset + PAGE_LIMIT >= total || loading}
              onClick={() => setOffset((prev) => prev + PAGE_LIMIT)}
              className="inline-flex items-center gap-1 rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40"
            >
              Next
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        )}
      </div>

      {/* Booking Detail Drawer */}
      {selectedBooking && (
        <div className="fixed inset-0 z-50 flex justify-end">
          <div
            className="fixed inset-0 bg-slate-950/50 backdrop-blur-xs"
            onClick={() => setSelectedBookingId(null)}
            aria-hidden="true"
          />
          <aside className="relative z-10 flex h-full w-full max-w-2xl flex-col bg-white shadow-2xl">
            <div className="flex items-start justify-between gap-4 border-b border-slate-200 px-6 py-4">
              <div>
                <div className="flex items-center gap-2.5">
                  <span className="font-mono text-base font-bold text-[#090F24]">
                    {selectedBooking.bookingReference}
                  </span>
                  <span
                    className={`inline-flex rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${BOOKING_STATUS_BADGE[selectedBooking.status]}`}
                  >
                    {selectedBooking.status}
                  </span>
                </div>
                <p className="mt-1 text-xs text-slate-500">
                  {selectedBooking.listing.title} · {selectedBooking.organizer.brandName}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedBookingId(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                aria-label="Close booking details"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 space-y-6 overflow-y-auto px-6 py-5">
              {drawerError && (
                <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{drawerError}</span>
                </div>
              )}

              {/* Buyer & Financials */}
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 text-xs">
                  <p className="font-semibold tracking-wider text-slate-500 uppercase">
                    Customer Details
                  </p>
                  <p className="mt-2 text-sm font-bold text-[#090F24]">
                    {selectedBooking.customerName}
                  </p>
                  <p className="mt-1 text-slate-600">{selectedBooking.customerEmail}</p>
                  <p className="text-slate-600">{selectedBooking.customerPhone}</p>
                  <p className="mt-2 text-slate-500">
                    WhatsApp Opt-in:{" "}
                    <strong className="text-slate-700">
                      {selectedBooking.customerOptInWhatsApp ? "Yes" : "No"}
                    </strong>
                  </p>
                  {selectedBooking.sourceCampaign && (
                    <p className="mt-1 text-slate-500">
                      Campaign: <span className="font-mono">{selectedBooking.sourceCampaign}</span>
                    </p>
                  )}
                </div>

                <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 text-xs">
                  <p className="font-semibold tracking-wider text-slate-500 uppercase">
                    Order Financials
                  </p>
                  <div className="mt-2 space-y-1 text-slate-600">
                    <div className="flex justify-between">
                      <span>Subtotal</span>
                      <span>{formatInrFromPaise(selectedBooking.subtotalPaise)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span>Convenience Fee</span>
                      <span>{formatInrFromPaise(selectedBooking.feePaise)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span>Tax / GST</span>
                      <span>{formatInrFromPaise(selectedBooking.taxPaise)}</span>
                    </div>
                    <div className="flex justify-between border-t border-slate-200 pt-1.5 text-sm font-bold text-[#090F24]">
                      <span>Paid Total</span>
                      <span>{formatInrFromPaise(selectedBooking.totalPaise)}</span>
                    </div>
                    <div className="flex justify-between pt-1 text-[11px] text-slate-500">
                      <span>FunWindo Commission</span>
                      <span>{formatInrFromPaise(selectedBooking.commissionPaise)}</span>
                    </div>
                    <div className="flex justify-between text-[11px] text-slate-500">
                      <span>Organizer Payable</span>
                      <span>{formatInrFromPaise(selectedBooking.organizerPayablePaise)}</span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Line Items */}
              <div>
                <h3 className="text-xs font-semibold tracking-wider text-slate-500 uppercase">
                  Ticket Line Items
                </h3>
                <div className="mt-2 divide-y divide-slate-100 rounded-2xl border border-slate-200">
                  {selectedBooking.items.map((item) => (
                    <div
                      key={item.id}
                      className="flex items-center justify-between px-4 py-3 text-sm"
                    >
                      <div>
                        <p className="font-semibold text-[#090F24]">
                          {item.optionNameSnapshot}
                        </p>
                        <p className="text-xs text-slate-500">
                          Qty {item.quantity} × {formatInrFromPaise(item.unitPricePaise)} (+fee/tax)
                        </p>
                      </div>
                      <span className="font-semibold text-slate-900">
                        {formatInrFromPaise(item.lineTotalPaise)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Tickets & Revoke/Reissue */}
              <div>
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-semibold tracking-wider text-slate-500 uppercase">
                    Digital QR Passes ({selectedBooking.tickets.length})
                  </h3>
                  <Link
                    href={`/events/${selectedBooking.listing.slug}`}
                    target="_blank"
                    className="inline-flex items-center gap-1 text-xs font-semibold text-[#1D4ED8] hover:underline"
                  >
                    Event Page
                    <ExternalLink className="h-3 w-3" />
                  </Link>
                </div>

                {ticketPrompt && (
                  <form
                    onSubmit={handleTicketActionSubmit}
                    className="mt-3 rounded-2xl border border-amber-300 bg-amber-50 p-4"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-sm font-bold text-[#090F24]">
                          {ticketPrompt.action === "REVOKE"
                            ? `Revoke Pass ${ticketPrompt.ticket.ticketCode}`
                            : `Reissue Pass ${ticketPrompt.ticket.ticketCode}`}
                        </p>
                        <p className="mt-0.5 text-xs text-slate-600">
                          {ticketPrompt.action === "REVOKE"
                            ? "This marks the pass VOID permanently and logs an immutable audit entry."
                            : "This voids the current pass and generates a fresh signed QR pass."}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setTicketPrompt(null);
                          setTicketReason("");
                        }}
                        className="text-slate-400 hover:text-slate-700"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </div>
                    <div className="mt-3">
                      <label className="block text-xs font-semibold text-slate-700">
                        Mandatory Audit Reason *
                      </label>
                      <input
                        type="text"
                        required
                        minLength={3}
                        value={ticketReason}
                        onChange={(e) => setTicketReason(e.target.value)}
                        placeholder="e.g. Guest lost original pass / suspected screenshot share"
                        className="mt-1 w-full rounded-xl border border-amber-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#1D4ED8] focus:outline-none"
                      />
                    </div>
                    <div className="mt-3 flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setTicketPrompt(null)}
                        className="rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        disabled={ticketSubmitting}
                        className={`rounded-xl px-3.5 py-1.5 text-xs font-semibold text-white disabled:opacity-50 ${
                          ticketPrompt.action === "REVOKE"
                            ? "bg-rose-600 hover:bg-rose-700"
                            : "bg-[#1D4ED8] hover:bg-blue-700"
                        }`}
                      >
                        {ticketSubmitting
                          ? "Applying..."
                          : ticketPrompt.action === "REVOKE"
                            ? "Confirm Revoke"
                            : "Confirm Reissue"}
                      </button>
                    </div>
                  </form>
                )}

                <div className="mt-2 space-y-2.5">
                  {selectedBooking.tickets.length === 0 ? (
                    <p className="rounded-xl border border-slate-200 px-4 py-3 text-xs text-slate-500">
                      No tickets issued for this booking.
                    </p>
                  ) : (
                    selectedBooking.tickets.map((ticket) => (
                      <div
                        key={ticket.id}
                        className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 px-4 py-3"
                      >
                        <div className="space-y-0.5">
                          <div className="flex items-center gap-2">
                            <Ticket className="h-4 w-4 text-[#1D4ED8]" />
                            <span className="font-mono text-xs font-bold text-[#090F24]">
                              {ticket.ticketCode}
                            </span>
                            <span
                              className={`inline-flex rounded-full border px-2 py-0.5 text-[10px] font-semibold ${TICKET_STATUS_BADGE[ticket.status]}`}
                            >
                              {ticket.status}
                            </span>
                          </div>
                          <p className="text-xs text-slate-500">
                            Admits {ticket.entitlementCount}
                            {ticket.checkedInAt
                              ? ` · Checked in ${formatIstDateTime(ticket.checkedInAt)}`
                              : ""}
                            {ticket.revokedAt
                              ? ` · Revoked ${formatIstDateTime(ticket.revokedAt)}`
                              : ""}
                          </p>
                          {ticket.revokeReason && (
                            <p className="text-[11px] text-rose-600">
                              Reason: {ticket.revokeReason}
                            </p>
                          )}
                        </div>

                        {canRevokeReissue &&
                          selectedBooking.status === "CONFIRMED" && (
                            <div className="flex items-center gap-2">
                              {ticket.status === "ISSUED" && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setTicketPrompt({
                                      ticket,
                                      action: "REISSUE",
                                    });
                                    setTicketReason("");
                                    setDrawerError(null);
                                  }}
                                  className="inline-flex items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1 text-xs font-semibold text-[#1D4ED8] hover:bg-blue-100"
                                >
                                  <RotateCcw className="h-3.5 w-3.5" />
                                  Reissue
                                </button>
                              )}
                              {(ticket.status === "ISSUED" ||
                                ticket.status === "CHECKED_IN") && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setTicketPrompt({
                                      ticket,
                                      action: "REVOKE",
                                    });
                                    setTicketReason("");
                                    setDrawerError(null);
                                  }}
                                  className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-xs font-semibold text-rose-700 hover:bg-rose-100"
                                >
                                  <XCircle className="h-3.5 w-3.5" />
                                  Revoke
                                </button>
                              )}
                            </div>
                          )}
                      </div>
                    ))
                  )}
                </div>
              </div>

              {/* Payments & Refunds */}
              <div>
                <h3 className="text-xs font-semibold tracking-wider text-slate-500 uppercase">
                  Payments & Refunds
                </h3>
                <div className="mt-2 space-y-2">
                  {selectedBooking.payments.map((payment) => (
                    <div
                      key={payment.id}
                      className="rounded-2xl border border-slate-200 px-4 py-3 text-xs"
                    >
                      <div className="flex items-center justify-between font-semibold text-slate-900">
                        <span>
                          {payment.gateway} · {payment.status}
                        </span>
                        <span>{formatInrFromPaise(payment.amountPaise)}</span>
                      </div>
                      <p className="mt-1 font-mono text-[11px] text-slate-500">
                        Order: {payment.gatewayOrderId}
                        {payment.gatewayPaymentId
                          ? ` | Pay: ${payment.gatewayPaymentId}`
                          : ""}
                      </p>
                      {payment.failureReason && (
                        <p className="mt-1 text-rose-600">{payment.failureReason}</p>
                      )}
                    </div>
                  ))}
                  {selectedBooking.refunds.map((refund) => (
                    <div
                      key={refund.id}
                      className="rounded-2xl border border-purple-200 bg-purple-50/50 px-4 py-3 text-xs"
                    >
                      <div className="flex items-center justify-between font-semibold text-purple-900">
                        <span>Refund ({refund.status})</span>
                        <span>{formatInrFromPaise(refund.amountPaise)}</span>
                      </div>
                      <p className="mt-1 text-purple-800">{refund.reason}</p>
                      {refund.gatewayRefundId && (
                        <p className="mt-0.5 font-mono text-[11px] text-purple-700">
                          Gateway Ref: {refund.gatewayRefundId}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              </div>

              {/* Notifications & Resend */}
              <div>
                <h3 className="text-xs font-semibold tracking-wider text-slate-500 uppercase">
                  Notification Delivery Logs
                </h3>
                <div className="mt-2 space-y-2">
                  {selectedBooking.notifications.length === 0 ? (
                    <p className="rounded-xl border border-slate-200 px-4 py-3 text-xs text-slate-500">
                      No notifications logged yet.
                    </p>
                  ) : (
                    selectedBooking.notifications.map((notif) => (
                      <div
                        key={notif.id}
                        className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 px-3.5 py-2.5 text-xs"
                      >
                        <div className="flex items-center gap-2.5">
                          {notif.channel === "EMAIL" ? (
                            <Mail className="h-4 w-4 text-slate-500" />
                          ) : (
                            <MessageSquare className="h-4 w-4 text-emerald-600" />
                          )}
                          <div>
                            <p className="font-semibold text-slate-800">
                              {notif.channel} · {notif.templateKey}
                            </p>
                            <p className="text-[11px] text-slate-500">
                              {formatIstDateTime(notif.createdAt)}
                              {notif.errorMessage ? ` — ${notif.errorMessage}` : ""}
                            </p>
                          </div>
                        </div>
                        <span className="rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] font-semibold text-slate-700">
                          {notif.status}
                        </span>
                      </div>
                    ))
                  )}
                </div>

                {canResend && selectedBooking.status === "CONFIRMED" && (
                  <div className="mt-4 rounded-2xl border border-slate-200 bg-slate-50 p-4">
                    <label className="flex items-center gap-2 text-xs font-medium text-slate-700">
                      <input
                        type="checkbox"
                        checked={rotateAccessToken}
                        onChange={(e) => setRotateAccessToken(e.target.checked)}
                        className="h-4 w-4 rounded border-slate-300 text-[#1D4ED8]"
                      />
                      Rotate confirmation access token (invalidates prior wallet URL)
                    </label>
                    <button
                      type="button"
                      onClick={handleResendConfirmation}
                      disabled={resending}
                      className="mt-3 inline-flex items-center gap-2 rounded-xl bg-[#1D4ED8] px-4 py-2 text-xs font-semibold text-white transition hover:bg-blue-700 disabled:opacity-50"
                    >
                      <Send className="h-3.5 w-3.5" />
                      {resending ? "Sending..." : "Resend Confirmation"}
                    </button>
                  </div>
                )}

                {!canRevokeReissue && !canResend && (
                  <p className="mt-3 flex items-center gap-1.5 text-xs text-slate-500">
                    <ShieldAlert className="h-3.5 w-3.5" />
                    Read-only view for your current role.
                  </p>
                )}
              </div>
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}

export default function AdminBookingsPage() {
  return (
    <AdminShell
      title="Bookings & Tickets"
      subtitle="Search orders, inspect payment/notification logs, resend confirmations & revoke/reissue passes"
      requiredPermission="bookings:view"
    >
      <BookingsConsoleBody />
    </AdminShell>
  );
}
