"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import jsQR from "jsqr";
import {
  AlertTriangle,
  Camera,
  CameraOff,
  CheckCircle2,
  ClipboardCheck,
  History,
  QrCode,
  RefreshCw,
  Search,
  ShieldAlert,
  Ticket,
  UserCheck,
  XCircle,
} from "lucide-react";
import { AdminShell } from "@/components/admin/AdminShell";
import {
  adminFetch,
  formatIstDateTime,
  hasClientPermission,
} from "@/lib/admin-client";
import { useAdminSession } from "@/components/admin/AdminShell";

interface CheckInTicketSummary {
  id: string;
  ticketCode: string;
  status: string;
  entitlementCount: number;
  checkedInAt: string | null;
  revokedAt: string | null;
  revokeReason: string | null;
  optionName: string;
}

interface CheckInBookingSummary {
  id: string;
  bookingReference: string;
  status: string;
  customerName: string;
  customerPhoneLast4?: string;
  guestCount: number;
  confirmedAt?: string | null;
  listing: {
    id: string;
    slug: string;
    title: string;
    venueName: string;
    startAt: string | null;
  };
}

interface ScanOutcomeState {
  kind: "success" | "duplicate" | "invalid" | "error";
  code: string;
  message: string;
  checkedInAt?: string | null;
  ticketStatus?: string;
  ticket?: CheckInTicketSummary;
  booking?: CheckInBookingSummary;
}

interface RecentCheckInItem {
  id: string;
  result: "SUCCESS" | "DUPLICATE_REJECTED" | "INVALID_REJECTED" | "MANUAL_LOOKUP";
  scannedTokenOrRef: string | null;
  deviceInfo: string | null;
  notes: string | null;
  createdAt: string;
  staffUser: { id: string; name: string; role: string };
  ticket: {
    id: string;
    ticketCode: string;
    entitlementCount: number;
    status: string;
    option: { name: string };
    booking: {
      bookingReference: string;
      customerName: string;
      listing: { id: string; title: string };
    };
  } | null;
}

interface CheckInDashboardResponse {
  ok: true;
  lookup: {
    found: boolean;
    booking: CheckInBookingSummary | null;
    tickets: CheckInTicketSummary[];
  } | null;
  stats: {
    totalValidPasses: number;
    checkedInPasses: number;
    remainingPasses: number;
  };
  recentCheckIns: RecentCheckInItem[];
}

interface ListingOptionFilter {
  id: string;
  title: string;
}

export default function AdminCheckInPage() {
  return (
    <AdminShell
      title="QR Gate Check-In"
      subtitle="Scan guest passes, prevent duplicate entry, or look up bookings manually"
      requiredPermission="checkin:scan"
    >
      <CheckInScannerWorkspace />
    </AdminShell>
  );
}

