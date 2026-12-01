"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  ExternalLink,
  Loader2,
  Mail,
  MapPin,
  MessageCircle,
  QrCode,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Ticket,
} from "lucide-react";
import { WhatsAppSupportButton } from "@/components/common/WhatsAppSupportButton";
import { trackFunnelEvent } from "@/lib/analytics-client";
import {
  formatInrFromPaise,
  formatIstDateTime,
  formatIstEventDate,
  formatIstTimeRange,
  resolveVenueMapUrl,
} from "@/lib/catalog-types";

export interface ConfirmationClientProps {
  reference: string;
  initialToken: string;
}

type BookingStatusType =
  | "PENDING_PAYMENT"
  | "CONFIRMED"
  | "FAILED"
  | "EXPIRED"
  | "CANCELLED"
  | "REFUNDED";

type TicketStatusType =
  | "ISSUED"
  | "CHECKED_IN"
  | "CANCELLED"
  | "REFUNDED"
  | "VOID";

interface BookingLookupDto {
  id: string;
  bookingReference: string;
  bookingType: string;
  status: BookingStatusType;
  customerName: string;
  customerEmailMasked: string;
  customerPhoneMasked: string;
  customerOptInWhatsApp: boolean;
  guestCount: number;
  subtotalPaise: number;
  feePaise: number;
  taxPaise: number;
  discountPaise: number;
  totalPaise: number;
  expiresAt: string;
  confirmedAt: string | null;
  createdAt: string;
  listing: {
    id: string;
    slug: string;
    title: string;
    subtitle: string | null;
    venueName: string;
    locality: string | null;
    city: string;
    fullAddress: string;
    mapUrl: string | null;
    posterUrl: string | null;
    startAt: string | null;
    endAt: string | null;
    rules: unknown;
    policies: unknown;
  };
  organizer: {
    id: string;
    brandName: string;
    contactName: string;
    contactEmail: string;
    contactPhone: string;
  };
  items: Array<{
    id: string;
    optionId: string;
    optionNameSnapshot: string;
    unitPricePaise: number;
    unitFeePaise: number;
    unitTaxPaise: number;
    quantity: number;
    lineTotalPaise: number;
  }>;
  payment: {
    gateway: string;
    gatewayOrderId: string;
    gatewayPaymentId: string | null;
    amountPaise: number;
    currency: string;
    status: string;
    verifiedAt: string | null;
  } | null;
  tickets: Array<{
    id: string;
    ticketCode: string;
    optionName: string;
    validityNote: string | null;
    entitlementCount: number;
    status: TicketStatusType;
    checkedInAt: string | null;
    qrDataUrl: string | null;
  }>;
  notifications: Array<{
    id: string;
    channel: "EMAIL" | "WHATSAPP" | "SMS";
    templateKey: string;
    status: "PENDING" | "SENT" | "FAILED" | "MANUAL_FALLBACK";
    errorMessage: string | null;
    createdAt: string;
  }>;
  pdfDownloadUrl: string | null;
  supportWhatsappUrl: string;
}

function getTicketStatusStyles(status: TicketStatusType): {
  label: string;
  badgeClass: string;
} {
  switch (status) {
    case "ISSUED":
      return {
        label: "Valid · Ready for Entry",
        badgeClass: "bg-emerald-100 text-emerald-800 border border-emerald-200",
      };
    case "CHECKED_IN":
      return {
        label: "Checked In",
        badgeClass: "bg-blue-100 text-blue-800 border border-blue-200",
      };
    case "REFUNDED":
      return {
        label: "Refunded",
        badgeClass: "bg-amber-100 text-amber-900 border border-amber-200",
      };
    case "CANCELLED":
    case "VOID":
    default:
      return {
        label: status,
        badgeClass: "bg-rose-100 text-rose-800 border border-rose-200",
      };
  }
}

function getNotificationBadgeClass(
  status: BookingLookupDto["notifications"][number]["status"],
): string {
  switch (status) {
    case "SENT":
      return "bg-emerald-100 text-emerald-800";
    case "MANUAL_FALLBACK":
      return "bg-amber-100 text-amber-900";
    case "FAILED":
      return "bg-rose-100 text-rose-800";
    default:
      return "bg-slate-100 text-slate-700";
  }
}