function CheckInScannerWorkspace() {
  const { user } = useAdminSession();
  const canScan = hasClientPermission(user.role, "checkin:scan");

  const [listings, setListings] = useState<ListingOptionFilter[]>([]);
  const [selectedListingId, setSelectedListingId] = useState("");
  const [stats, setStats] = useState({
    totalValidPasses: 0,
    checkedInPasses: 0,
    remainingPasses: 0,
  });
  const [recentCheckIns, setRecentCheckIns] = useState<RecentCheckInItem[]>([]);
  const [loadingBoard, setLoadingBoard] = useState(true);

  const [tokenInput, setTokenInput] = useState("");
  const [submittingScan, setSubmittingScan] = useState(false);
  const [scanOutcome, setScanOutcome] = useState<ScanOutcomeState | null>(null);

  const [lookupRef, setLookupRef] = useState("");
  const [lookupLoading, setLookupLoading] = useState(false);
  const [lookupResult, setLookupResult] = useState<{
    searchedRef: string;
    found: boolean;
    booking: CheckInBookingSummary | null;
    tickets: CheckInTicketSummary[];
  } | null>(null);

  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const lastScannedRef = useRef<{ value: string; timestamp: number }>({
    value: "",
    timestamp: 0,
  });

  const loadBoard = useCallback(
    async (listingIdFilter?: string) => {
      setLoadingBoard(true);
      const params = new URLSearchParams();
      if (listingIdFilter) {
        params.set("listingId", listingIdFilter);
      }
      const query = params.toString();
      const res = await adminFetch<CheckInDashboardResponse>(
        `/api/admin/checkin${query ? `?${query}` : ""}`,
      );
      if (res.ok) {
        setStats(res.data.stats);
        setRecentCheckIns(res.data.recentCheckIns);
      }
      setLoadingBoard(false);
    },
    [],
  );

  useEffect(() => {
    void loadBoard(selectedListingId || undefined);
  }, [loadBoard, selectedListingId]);

  useEffect(() => {
    let active = true;
    async function loadListingFilter() {
      const res = await adminFetch<{ ok: true; listings: ListingOptionFilter[] }>(
        "/api/listings",
      );
      if (active && res.ok) {
        setListings(res.data.listings.map((l) => ({ id: l.id, title: l.title })));
      }
    }
    void loadListingFilter();
    return () => {
      active = false;
    };
  }, []);

  const stopCamera = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraActive(false);
  }, []);

  useEffect(() => {
    return () => {
      stopCamera();
    };
  }, [stopCamera]);

  const executeScan = useCallback(
    async (rawTokenOrCode: string, sourceLabel: string) => {
      const cleaned = rawTokenOrCode.trim();
      if (!cleaned || submittingScan) {
        return;
      }

      setSubmittingScan(true);
      try {
        const response = await fetch("/api/admin/checkin", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "same-origin",
          body: JSON.stringify({
            tokenOrCode: cleaned,
            deviceInfo:
              typeof navigator !== "undefined"
                ? `${sourceLabel} (${navigator.platform || "web"})`
                : sourceLabel,
          }),
        });

        const payload = await response.json().catch(() => null);

        if (response.ok && payload?.ok) {
          setScanOutcome({
            kind: "success",
            code: payload.code ?? "CHECKED_IN",
            message: payload.message ?? "Ticket checked in successfully",
            checkedInAt: payload.checkedInAt,
            ticketStatus: payload.ticket?.status ?? "CHECKED_IN",
            ticket: payload.ticket,
            booking: payload.booking,
          });
          setTokenInput("");
        } else if (
          response.status === 409 &&
          payload?.code === "ALREADY_CHECKED_IN"
        ) {
          setScanOutcome({
            kind: "duplicate",
            code: "ALREADY_CHECKED_IN",
            message:
              payload.message ??
              "Duplicate scan rejected — pass has already been checked in",
            checkedInAt: payload.checkedInAt,
            ticketStatus: payload.ticketStatus ?? "CHECKED_IN",
            ticket: payload.ticket,
            booking: payload.booking,
          });
        } else if (
          response.status === 422 ||
          payload?.code === "TICKET_INVALID" ||
          payload?.code === "INVALID_SIGNATURE" ||
          payload?.code === "BOOKING_NOT_CONFIRMED"
        ) {
          setScanOutcome({
            kind: "invalid",
            code: payload?.code ?? "TICKET_INVALID",
            message:
              payload?.message ??
              payload?.error ??
              "Ticket is void, refunded, or invalid",
            ticketStatus: payload?.ticketStatus,
            ticket: payload?.ticket,
            booking: payload?.booking,
          });
        } else {
          setScanOutcome({
            kind: "error",
            code: payload?.code ?? "SCAN_FAILED",
            message:
              payload?.message ??
              payload?.error ??
              `Unable to verify pass (status ${response.status})`,
            ticket: payload?.ticket,
            booking: payload?.booking,
          });
        }

        await loadBoard(selectedListingId || undefined);
        if (lookupResult?.found && lookupResult.booking?.bookingReference) {
          const refRes = await adminFetch<CheckInDashboardResponse>(
            `/api/admin/checkin?ref=${encodeURIComponent(
              lookupResult.booking.bookingReference,
            )}`,
          );
          if (refRes.ok && refRes.data.lookup) {
            setLookupResult({
              searchedRef: lookupResult.booking.bookingReference,
              ...refRes.data.lookup,
            });
          }
        }
      } catch (err) {
        setScanOutcome({
          kind: "error",
          code: "NETWORK_ERROR",
          message:
            err instanceof Error
              ? err.message
              : "Network error while checking in pass",
        });
      } finally {
        setSubmittingScan(false);
      }
    },
    [loadBoard, lookupResult, selectedListingId, submittingScan],
  );

  const scanVideoFrame = useCallback(() => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas || !streamRef.current) {
      return;
    }

    if (video.readyState === video.HAVE_ENOUGH_DATA && video.videoWidth > 0) {
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      if (ctx) {
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const decoded = jsQR(imageData.data, imageData.width, imageData.height, {
          inversionAttempts: "dontInvert",
        });
        if (decoded?.data) {
          const nowMs = Date.now();
          const sameAsLast =
            lastScannedRef.current.value === decoded.data &&
            nowMs - lastScannedRef.current.timestamp < 2500;
          if (!sameAsLast) {
            lastScannedRef.current = { value: decoded.data, timestamp: nowMs };
            void executeScan(decoded.data, "camera-qr");
          }
        }
      }
    }

    rafRef.current = requestAnimationFrame(scanVideoFrame);
  }, [executeScan]);

  const startCamera = useCallback(async () => {
    setCameraError(null);
    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices ||
      !navigator.mediaDevices.getUserMedia
    ) {
      setCameraError(
        "Camera access is unavailable in this browser context. Use manual token entry or booking reference lookup below.",
      );
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: "environment" } },
        audio: false,
      });
      streamRef.current = stream;
      setCameraActive(true);
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      rafRef.current = requestAnimationFrame(scanVideoFrame);
    } catch (err) {
      stopCamera();
      setCameraError(
        err instanceof Error
          ? `Camera unavailable (${err.message}). Use manual token entry or booking reference lookup.`
          : "Camera permission denied. Use manual token entry or booking reference lookup.",
      );
    }
  }, [scanVideoFrame, stopCamera]);

  async function handleManualLookup(e: React.FormEvent) {
    e.preventDefault();
    const cleaned = lookupRef.trim().toUpperCase();
    if (!cleaned) {
      return;
    }
    setLookupLoading(true);
    const res = await adminFetch<CheckInDashboardResponse>(
      `/api/admin/checkin?ref=${encodeURIComponent(cleaned)}`,
    );
    if (res.ok && res.data.lookup) {
      setLookupResult({
        searchedRef: cleaned,
        found: res.data.lookup.found,
        booking: res.data.lookup.booking,
        tickets: res.data.lookup.tickets,
      });
    } else if (!res.ok) {
      setScanOutcome({
        kind: "error",
        code: res.code ?? "LOOKUP_ERROR",
        message: res.error,
      });
    }
    setLookupLoading(false);
  }

  if (!canScan) {
    return (
      <div className="rounded-2xl border border-amber-200 bg-amber-50 p-6 text-amber-900">
        <div className="flex items-center gap-2 font-semibold">
          <ShieldAlert className="h-5 w-5" />
          Gate Check-In permission required
        </div>
        <p className="mt-1 text-sm">
          Your role ({user.role}) does not include gate check-in permissions.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-slate-600">
          Scan guest QR passes, verify signed tokens, prevent duplicate entry, or
          look up bookings manually when camera scanning is unavailable.
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Filter check-in metrics by event"
            value={selectedListingId}
            onChange={(e) => setSelectedListingId(e.target.value)}
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800"
          >
            <option value="">All Published Events</option>
            {listings.map((l) => (
              <option key={l.id} value={l.id}>
                {l.title}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => void loadBoard(selectedListingId || undefined)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw className={`h-4 w-4 ${loadingBoard ? "animate-spin" : ""}`} />
            Refresh
          </button>
        </div>
      </div>

      {/* Live Gate Metrics */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <p className="text-xs font-medium text-slate-500">Total Valid Passes</p>
          <p className="mt-1 text-2xl font-bold tabular-nums text-[#090F24]">
            {stats.totalValidPasses}
          </p>
        </div>
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4 shadow-sm">
          <p className="text-xs font-medium text-emerald-700">Checked-In Passes</p>
          <p className="mt-1 text-2xl font-bold tabular-nums text-emerald-900">
            {stats.checkedInPasses}
          </p>
        </div>
        <div className="rounded-2xl border border-blue-200 bg-blue-50/70 p-4 shadow-sm">
          <p className="text-xs font-medium text-blue-700">Remaining Entry</p>
          <p className="mt-1 text-2xl font-bold tabular-nums text-blue-900">
            {stats.remainingPasses}
          </p>
        </div>
      </div>

      {/* Prominent Scan Outcome Banner */}
      {scanOutcome && (
        <div
          role="status"
          className={`rounded-2xl border-2 p-5 shadow-sm ${
            scanOutcome.kind === "success"
              ? "border-emerald-500 bg-emerald-50 text-emerald-950"
              : scanOutcome.kind === "duplicate"
                ? "border-amber-500 bg-amber-50 text-amber-950"
                : "border-red-500 bg-red-50 text-red-950"
          }`}
        >
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div className="flex items-start gap-3">
              {scanOutcome.kind === "success" ? (
                <CheckCircle2 className="mt-0.5 h-7 w-7 shrink-0 text-emerald-600" />
              ) : scanOutcome.kind === "duplicate" ? (
                <AlertTriangle className="mt-0.5 h-7 w-7 shrink-0 text-amber-600" />
              ) : (
                <XCircle className="mt-0.5 h-7 w-7 shrink-0 text-red-600" />
              )}
              <div>
                <p className="text-lg font-bold">
                  {scanOutcome.kind === "success"
                    ? "VALID PASS — ADMITTED"
                    : scanOutcome.kind === "duplicate"
                      ? "ALREADY CHECKED IN — DUPLICATE SCAN"
                      : "INVALID PASS — DO NOT ADMIT"}
                </p>
                <p className="mt-0.5 text-sm font-medium">{scanOutcome.message}</p>
                {scanOutcome.checkedInAt && (
                  <p className="mt-1 text-xs font-semibold">
                    Check-in timestamp: {formatIstDateTime(scanOutcome.checkedInAt)}
                  </p>
                )}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setScanOutcome(null)}
              className="self-start rounded-lg border border-black/10 bg-white/80 px-2.5 py-1 text-xs font-medium hover:bg-white"
            >
              Dismiss
            </button>
          </div>

          {(scanOutcome.ticket || scanOutcome.booking) && (
            <div className="mt-4 grid grid-cols-1 gap-3 rounded-xl bg-white/80 p-3.5 text-xs sm:grid-cols-3">
              {scanOutcome.booking && (
                <div>
                  <span className="text-slate-500">Booking / Event</span>
                  <p className="font-semibold text-slate-900">
                    {scanOutcome.booking.bookingReference} ·{" "}
                    {scanOutcome.booking.customerName}
                  </p>
                  <p className="text-slate-600">
                    {scanOutcome.booking.listing.title}
                  </p>
                </div>
              )}
              {scanOutcome.ticket && (
                <div>
                  <span className="text-slate-500">Ticket Tier & Pass</span>
                  <p className="font-semibold text-slate-900">
                    {scanOutcome.ticket.optionName} (Admits{" "}
                    {scanOutcome.ticket.entitlementCount})
                  </p>
                  <p className="font-mono text-slate-600">
                    {scanOutcome.ticket.ticketCode}
                  </p>
                </div>
              )}
              {scanOutcome.ticket && (
                <div>
                  <span className="text-slate-500">Pass Status</span>
                  <p className="mt-0.5 inline-flex rounded-full bg-slate-900 px-2.5 py-0.5 font-semibold text-white">
                    {scanOutcome.ticket.status}
                  </p>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Left: Camera & Token Scanner */}
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between gap-3">
            <h2 className="flex items-center gap-2 text-lg font-semibold text-[#090F24]">
              <QrCode className="h-5 w-5 text-[#1D4ED8]" />
              Camera & Token Verification
            </h2>
            {cameraActive ? (
              <button
                type="button"
                onClick={stopCamera}
                className="inline-flex items-center gap-1.5 rounded-xl bg-red-600 px-3 py-2 text-xs font-semibold text-white hover:bg-red-700"
              >
                <CameraOff className="h-4 w-4" />
                Stop Camera
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void startCamera()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#090F24] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#1A1038]"
              >
                <Camera className="h-4 w-4" />
                Start Camera Scan
              </button>
            )}
          </div>

          <div className="mt-4 overflow-hidden rounded-xl border border-slate-200 bg-slate-950">
            {cameraActive ? (
              <div className="relative aspect-video w-full">
                <video
                  ref={videoRef}
                  muted
                  playsInline
                  className="h-full w-full object-cover"
                />
                <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                  <div className="h-44 w-44 rounded-2xl border-2 border-[#E2B74B] shadow-[0_0_0_9999px_rgba(9,15,36,0.45)]" />
                </div>
              </div>
            ) : (
              <div className="flex aspect-video flex-col items-center justify-center gap-2 px-4 text-center text-slate-300">
                <Camera className="h-9 w-9 text-slate-500" />
                <p className="text-sm font-medium">
                  Tap Start Camera Scan to read guest QR codes
                </p>
                <p className="text-xs text-slate-400">
                  Or paste/scan a signed token (FW1...) or ticket code (FWT-...)
                  below
                </p>
              </div>
            )}
            <canvas ref={canvasRef} className="hidden" />
          </div>

          {cameraError && (
            <p className="mt-3 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
              {cameraError}
            </p>
          )}

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void executeScan(tokenInput, "manual-token");
            }}
            className="mt-4 flex flex-col gap-2 sm:flex-row"
          >
            <input
              type="text"
              value={tokenInput}
              onChange={(e) => setTokenInput(e.target.value)}
              placeholder="Enter QR token (FW1....) or ticket code (FWT-...)"
              aria-label="QR token or ticket code"
              className="flex-1 rounded-xl border border-slate-300 px-3.5 py-2.5 font-mono text-sm text-slate-900 focus:border-[#1D4ED8] focus:outline-none"
            />
            <button
              type="submit"
              disabled={submittingScan || !tokenInput.trim()}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#F97316] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#EA580C] disabled:opacity-50"
            >
              <UserCheck className="h-4 w-4" />
              {submittingScan ? "Verifying..." : "Verify & Admit"}
            </button>
          </form>
        </section>

        {/* Right: Manual Booking Reference Lookup Fallback */}
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="flex items-center gap-2 text-lg font-semibold text-[#090F24]">
            <Search className="h-5 w-5 text-[#F97316]" />
            Manual Booking Reference Fallback
          </h2>
          <p className="mt-1 text-xs text-slate-600">
            Use when the guest camera pass cannot be scanned or mobile brightness is
            low. Enter the booking reference (for example FW27-8K4M9X2P).
          </p>

          <form onSubmit={handleManualLookup} className="mt-4 flex gap-2">
            <input
              type="text"
              value={lookupRef}
              onChange={(e) => setLookupRef(e.target.value)}
              placeholder="Booking reference e.g. FW27-8K4M9X2P"
              aria-label="Booking reference"
              className="flex-1 rounded-xl border border-slate-300 px-3.5 py-2.5 font-mono text-sm uppercase text-slate-900 focus:border-[#1D4ED8] focus:outline-none"
            />
            <button
              type="submit"
              disabled={lookupLoading || !lookupRef.trim()}
              className="rounded-xl bg-[#1D4ED8] px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
            >
              {lookupLoading ? "Searching..." : "Lookup"}
            </button>
          </form>

          {lookupResult && (
            <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-4">
              {!lookupResult.found || !lookupResult.booking ? (
                <p className="text-sm font-medium text-red-700">
                  No booking found matching reference{" "}
                  <span className="font-mono">{lookupResult.searchedRef}</span>.
                </p>
              ) : (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-2 border-b border-slate-200 pb-3">
                    <div>
                      <p className="font-mono text-sm font-bold text-[#090F24]">
                        {lookupResult.booking.bookingReference}
                      </p>
                      <p className="text-sm font-medium text-slate-800">
                        {lookupResult.booking.customerName}
                        {lookupResult.booking.customerPhoneLast4
                          ? ` · ••••${lookupResult.booking.customerPhoneLast4}`
                          : ""}
                      </p>
                      <p className="text-xs text-slate-600">
                        {lookupResult.booking.listing.title}
                      </p>
                    </div>
                    <span
                      className={`rounded-full px-2.5 py-1 text-xs font-semibold ${
                        lookupResult.booking.status === "CONFIRMED"
                          ? "bg-emerald-100 text-emerald-800"
                          : "bg-red-100 text-red-800"
                      }`}
                    >
                      {lookupResult.booking.status}
                    </span>
                  </div>

                  {lookupResult.tickets.length === 0 ? (
                    <p className="text-xs text-slate-600">
                      No tickets issued for this booking.
                    </p>
                  ) : (
                    <ul className="space-y-2">
                      {lookupResult.tickets.map((t) => (
                        <li
                          key={t.id}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white p-3"
                        >
                          <div>
                            <p className="flex items-center gap-1.5 text-sm font-semibold text-slate-900">
                              <Ticket className="h-4 w-4 text-[#1D4ED8]" />
                              {t.optionName} (Admits {t.entitlementCount})
                            </p>
                            <p className="font-mono text-xs text-slate-500">
                              {t.ticketCode}
                              {t.checkedInAt
                                ? ` · Checked in ${formatIstDateTime(t.checkedInAt)}`
                                : ""}
                            </p>
                          </div>
                          {t.status === "ISSUED" &&
                          lookupResult.booking?.status === "CONFIRMED" ? (
                            <button
                              type="button"
                              disabled={submittingScan}
                              onClick={() =>
                                void executeScan(t.ticketCode, "manual-lookup")
                              }
                              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                            >
                              <ClipboardCheck className="h-3.5 w-3.5" />
                              Check In Pass
                            </button>
                          ) : (
                            <span
                              className={`rounded-full px-2.5 py-1 text-xs font-semibold ${
                                t.status === "CHECKED_IN"
                                  ? "bg-blue-100 text-blue-800"
                                  : "bg-red-100 text-red-800"
                              }`}
                            >
                              {t.status}
                            </span>
                          )}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </div>
          )}
        </section>
      </div>

      {/* Recent Check-In History */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="flex items-center gap-2 text-lg font-semibold text-[#090F24]">
          <History className="h-5 w-5 text-slate-600" />
          Recent Gate Activity
        </h2>

        {recentCheckIns.length === 0 ? (
          <p className="mt-3 text-sm text-slate-500">
            No check-in scans recorded yet.
          </p>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
              <thead className="bg-slate-50 text-xs font-semibold text-slate-600">
                <tr>
                  <th className="px-3 py-2.5">Time (IST)</th>
                  <th className="px-3 py-2.5">Result</th>
                  <th className="px-3 py-2.5">Booking / Ticket</th>
                  <th className="px-3 py-2.5">Event / Tier</th>
                  <th className="px-3 py-2.5">Staff</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {recentCheckIns.map((entry) => (
                  <tr key={entry.id} className="hover:bg-slate-50/70">
                    <td className="whitespace-nowrap px-3 py-2.5 text-xs text-slate-600">
                      {formatIstDateTime(entry.createdAt)}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5">
                      <span
                        className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                          entry.result === "SUCCESS"
                            ? "bg-emerald-100 text-emerald-800"
                            : entry.result === "DUPLICATE_REJECTED"
                              ? "bg-amber-100 text-amber-800"
                              : entry.result === "MANUAL_LOOKUP"
                                ? "bg-blue-100 text-blue-800"
                                : "bg-red-100 text-red-800"
                        }`}
                      >
                        {entry.result}
                      </span>
                    </td>
                    <td className="px-3 py-2.5 text-xs">
                      {entry.ticket ? (
                        <>
                          <span className="font-mono font-semibold text-slate-900">
                            {entry.ticket.booking.bookingReference}
                          </span>
                          <div className="font-mono text-slate-500">
                            {entry.ticket.ticketCode}
                          </div>
                        </>
                      ) : (
                        <span className="font-mono text-slate-500">
                          {entry.scannedTokenOrRef ?? "—"}
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-2.5 text-xs text-slate-700">
                      {entry.ticket ? (
                        <>
                          <div className="font-medium">
                            {entry.ticket.booking.listing.title}
                          </div>
                          <div className="text-slate-500">
                            {entry.ticket.option.name} ·{" "}
                            {entry.ticket.booking.customerName}
                          </div>
                        </>
                      ) : (
                        entry.notes ?? "—"
                      )}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5 text-xs text-slate-600">
                      {entry.staffUser.name}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