function formatNotificationStatusLabel(
  status: BookingLookupDto["notifications"][number]["status"],
): string {
  switch (status) {
    case "SENT":
      return "Delivered";
    case "MANUAL_FALLBACK":
      return "Available via Link";
    case "FAILED":
      return "Failed";
    case "PENDING":
    default:
      return "Pending";
  }
}

function normalizeRulesList(raw: unknown): string[] {
  if (!Array.isArray(raw)) {
    return [];
  }
  return raw.filter((item): item is string => typeof item === "string");
}

function normalizePoliciesMap(raw: unknown): Record<string, string> {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
    return {};
  }
  const clean: Record<string, string> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof v === "string" && v.trim()) {
      clean[k] = v.trim();
    }
  }
  return clean;
}

export function ConfirmationClient({
  reference,
  initialToken,
}: ConfirmationClientProps) {
  const trackedConfirmRef = useRef(false);
  const [loading, setLoading] = useState(true);
  const [errorState, setErrorState] = useState<{
    status: number;
    message: string;
  } | null>(null);
  const [booking, setBooking] = useState<BookingLookupDto | null>(null);
  const [copiedRef, setCopiedRef] = useState(false);

  const [resending, setResending] = useState(false);
  const [resendFeedback, setResendFeedback] = useState<{
    ok: boolean;
    message: string;
    whatsappFallbackUrl?: string | null;
  } | null>(null);

  const token = initialToken.trim();

  const fetchBooking = useCallback(async () => {
    if (!token) {
      setLoading(false);
      setErrorState({
        status: 403,
        message:
          "A valid secure confirmation link is required to view booking details and digital QR passes.",
      });
      return;
    }

    setLoading(true);
    setErrorState(null);

    try {
      const response = await fetch(
        `/api/bookings/${encodeURIComponent(reference)}?token=${encodeURIComponent(
          token,
        )}`,
        { cache: "no-store" },
      );

      const json = (await response.json()) as {
        ok?: boolean;
        booking?: BookingLookupDto;
        error?: string;
      };

      if (!response.ok || !json.ok || !json.booking) {
        setBooking(null);
        setErrorState({
          status: response.status,
          message:
            json.error ||
            "We could not verify this booking link. Confirm you opened the complete URL from your email or confirmation.",
        });
        return;
      }

      setBooking(json.booking);

      if (json.booking.status === "CONFIRMED" && !trackedConfirmRef.current) {
        trackedConfirmRef.current = true;
        const sessionKey = `fw_confirmed_${json.booking.bookingReference}`;
        let alreadyTracked = false;
        try {
          alreadyTracked = window.sessionStorage.getItem(sessionKey) === "1";
          if (!alreadyTracked) {
            window.sessionStorage.setItem(sessionKey, "1");
          }
        } catch {
          // Ignore storage error
        }

        if (!alreadyTracked) {
          trackFunnelEvent("booking_confirmed", {
            listingId: json.booking.listing.id,
            bookingReference: json.booking.bookingReference,
            payload: {
              totalPaise: json.booking.totalPaise,
              ticketCount: json.booking.tickets.length,
              gateway: json.booking.payment?.gateway ?? null,
            },
          });
        }
      }
    } catch {
      setErrorState({
        status: 500,
        message:
          "Network error loading your booking details. Please refresh in a moment.",
      });
    } finally {
      setLoading(false);
    }
  }, [reference, token]);

  useEffect(() => {
    void fetchBooking();
  }, [fetchBooking]);

  const handleCopyBookingReference = async () => {
    if (!booking) {
      return;
    }
    try {
      await navigator.clipboard.writeText(booking.bookingReference);
      setCopiedRef(true);
      window.setTimeout(() => setCopiedRef(false), 2000);
    } catch {
      // Ignore clipboard failure
    }
  };

  const handleResendNotifications = async () => {
    if (!booking || !token || resending) {
      return;
    }
    setResending(true);
    setResendFeedback(null);

    try {
      const response = await fetch(
        `/api/bookings/${encodeURIComponent(booking.bookingReference)}/resend`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ token }),
        },
      );
      const json = (await response.json()) as {
        ok?: boolean;
        error?: string;
        dispatch?: {
          emailStatus: string;
          whatsappStatus: string;
          whatsappFallbackUrl: string | null;
        } | null;
        notifications?: BookingLookupDto["notifications"];
      };

      if (!response.ok || !json.ok) {
        setResendFeedback({
          ok: false,
          message:
            json.error ||
            "Unable to resend notifications right now. Please try again in a minute.",
        });
        return;
      }

      if (Array.isArray(json.notifications)) {
        setBooking((prev) =>
          prev ? { ...prev, notifications: json.notifications! } : prev,
        );
      }

      setResendFeedback({
        ok: true,
        message:
          "Confirmation notifications re-queued! Your delivery log below has been updated.",
        whatsappFallbackUrl: json.dispatch?.whatsappFallbackUrl ?? null,
      });
    } catch {
      setResendFeedback({
        ok: false,
        message: "Network error while resending confirmation.",
      });
    } finally {
      setResending(false);
    }
  };

  const rulesList = useMemo(
    () => (booking ? normalizeRulesList(booking.listing.rules) : []),
    [booking],
  );
  const policiesMap = useMemo(
    () => (booking ? normalizePoliciesMap(booking.listing.policies) : {}),
    [booking],
  );

  if (loading) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-12 sm:px-6 lg:px-8">
        <div className="rounded-3xl border border-slate-200 bg-white p-10 text-center shadow-sm">
          <Loader2
            className="mx-auto h-8 w-8 animate-spin text-[#1D4ED8]"
            aria-hidden="true"
          />
          <p className="mt-3 text-sm font-medium text-slate-700">
            Verifying your FunWindo booking reference &amp; loading QR passes…
          </p>
        </div>
      </div>
    );
  }

  if (errorState || !booking) {
    return (
      <div className="bg-[#F8FAFC] py-12">
        <div className="mx-auto max-w-2xl px-4 sm:px-6 lg:px-8">
          <div className="rounded-3xl border border-slate-200 bg-white p-6 text-center shadow-sm sm:p-10">
            <div className="mx-auto inline-flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-50 text-amber-700">
              <ShieldAlert className="h-7 w-7" aria-hidden="true" />
            </div>
            <h1 className="mt-4 font-display text-2xl font-bold text-[#090F24]">
              Secure Booking Link Required
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-slate-600">
              {errorState?.message ||
                "To protect guest privacy and QR passes, bookings can only be viewed using the exact verification token issued after checkout."}
            </p>
            <div className="mt-6 flex flex-wrap justify-center gap-3">
              <WhatsAppSupportButton
                label="WhatsApp Support"
                message={`Hi FunWindo Support, I need help retrieving my booking confirmation for reference ${reference.toUpperCase()}.`}
                context="confirmation_access_error"
              />
              <Link
                href="/new-year-pune"
                className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-slate-300 bg-white px-5 py-2.5 text-sm font-semibold text-[#090F24] transition hover:bg-slate-50"
              >
                Browse Pune NYE 2027 Events
              </Link>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const mapHref = resolveVenueMapUrl({
    mapUrl: booking.listing.mapUrl,
    venueName: booking.listing.venueName,
    fullAddress: booking.listing.fullAddress,
  });

  // Unconfirmed / Pending / Failed / Expired / Refunded state -> ZERO QR codes rendered
  if (booking.status !== "CONFIRMED") {
    const isPending = booking.status === "PENDING_PAYMENT";
    const isRefunded = booking.status === "REFUNDED";

    return (
      <div className="bg-[#F8FAFC] py-10 sm:py-14">
        <div className="mx-auto max-w-3xl px-4 sm:px-6 lg:px-8">
          <div
            className={`rounded-3xl border p-6 shadow-sm sm:p-8 ${
              isPending
                ? "border-amber-200 bg-amber-50/90 text-amber-950"
                : isRefunded
                  ? "border-blue-200 bg-blue-50/90 text-blue-950"
                  : "border-rose-200 bg-rose-50/90 text-rose-950"
            }`}
          >
            <div className="flex items-start gap-3.5">
              <AlertCircle
                className="mt-0.5 h-7 w-7 shrink-0"
                aria-hidden="true"
              />
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide">
                  Booking Status: {booking.status.replace("_", " ")}
                </p>
                <h1 className="mt-1 font-display text-2xl font-bold sm:text-3xl">
                  {isPending
                    ? "Payment Verification Pending"
                    : isRefunded
                      ? "Booking Refunded"
                      : booking.status === "EXPIRED"
                        ? "Pass Reservation Expired"
                        : "Payment Not Completed"}
                </h1>
                <p className="mt-2 text-sm leading-relaxed">
                  {isPending
                    ? "Your passes are temporarily reserved while we await confirmed payment verification from the gateway. QR passes are issued only after verified payment."
                    : isRefunded
                      ? "This booking has been refunded and its QR admission passes are no longer valid."
                      : "This booking did not complete verified payment, so no QR passes were issued and held inventory has been released."}
                </p>
                <p className="mt-2 font-mono text-xs font-semibold">
                  Reference: {booking.bookingReference} · Guest:{" "}
                  {booking.customerName} ({booking.customerPhoneMasked})
                </p>

                <div className="mt-5 flex flex-wrap gap-3">
                  {isPending && (
                    <button
                      type="button"
                      onClick={() => void fetchBooking()}
                      className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#090F24] px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-[#1D4ED8]"
                    >
                      <RefreshCw className="h-4 w-4" aria-hidden="true" />
                      <span>Refresh Payment Status</span>
                    </button>
                  )}

                  {!isRefunded && (
                    <Link
                      href={`/events/${encodeURIComponent(booking.listing.slug)}`}
                      className="inline-flex min-h-[44px] items-center justify-center rounded-xl bg-[#F97316] px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-[#EA580C]"
                    >
                      Retry from Event Page
                    </Link>
                  )}

                  <a
                    href={booking.supportWhatsappUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() =>
                      trackFunnelEvent("whatsapp_click", {
                        listingId: booking.listing.id,
                        bookingReference: booking.bookingReference,
                        payload: { context: "unconfirmed_booking_support" },
                      })
                    }
                    className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-[#090F24] transition hover:bg-slate-50"
                  >
                    <MessageCircle className="h-4 w-4 text-emerald-600" aria-hidden="true" />
                    <span>WhatsApp Support</span>
                  </a>

                  <Link
                    href="/policies/refund"
                    className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-[#090F24] transition hover:bg-slate-50"
                  >
                    Refund Policy
                  </Link>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // Verified Confirmed Booking Wallet
  return (
    <div className="bg-[#F8FAFC] py-8 sm:py-12">
      <div className="mx-auto max-w-5xl space-y-6 px-4 sm:px-6 lg:px-8">
        {/* Verified Confirmation Hero Banner */}
        <section className="overflow-hidden rounded-3xl border border-emerald-300/60 bg-gradient-to-br from-[#090F24] via-[#10253A] to-[#064E3B] p-6 text-white shadow-xl sm:p-8">
          <div className="flex flex-col justify-between gap-6 md:flex-row md:items-center">
            <div>
              <div className="inline-flex items-center gap-2 rounded-full border border-[#E2B74B]/45 bg-[#1A1038]/80 px-3.5 py-1 text-xs font-semibold text-[#E2B74B]">
                <CheckCircle2 className="h-4 w-4 text-emerald-400" aria-hidden="true" />
                <span>Verified Payment &amp; Instant QR Passes</span>
              </div>

              <h1 className="mt-3 font-display text-3xl font-bold tracking-tight sm:text-4xl">
                Booking Confirmed
              </h1>

              <p className="mt-2 text-sm text-slate-200 sm:text-base">
                Passes issued for{" "}
                <strong className="text-white">{booking.customerName}</strong> (
                {booking.customerPhoneMasked} · {booking.customerEmailMasked})
              </p>

              <div className="mt-4 flex flex-wrap items-center gap-3 text-xs text-slate-200">
                <button
                  type="button"
                  onClick={() => void handleCopyBookingReference()}
                  className="inline-flex min-h-[36px] items-center gap-2 rounded-xl border border-white/20 bg-white/10 px-3 py-1.5 font-mono text-sm font-bold text-[#E2B74B] transition hover:bg-white/18"
                >
                  <span>Ref: {booking.bookingReference}</span>
                  {copiedRef ? (
                    <Check className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                </button>

                {booking.payment?.gatewayPaymentId && (
                  <span className="rounded-xl border border-white/15 bg-white/8 px-3 py-1.5 font-mono">
                    Payment ID: {booking.payment.gatewayPaymentId}
                  </span>
                )}

                {booking.confirmedAt && (
                  <span className="rounded-xl border border-white/15 bg-white/8 px-3 py-1.5">
                    Confirmed {formatIstDateTime(booking.confirmedAt)}
                  </span>
                )}
              </div>
            </div>

            {booking.pdfDownloadUrl && (
              <div className="flex shrink-0 flex-col gap-2.5">
                <a
                  href={booking.pdfDownloadUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  download={`FunWindo-${booking.bookingReference}.pdf`}
                  onClick={() =>
                    trackFunnelEvent("ticket_download", {
                      listingId: booking.listing.id,
                      bookingReference: booking.bookingReference,
                      payload: { ticketCount: booking.tickets.length },
                    })
                  }
                  className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl bg-[#F97316] px-6 py-3 text-sm font-semibold text-white shadow-lg transition hover:bg-[#EA580C]"
                >
                  <Download className="h-4 w-4" aria-hidden="true" />
                  <span>Download Ticket PDF</span>
                </a>
                <p className="text-center text-[11px] text-slate-300">
                  All {booking.tickets.length} QR{" "}
                  {booking.tickets.length === 1 ? "pass" : "passes"} in one PDF
                </p>
              </div>
            )}
          </div>
        </section>

        {/* Per-Ticket Digital QR Pass Wallet */}
        <section aria-labelledby="qr-wallet-heading">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2
                id="qr-wallet-heading"
                className="font-display text-2xl font-bold text-[#090F24]"
              >
                Your Digital QR Passes ({booking.tickets.length})
              </h2>
              <p className="text-xs text-slate-600 sm:text-sm">
                Each pass carries a unique single-use signed QR token for fast
                gate entry.
              </p>
            </div>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 py-1 text-xs font-medium text-slate-700">
              <QrCode className="h-3.5 w-3.5 text-[#1D4ED8]" aria-hidden="true" />
              <span>Zero PII in QR Payload</span>
            </span>
          </div>

          <div className="grid gap-5 md:grid-cols-2">
            {booking.tickets.map((ticket, index) => {
              const statusStyle = getTicketStatusStyles(ticket.status);

              return (
                <article
                  key={ticket.id}
                  className="flex flex-col overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm"
                >
                  <div className="flex items-center justify-between gap-2 bg-[#090F24] px-5 py-3.5 text-white">
                    <div className="min-w-0">
                      <p className="text-[11px] font-medium text-slate-300">
                        Pass {index + 1} of {booking.tickets.length}
                      </p>
                      <h3 className="truncate font-display text-lg font-bold text-white">
                        {ticket.optionName}
                      </h3>
                    </div>
                    <span className="shrink-0 rounded-full border border-[#E2B74B]/45 bg-[#1A1038] px-3 py-1 text-xs font-semibold text-[#E2B74B]">
                      Admits {ticket.entitlementCount}{" "}
                      {ticket.entitlementCount === 1 ? "Guest" : "Guests"}
                    </span>
                  </div>

                  <div className="flex flex-1 flex-col items-center p-5 text-center">
                    <span
                      className={`inline-flex items-center rounded-full px-3 py-1 text-xs font-semibold ${statusStyle.badgeClass}`}
                    >
                      {statusStyle.label}
                    </span>

                    {ticket.checkedInAt && (
                      <p className="mt-1.5 text-xs text-blue-700">
                        Checked in on {formatIstDateTime(ticket.checkedInAt)}
                      </p>
                    )}

                    {/* High-contrast crisp white QR container for reliable scanning */}
                    <div className="mt-4 rounded-2xl border-2 border-slate-200 bg-white p-4 shadow-xs">
                      {ticket.qrDataUrl ? (
                        <img
                          src={ticket.qrDataUrl}
                          alt={`QR code for ticket ${ticket.ticketCode}`}
                          className="h-44 w-44 object-contain"
                        />
                      ) : (
                        <div className="flex h-44 w-44 flex-col items-center justify-center rounded-xl bg-slate-50 p-4 text-xs text-slate-500">
                          <Ticket className="h-8 w-8 text-slate-400" aria-hidden="true" />
                          <span className="mt-2 font-medium">
                            QR disabled ({ticket.status})
                          </span>
                        </div>
                      )}
                    </div>

                    <p className="mt-3 font-mono text-sm font-bold tracking-wider text-[#090F24]">
                      {ticket.ticketCode}
                    </p>

                    {ticket.validityNote && (
                      <p className="mt-1 text-xs font-medium text-[#1D4ED8]">
                        {ticket.validityNote}
                      </p>
                    )}

                    <p className="mt-3 rounded-xl border border-slate-100 bg-slate-50 px-3 py-2 text-[11px] leading-relaxed text-slate-600">
                      Show this QR at venue entry. Personal details are not
                      encoded in the QR code.
                    </p>
                  </div>
                </article>
              );
            })}
          </div>
        </section>

        {/* Event Entry & Payment Receipt Grid */}
        <div className="grid gap-6 lg:grid-cols-12">
          {/* Event & Venue Entry Details */}
          <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7 lg:col-span-7">
            <h2 className="font-display text-xl font-bold text-[#090F24]">
              Event &amp; Venue Entry Details
            </h2>

            <div className="mt-4 space-y-3 border-b border-slate-100 pb-4">
              <Link
                href={`/events/${encodeURIComponent(booking.listing.slug)}`}
                className="font-display text-lg font-bold text-[#090F24] transition hover:text-[#1D4ED8]"
              >
                {booking.listing.title}
              </Link>

              <div className="flex items-start gap-2.5 text-sm text-slate-700">
                <Calendar
                  className="mt-0.5 h-4 w-4 shrink-0 text-[#1D4ED8]"
                  aria-hidden="true"
                />
                <div>
                  <p className="font-semibold text-[#090F24]">
                    {formatIstEventDate(booking.listing.startAt)}
                  </p>
                  <p className="flex items-center gap-1 text-xs text-slate-500">
                    <Clock className="h-3 w-3 shrink-0" aria-hidden="true" />
                    <span>
                      {formatIstTimeRange(
                        booking.listing.startAt,
                        booking.listing.endAt,
                      )}
                    </span>
                  </p>
                </div>
              </div>

              <div className="flex items-start gap-2.5 text-sm text-slate-700">
                <MapPin
                  className="mt-0.5 h-4 w-4 shrink-0 text-[#F97316]"
                  aria-hidden="true"
                />
                <div>
                  <p className="font-semibold text-[#090F24]">
                    {booking.listing.venueName}
                  </p>
                  <p className="text-xs text-slate-600">
                    {booking.listing.fullAddress}
                  </p>
                  <a
                    href={mapHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mt-1.5 inline-flex items-center gap-1 text-xs font-semibold text-[#1D4ED8] underline underline-offset-2"
                  >
                    <span>Open Directions in Google Maps</span>
                    <ExternalLink className="h-3 w-3" aria-hidden="true" />
                  </a>
                </div>
              </div>
            </div>

            {policiesMap.entry && (
              <div className="mt-4 rounded-2xl border border-blue-100 bg-blue-50/70 p-3.5 text-xs text-slate-800 sm:text-sm">
                <strong className="text-[#090F24]">Gate Entry Note:</strong>{" "}
                {policiesMap.entry}
              </div>
            )}

            {rulesList.length > 0 && (
              <div className="mt-4">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Venue Entry Rules
                </h3>
                <ul className="mt-2 space-y-1.5 text-xs text-slate-700 sm:text-sm">
                  {rulesList.map((rule, idx) => (
                    <li key={`conf-rule-${idx}`} className="flex items-start gap-2">
                      <ShieldCheck
                        className="mt-0.5 h-4 w-4 shrink-0 text-[#1D4ED8]"
                        aria-hidden="true"
                      />
                      <span>{rule}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <div className="mt-5 border-t border-slate-100 pt-4 text-xs text-slate-600">
              <p className="font-semibold text-[#090F24]">
                Organizer Contact: {booking.organizer.brandName}
              </p>
              <p className="mt-1">
                {booking.organizer.contactName} ·{" "}
                {booking.organizer.contactEmail} ·{" "}
                {booking.organizer.contactPhone}
              </p>
            </div>
          </section>

          {/* Payment Summary & Tax Receipt */}
          <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7 lg:col-span-5">
            <h2 className="font-display text-xl font-bold text-[#090F24]">
              Payment Summary &amp; Receipt
            </h2>

            <ul className="mt-4 divide-y divide-slate-100 text-sm">
              {booking.items.map((item) => (
                <li
                  key={item.id}
                  className="flex items-start justify-between gap-2 py-2.5"
                >
                  <div>
                    <p className="font-semibold text-[#090F24]">
                      {item.quantity} × {item.optionNameSnapshot}
                    </p>
                    <p className="text-xs text-slate-500">
                      Base {formatInrFromPaise(item.unitPricePaise)} each
                    </p>
                  </div>
                  <span className="fw-tabular font-semibold text-[#090F24]">
                    {formatInrFromPaise(item.lineTotalPaise)}
                  </span>
                </li>
              ))}
            </ul>

            <div className="mt-3 space-y-2 border-t border-slate-200 pt-3 text-sm">
              <div className="flex justify-between text-slate-600">
                <span>Subtotal</span>
                <span className="fw-tabular font-medium">
                  {formatInrFromPaise(booking.subtotalPaise)}
                </span>
              </div>
              <div className="flex justify-between text-slate-600">
                <span>Convenience Fee</span>
                <span className="fw-tabular font-medium">
                  {formatInrFromPaise(booking.feePaise)}
                </span>
              </div>
              <div className="flex justify-between text-slate-600">
                <span>GST</span>
                <span className="fw-tabular font-medium">
                  {formatInrFromPaise(booking.taxPaise)}
                </span>
              </div>
              {booking.discountPaise > 0 && (
                <div className="flex justify-between text-emerald-700">
                  <span>Discount</span>
                  <span className="fw-tabular font-medium">
                    -{formatInrFromPaise(booking.discountPaise)}
                  </span>
                </div>
              )}
              <div className="flex justify-between border-t border-slate-200 pt-2.5 text-base font-bold text-[#090F24]">
                <span>Total Paid ({booking.payment?.currency || "INR"})</span>
                <span className="fw-tabular">
                  {formatInrFromPaise(booking.totalPaise)}
                </span>
              </div>
            </div>

            {booking.payment && (
              <div className="mt-4 rounded-2xl border border-slate-200 bg-slate-50 p-3.5 text-xs text-slate-600 space-y-1">
                <p>
                  <strong className="text-[#090F24]">Gateway:</strong>{" "}
                  {booking.payment.gateway} ({booking.payment.status})
                </p>
                <p className="font-mono break-all">
                  <strong className="font-sans text-[#090F24]">Order:</strong>{" "}
                  {booking.payment.gatewayOrderId}
                </p>
                {booking.payment.gatewayPaymentId && (
                  <p className="font-mono break-all">
                    <strong className="font-sans text-[#090F24]">
                      Payment:
                    </strong>{" "}
                    {booking.payment.gatewayPaymentId}
                  </p>
                )}
                {booking.payment.verifiedAt && (
                  <p>
                    <strong className="text-[#090F24]">Verified:</strong>{" "}
                    {formatIstDateTime(booking.payment.verifiedAt)}
                  </p>
                )}
              </div>
            )}
          </section>
        </div>

        {/* Notification Delivery Status, Resend & Support */}
        <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7">
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
            <div>
              <h2 className="font-display text-xl font-bold text-[#090F24]">
                Email &amp; WhatsApp Delivery Status
              </h2>
              <p className="mt-1 text-xs text-slate-600 sm:text-sm">
                Need your passes sent again? Trigger a secure resend to your
                registered email and WhatsApp.
              </p>
            </div>

            <button
              type="button"
              disabled={resending}
              onClick={() => void handleResendNotifications()}
              className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-[#090F24] transition hover:border-[#1D4ED8] hover:text-[#1D4ED8] disabled:opacity-55"
            >
              {resending ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <Mail className="h-4 w-4" aria-hidden="true" />
              )}
              <span>{resending ? "Resending…" : "Resend Confirmation"}</span>
            </button>
          </div>

          {resendFeedback && (
            <div
              role="status"
              className={`mt-4 rounded-2xl border p-3.5 text-xs sm:text-sm ${
                resendFeedback.ok
                  ? "border-emerald-200 bg-emerald-50 text-emerald-900"
                  : "border-rose-200 bg-rose-50 text-rose-900"
              }`}
            >
              <p className="font-medium">{resendFeedback.message}</p>
              {resendFeedback.whatsappFallbackUrl && (
                <a
                  href={resendFeedback.whatsappFallbackUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-2 inline-flex items-center gap-1.5 font-semibold text-emerald-800 underline underline-offset-2"
                >
                  <MessageCircle className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Open WhatsApp Pass Message</span>
                </a>
              )}
            </div>
          )}

          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            {booking.notifications.length === 0 ? (
              <p className="text-sm text-slate-500">
                No notification log entries recorded yet.
              </p>
            ) : (
              booking.notifications.slice(0, 4).map((note) => (
                <div
                  key={note.id}
                  className="flex items-start justify-between gap-3 rounded-2xl border border-slate-200 bg-slate-50/70 p-3.5"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-[#090F24]">
                      {note.channel} · {note.templateKey.replace(/_/g, " ")}
                    </p>
                    <p className="mt-0.5 text-[11px] text-slate-500">
                      {formatIstDateTime(note.createdAt)}
                    </p>
                    {note.errorMessage && (
                      <p className="mt-1 text-[11px] text-slate-600">
                        {note.errorMessage}
                      </p>
                    )}
                  </div>
                  <span
                    className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${getNotificationBadgeClass(
                      note.status,
                    )}`}
                  >
                    {formatNotificationStatusLabel(note.status)}
                  </span>
                </div>
              ))
            )}
          </div>

          <div className="mt-5 flex flex-col justify-between gap-4 border-t border-slate-100 pt-5 sm:flex-row sm:items-center">
            <div className="flex flex-wrap items-center gap-4 text-xs font-semibold">
              <Link
                href="/policies/refund"
                className="text-[#1D4ED8] underline underline-offset-2 hover:text-[#090F24]"
              >
                Cancellation &amp; Refund Policy
              </Link>
              <Link
                href="/policies/terms"
                className="text-[#1D4ED8] underline underline-offset-2 hover:text-[#090F24]"
              >
                Terms &amp; Conditions
              </Link>
              <Link
                href="/contact"
                className="text-[#1D4ED8] underline underline-offset-2 hover:text-[#090F24]"
              >
                Customer Helpdesk
              </Link>
            </div>

            <a
              href={booking.supportWhatsappUrl}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() =>
                trackFunnelEvent("whatsapp_click", {
                  listingId: booking.listing.id,
                  bookingReference: booking.bookingReference,
                  payload: { context: "confirmation_support" },
                })
              }
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-emerald-700"
            >
              <MessageCircle className="h-4 w-4" aria-hidden="true" />
              <span>WhatsApp Support</span>
            </a>
          </div>
        </section>
      </div>
    </div>
  );
}
