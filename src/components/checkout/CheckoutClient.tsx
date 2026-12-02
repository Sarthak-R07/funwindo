"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  AlertCircle,
  ArrowLeft,
  Calendar,
  CheckCircle2,
  Clock,
  CreditCard,
  Landmark,
  Loader2,
  Lock,
  MapPin,
  ShieldCheck,
  Smartphone,
  Ticket,
  X,
} from "lucide-react";
import { PolicyMarkdown } from "@/components/common/PolicyMarkdown";
import { WhatsAppSupportButton } from "@/components/common/WhatsAppSupportButton";
import {
  captureUtmAttribution,
  getUtmAttribution,
  trackFunnelEvent,
} from "@/lib/analytics-client";
import {
  CHECKOUT_DRAFT_STORAGE_KEY,
  estimateOrderBreakdown,
  formatInrFromPaise,
  formatIstEventDate,
  formatIstTimeRange,
  parseCheckoutItemsParam,
  resolvePublicAssetUrl,
  type CheckoutDraftSelection,
  type PublicListingDetail,
  type PublicOptionSummary,
  type PublicSitePolicy,
} from "@/lib/catalog-types";

export interface CheckoutClientProps {
  policies: Record<string, PublicSitePolicy>;
}

interface PendingOrderResponse {
  ok: boolean;
  bookingId: string;
  bookingReference: string;
  accessToken: string;
  gateway: "RAZORPAY" | "SANDBOX";
  sandboxMode: boolean;
  gatewayOrderId: string;
  amountPaise: number;
  currency: string;
  keyId: string | null;
  expiresAt: string;
  totals: {
    totalQuantity: number;
    subtotalPaise: number;
    feePaise: number;
    taxPaise: number;
    discountPaise: number;
    totalPaise: number;
  };
  listing: {
    id: string;
    slug: string;
    title: string;
    venueName: string;
    locality: string | null;
    city: string;
    startAt: string | null;
  };
  customer: {
    name: string;
    email: string;
    phone: string;
  };
}

interface RazorpaySuccessPayload {
  razorpay_payment_id: string;
  razorpay_order_id: string;
  razorpay_signature: string;
}

interface RazorpayFailurePayload {
  error?: {
    description?: string;
    reason?: string;
  };
}

interface RazorpayInstance {
  open: () => void;
  on: (
    eventName: "payment.failed",
    handler: (payload: RazorpayFailurePayload) => void,
  ) => void;
}

interface RazorpayConstructor {
  new (options: Record<string, unknown>): RazorpayInstance;
}

declare global {
  interface Window {
    Razorpay?: RazorpayConstructor;
  }
}

const INDIAN_MOBILE_10_REGEX = /^[6-9]\d{9}$/;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function normalizeMobileInput(raw: string): string {
  const digits = raw.replace(/\D/g, "");
  if (digits.length === 12 && digits.startsWith("91")) {
    return digits.slice(2);
  }
  if (digits.length === 11 && digits.startsWith("0")) {
    return digits.slice(1);
  }
  return digits.slice(0, 10);
}

function formatCountdown(expiresAtIso: string, nowMs: number): string {
  const target = new Date(expiresAtIso).getTime();
  if (Number.isNaN(target)) {
    return "15:00";
  }
  const remainingSec = Math.max(0, Math.floor((target - nowMs) / 1000));
  const mins = Math.floor(remainingSec / 60);
  const secs = remainingSec % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

async function loadRazorpayCheckoutScript(): Promise<boolean> {
  if (typeof window === "undefined") {
    return false;
  }
  if (typeof window.Razorpay === "function") {
    return true;
  }

  return new Promise((resolve) => {
    const existing = document.querySelector<HTMLScriptElement>(
      'script[src="https://checkout.razorpay.com/v1/checkout.js"]',
    );
    if (existing) {
      existing.addEventListener("load", () => resolve(typeof window.Razorpay === "function"));
      existing.addEventListener("error", () => resolve(false));
      return;
    }

    const script = document.createElement("script");
    script.src = "https://checkout.razorpay.com/v1/checkout.js";
    script.async = true;
    script.onload = () => resolve(typeof window.Razorpay === "function");
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
}

export function CheckoutClient({ policies }: CheckoutClientProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const trackedStartRef = useRef(false);

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [listing, setListing] = useState<PublicListingDetail | null>(null);
  const [requestedItems, setRequestedItems] = useState<
    Array<{ optionId: string; quantity: number }>
  >([]);
  const [inventoryNotice, setInventoryNotice] = useState<string | null>(null);

  // Customer form state (preserved across payment failure/retry)
  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [customerEmail, setCustomerEmail] = useState("");
  const [customerOptInWhatsApp, setCustomerOptInWhatsApp] = useState(false);
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formBannerError, setFormBannerError] = useState<string | null>(null);

  // Policy modal drawer
  const [openPolicyKey, setOpenPolicyKey] = useState<string | null>(null);

  // Order & Gateway state
  const [submittingOrder, setSubmittingOrder] = useState(false);
  const [activeOrder, setActiveOrder] = useState<PendingOrderResponse | null>(
    null,
  );
  const [sandboxModalOpen, setSandboxModalOpen] = useState(false);
  const [sandboxMethod, setSandboxMethod] = useState<
    "UPI" | "CARDS" | "NETBANKING"
  >("UPI");
  const [sandboxProcessing, setSandboxProcessing] = useState(false);
  const [gatewayStatusMessage, setGatewayStatusMessage] = useState<
    string | null
  >(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const queryEvent = searchParams.get("event")?.trim() || "";
  const queryItems = searchParams.get("items");

  const fetchFreshListing = useCallback(
    async (slug: string, candidateItems: Array<{ optionId: string; quantity: number }>) => {
      setLoading(true);
      setLoadError(null);

      try {
        const response = await fetch(
          `/api/listings/${encodeURIComponent(slug)}`,
          { cache: "no-store" },
        );
        const data = (await response.json()) as {
          ok?: boolean;
          listing?: PublicListingDetail;
          error?: string;
        };

        if (!response.ok || !data.ok || !data.listing) {
          setLoadError(
            data.error || "Selected event could not be loaded for checkout.",
          );
          setListing(null);
          return;
        }

        const freshListing = data.listing;
        setListing(freshListing);

        const optionMap = new Map<string, PublicOptionSummary>(
          freshListing.options.map((opt) => [opt.id, opt]),
        );

        const validItems: Array<{ optionId: string; quantity: number }> = [];
        const adjustmentMessages: string[] = [];

        for (const item of candidateItems) {
          const opt = optionMap.get(item.optionId);
          if (!opt) {
            adjustmentMessages.push(
              "One previously selected pass tier is no longer available.",
            );
            continue;
          }
          if (!opt.availability.canPurchase) {
            adjustmentMessages.push(
              `${opt.name} is currently ${opt.availability.availabilityLabel.toLowerCase()}.`,
            );
            continue;
          }

          const clamped = Math.min(
            item.quantity,
            opt.availability.effectiveMaxPerOrder,
          );
          if (clamped < opt.availability.minPerOrder) {
            adjustmentMessages.push(
              `${opt.name} requires at least ${opt.availability.minPerOrder} passes and currently has ${opt.availability.remainingInventory} left.`,
            );
            continue;
          }

          if (clamped !== item.quantity) {
            adjustmentMessages.push(
              `${opt.name} quantity was adjusted from ${item.quantity} to ${clamped} based on live inventory.`,
            );
          }

          validItems.push({ optionId: opt.id, quantity: clamped });
        }

        setRequestedItems(validItems);
        setInventoryNotice(
          adjustmentMessages.length > 0 ? adjustmentMessages.join(" ") : null,
        );

        if (!trackedStartRef.current && validItems.length > 0) {
          trackedStartRef.current = true;
          const previewSelections = validItems
            .map((vi) => {
              const opt = optionMap.get(vi.optionId);
              return opt ? { option: opt, quantity: vi.quantity } : null;
            })
            .filter(
              (entry): entry is { option: PublicOptionSummary; quantity: number } =>
                entry !== null,
            );
          const est = estimateOrderBreakdown(previewSelections);
          trackFunnelEvent("checkout_start", {
            listingId: freshListing.id,
            payload: {
              slug: freshListing.slug,
              totalQuantity: est.totalQuantity,
              estimatedTotalPaise: est.totalPaise,
            },
          });
        }
      } catch {
        setLoadError(
          "Network error while verifying live pass availability. Please try again.",
        );
      } finally {
        setLoading(false);
      }
    },
    [],
  );

  useEffect(() => {
    captureUtmAttribution();

    let resolvedSlug = queryEvent;
    let resolvedItems = parseCheckoutItemsParam(queryItems);

    if ((!resolvedSlug || resolvedItems.length === 0) && typeof window !== "undefined") {
      try {
        const rawDraft = window.sessionStorage.getItem(
          CHECKOUT_DRAFT_STORAGE_KEY,
        );
        if (rawDraft) {
          const parsedDraft = JSON.parse(rawDraft) as CheckoutDraftSelection;
          if (!resolvedSlug && parsedDraft?.slug) {
            resolvedSlug = parsedDraft.slug;
          }
          if (resolvedItems.length === 0 && Array.isArray(parsedDraft?.items)) {
            resolvedItems = parsedDraft.items.filter(
              (entry) =>
                typeof entry?.optionId === "string" &&
                Number.isInteger(entry?.quantity) &&
                entry.quantity > 0,
            );
          }
        }
      } catch {
        // Ignore invalid storage
      }
    }

    if (!resolvedSlug || resolvedItems.length === 0) {
      setLoading(false);
      setLoadError(
        "No event passes are selected yet. Pick your event passes first to begin checkout.",
      );
      return;
    }

    void fetchFreshListing(resolvedSlug, resolvedItems);
  }, [fetchFreshListing, queryEvent, queryItems]);

  useEffect(() => {
    if (!sandboxModalOpen || !activeOrder) {
      return;
    }
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(timer);
  }, [activeOrder, sandboxModalOpen]);

  const selectedLines = useMemo(() => {
    if (!listing) {
      return [];
    }
    const optionMap = new Map(listing.options.map((opt) => [opt.id, opt]));
    return requestedItems
      .map((item) => {
        const option = optionMap.get(item.optionId);
        return option ? { option, quantity: item.quantity } : null;
      })
      .filter(
        (entry): entry is { option: PublicOptionSummary; quantity: number } =>
          entry !== null,
      );
  }, [listing, requestedItems]);

  const summary = useMemo(
    () => estimateOrderBreakdown(selectedLines),
    [selectedLines],
  );

  const validateForm = (): boolean => {
    const errors: Record<string, string> = {};
    const cleanName = customerName.trim();
    const cleanPhone = normalizeMobileInput(customerPhone);
    const cleanEmail = customerEmail.trim();

    if (cleanName.length < 2 || cleanName.length > 100) {
      errors.customerName = "Enter your full name (2–100 characters).";
    }
    if (!INDIAN_MOBILE_10_REGEX.test(cleanPhone)) {
      errors.customerPhone =
        "Enter a valid 10-digit Indian mobile number starting with 6–9.";
    }
    if (!EMAIL_REGEX.test(cleanEmail)) {
      errors.customerEmail = "Enter a valid email address for your e-tickets.";
    }
    if (!termsAccepted) {
      errors.termsAccepted =
        "You must accept the Terms, Privacy Policy, and Cancellation Policy to proceed.";
    }

    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const clearDraftOnSuccess = () => {
    try {
      window.sessionStorage.removeItem(CHECKOUT_DRAFT_STORAGE_KEY);
    } catch {
      // Ignore storage error
    }
  };

  const handleReleaseAndRecordFailure = useCallback(
    async (
      order: PendingOrderResponse,
      reason: string,
      bannerMessage: string,
    ) => {
      try {
        await fetch("/api/payments/fail", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            gatewayOrderId: order.gatewayOrderId,
            reason,
          }),
        });
      } catch {
        // Best-effort release; reservation TTL still protects inventory
      }

      trackFunnelEvent("payment_failed", {
        listingId: order.listing.id,
        bookingReference: order.bookingReference,
        payload: { gateway: order.gateway, reason },
      });

      setSandboxModalOpen(false);
      setGatewayStatusMessage(null);
      setFormBannerError(bannerMessage);
      if (listing) {
        void fetchFreshListing(listing.slug, requestedItems);
      }
    },
    [fetchFreshListing, listing, requestedItems],
  );

  const launchRazorpayModal = async (order: PendingOrderResponse) => {
    if (!order.keyId) {
      await handleReleaseAndRecordFailure(
        order,
        "Razorpay public key missing",
        "Gateway configuration unavailable. Your passes were released; please retry or contact support.",
      );
      return;
    }

    const loaded = await loadRazorpayCheckoutScript();
    if (!loaded || typeof window.Razorpay !== "function") {
      await handleReleaseAndRecordFailure(
        order,
        "Unable to load Razorpay checkout script",
        "Unable to load Razorpay checkout. Please check your connection and try again.",
      );
      return;
    }

    let settled = false;
    const rzp = new window.Razorpay({
      key: order.keyId,
      amount: order.amountPaise,
      currency: order.currency,
      name: "FunWindo.com",
      description: `${order.listing.title} (${order.bookingReference})`,
      order_id: order.gatewayOrderId,
      prefill: {
        name: order.customer.name,
        email: order.customer.email,
        contact: `+91${order.customer.phone}`,
      },
      theme: {
        color: "#090F24",
      },
      handler: async (response: RazorpaySuccessPayload) => {
        settled = true;
        setGatewayStatusMessage("Verifying payment signature with server…");
        try {
          const verifyRes = await fetch("/api/payments/verify", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              gateway: "RAZORPAY",
              gatewayOrderId: response.razorpay_order_id,
              gatewayPaymentId: response.razorpay_payment_id,
              gatewaySignature: response.razorpay_signature,
              accessToken: order.accessToken,
            }),
          });
          const verifyJson = (await verifyRes.json()) as {
            ok?: boolean;
            bookingReference?: string;
            error?: string;
          };

          if (!verifyRes.ok || !verifyJson.ok) {
            setGatewayStatusMessage(null);
            setFormBannerError(
              verifyJson.error ||
                "Payment verification failed. Please contact FunWindo support with your booking reference.",
            );
            return;
          }

          trackFunnelEvent("payment_success", {
            listingId: order.listing.id,
            bookingReference: order.bookingReference,
            payload: {
              gateway: "RAZORPAY",
              amountPaise: order.amountPaise,
            },
          });
          clearDraftOnSuccess();
          router.push(
            `/booking-confirmation/${encodeURIComponent(
              order.bookingReference,
            )}?token=${encodeURIComponent(order.accessToken)}`,
          );
        } catch {
          setGatewayStatusMessage(null);
          setFormBannerError(
            "Network error verifying your payment. Check your email/WhatsApp or contact support.",
          );
        }
      },
      modal: {
        ondismiss: () => {
          if (!settled) {
            settled = true;
            void handleReleaseAndRecordFailure(
              order,
              "Razorpay checkout dismissed by user",
              "Payment was cancelled before completion. Your selected passes were released cleanly — you can retry whenever ready.",
            );
          }
        },
      },
    });

    rzp.on("payment.failed", (failure) => {
      if (!settled) {
        settled = true;
        const reason =
          failure?.error?.description ||
          failure?.error?.reason ||
          "Razorpay payment failed";
        void handleReleaseAndRecordFailure(
          order,
          reason,
          `Payment failed (${reason}). Reserved passes were released — please check your details and retry.`,
        );
      }
    });

    rzp.open();
  };

  const handleCreateOrderAndPay = async (event: React.FormEvent) => {
    event.preventDefault();
    setFormBannerError(null);

    if (!listing || selectedLines.length === 0) {
      setFormBannerError(
        "No valid passes remain selected. Return to the event page to pick passes.",
      );
      return;
    }

    if (!validateForm()) {
      return;
    }

    const cleanPhone = normalizeMobileInput(customerPhone);
    setSubmittingOrder(true);

    trackFunnelEvent("customer_details_submit", {
      listingId: listing.id,
      payload: {
        slug: listing.slug,
        totalQuantity: summary.totalQuantity,
        whatsappOptIn: customerOptInWhatsApp,
      },
    });

    try {
      const response = await fetch("/api/checkout/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          listingId: listing.id,
          items: selectedLines.map((line) => ({
            optionId: line.option.id,
            quantity: line.quantity,
          })),
          customerName: customerName.trim(),
          customerPhone: cleanPhone,
          customerEmail: customerEmail.trim(),
          customerOptInWhatsApp,
          termsAccepted: true,
          sourceCampaign: getUtmAttribution(),
        }),
      });

      const data = (await response.json()) as PendingOrderResponse & {
        error?: string;
        code?: string;
      };

      if (!response.ok || !data.ok) {
        setFormBannerError(
          data.error ||
            "Unable to lock passes for checkout. Please review availability and try again.",
        );
        if (response.status === 409) {
          void fetchFreshListing(listing.slug, requestedItems);
        }
        return;
      }

      setActiveOrder(data);

      trackFunnelEvent("payment_initiated", {
        listingId: listing.id,
        bookingReference: data.bookingReference,
        payload: {
          gateway: data.gateway,
          amountPaise: data.amountPaise,
          sandboxMode: data.sandboxMode,
        },
      });

      if (data.sandboxMode) {
        setNowMs(Date.now());
        setSandboxModalOpen(true);
      } else {
        await launchRazorpayModal(data);
      }
    } catch {
      setFormBannerError(
        "Network error while creating checkout order. Please try again.",
      );
    } finally {
      setSubmittingOrder(false);
    }
  };

  const handleSandboxAction = async (
    action: "CAPTURE" | "FAIL" | "CANCEL",
  ) => {
    if (!activeOrder || sandboxProcessing) {
      return;
    }

    if (action === "CANCEL") {
      setSandboxProcessing(true);
      await handleReleaseAndRecordFailure(
        activeOrder,
        "Customer cancelled payment in sandbox modal",
        "Payment was cancelled and reserved passes were released immediately. Your details remain saved below if you wish to try again.",
      );
      setSandboxProcessing(false);
      return;
    }

    setSandboxProcessing(true);
    try {
      const response = await fetch("/api/payments/sandbox/complete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          gatewayOrderId: activeOrder.gatewayOrderId,
          accessToken: activeOrder.accessToken,
          simulateAction: action,
          reason:
            action === "FAIL"
              ? "Simulated payment failure in FunWindo Sandbox"
              : undefined,
        }),
      });

      const json = (await response.json()) as {
        ok?: boolean;
        failed?: boolean;
        bookingReference?: string;
        accessToken?: string;
        error?: string;
      };

      if (action === "CAPTURE" && response.ok && json.ok) {
        trackFunnelEvent("payment_success", {
          listingId: activeOrder.listing.id,
          bookingReference: activeOrder.bookingReference,
          payload: {
            gateway: "SANDBOX",
            amountPaise: activeOrder.amountPaise,
          },
        });
        clearDraftOnSuccess();
        router.push(
          `/booking-confirmation/${encodeURIComponent(
            json.bookingReference || activeOrder.bookingReference,
          )}?token=${encodeURIComponent(
            json.accessToken || activeOrder.accessToken,
          )}`,
        );
        return;
      }

      if (action === "FAIL") {
        trackFunnelEvent("payment_failed", {
          listingId: activeOrder.listing.id,
          bookingReference: activeOrder.bookingReference,
          payload: { gateway: "SANDBOX", reason: "simulated_failure" },
        });
        setSandboxModalOpen(false);
        setFormBannerError(
          "Payment failed (simulated gateway failure). Your reserved passes were released cleanly — adjust or retry payment below.",
        );
        if (listing) {
          void fetchFreshListing(listing.slug, requestedItems);
        }
        return;
      }

      setSandboxModalOpen(false);
      setFormBannerError(
        json.error ||
          "Unable to complete sandbox payment. Reserved passes will be released automatically.",
      );
    } catch {
      setSandboxModalOpen(false);
      setFormBannerError(
        "Network error communicating with sandbox gateway. Please retry.",
      );
    } finally {
      setSandboxProcessing(false);
    }
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-5xl px-4 py-12 sm:px-6 lg:px-8">
        <div className="rounded-3xl border border-slate-200 bg-white p-8 text-center shadow-sm">
          <Loader2
            className="mx-auto h-8 w-8 animate-spin text-[#1D4ED8]"
            aria-hidden="true"
          />
          <p className="mt-3 text-sm font-medium text-slate-700">
            Verifying live ticket availability and INR pricing…
          </p>
        </div>
      </div>
    );
  }

  if (loadError || !listing) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-12 sm:px-6 lg:px-8">
        <div className="rounded-3xl border border-slate-200 bg-white p-6 text-center shadow-sm sm:p-10">
          <Ticket
            className="mx-auto h-10 w-10 text-[#F97316]"
            aria-hidden="true"
          />
          <h1 className="mt-3 font-display text-2xl font-bold text-[#090F24]">
            Checkout Needs Your Event Selection
          </h1>
          <p className="mt-2 text-sm text-slate-600">
            {loadError ||
              "Select passes from an event page to proceed to checkout."}
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            {queryEvent && (
              <Link
                href={`/events/${encodeURIComponent(queryEvent)}`}
                className="inline-flex min-h-[44px] items-center justify-center rounded-xl bg-[#F97316] px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-[#EA580C]"
              >
                Back to Event Passes
              </Link>
            )}
            <Link
              href="/new-year-pune"
              className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-slate-300 bg-white px-5 py-2.5 text-sm font-semibold text-[#090F24] transition hover:bg-slate-50"
            >
              Browse Pune NYE 2027 Events
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const activePolicy = openPolicyKey ? policies[openPolicyKey] : null;
  const authoritativeTotals = activeOrder?.totals;
  const displaySubtotal =
    authoritativeTotals?.subtotalPaise ?? summary.subtotalPaise;
  const displayFee = authoritativeTotals?.feePaise ?? summary.feePaise;
  const displayTax = authoritativeTotals?.taxPaise ?? summary.taxPaise;
  const displayTotal = authoritativeTotals?.totalPaise ?? summary.totalPaise;

  return (
    <div className="bg-[#F8FAFC] py-6 sm:py-10">
      <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
          <Link
            href={`/events/${encodeURIComponent(listing.slug)}`}
            className="inline-flex min-h-[40px] items-center gap-1.5 text-sm font-semibold text-[#1D4ED8] transition hover:text-[#090F24]"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>Edit passes on {listing.title}</span>
          </Link>
          <div className="inline-flex items-center gap-2 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-800">
            <Lock className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Server-Verified INR Checkout</span>
          </div>
        </div>

        <h1 className="font-display text-2xl font-bold text-[#090F24] sm:text-3xl">
          Complete Your Pass Booking
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Takes under 2 minutes. Passes are held for you once you initiate
          payment.
        </p>

        {inventoryNotice && (
          <div
            role="status"
            className="mt-5 flex items-start gap-2.5 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950"
          >
            <AlertCircle
              className="mt-0.5 h-5 w-5 shrink-0 text-amber-700"
              aria-hidden="true"
            />
            <div>
              <p className="font-semibold">Live Inventory Update</p>
              <p className="mt-0.5 text-xs sm:text-sm">{inventoryNotice}</p>
            </div>
          </div>
        )}

        {formBannerError && (
          <div
            role="alert"
            className="mt-5 flex items-start gap-2.5 rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-900"
          >
            <AlertCircle
              className="mt-0.5 h-5 w-5 shrink-0 text-rose-600"
              aria-hidden="true"
            />
            <div>
              <p className="font-semibold">Action Required</p>
              <p className="mt-0.5">{formBannerError}</p>
            </div>
          </div>
        )}

        {gatewayStatusMessage && (
          <div
            role="status"
            className="mt-5 flex items-center gap-2.5 rounded-2xl border border-blue-200 bg-blue-50 p-4 text-sm font-medium text-blue-900"
          >
            <Loader2
              className="h-5 w-5 shrink-0 animate-spin text-[#1D4ED8]"
              aria-hidden="true"
            />
            <span>{gatewayStatusMessage}</span>
          </div>
        )}

        <div className="mt-6 grid gap-6 lg:grid-cols-12 lg:items-start">
          {/* Order Summary Column (shown first on mobile for transparency) */}
          <aside className="order-1 lg:order-2 lg:col-span-5">
            <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
              <div className="flex items-start gap-3.5 border-b border-slate-100 pb-4">
                <img
                  src={
                    resolvePublicAssetUrl(
                      listing.posterUrl || "/posters/kopa-nye-galaxia.svg",
                    ) ?? undefined
                  }
                  alt={listing.title}
                  className="h-16 w-24 shrink-0 rounded-xl border border-slate-200 object-cover"
                />
                <div className="min-w-0">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-[#1D4ED8]">
                    {listing.subcategory?.name || listing.category.name}
                  </p>
                  <h2 className="font-display text-lg font-bold leading-snug text-[#090F24]">
                    {listing.title}
                  </h2>
                  <p className="mt-1 flex items-center gap-1.5 text-xs text-slate-600">
                    <Calendar className="h-3.5 w-3.5 shrink-0 text-[#E2B74B]" aria-hidden="true" />
                    <span>
                      {formatIstEventDate(listing.startAt)} ·{" "}
                      {formatIstTimeRange(listing.startAt, listing.endAt)}
                    </span>
                  </p>
                  <p className="mt-0.5 flex items-center gap-1.5 text-xs text-slate-600">
                    <MapPin className="h-3.5 w-3.5 shrink-0 text-[#F97316]" aria-hidden="true" />
                    <span className="truncate">
                      {listing.venueName}
                      {listing.locality ? `, ${listing.locality}` : ""}
                    </span>
                  </p>
                </div>
              </div>

              <div className="mt-4">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Selected Passes
                </h3>

                {selectedLines.length === 0 ? (
                  <div className="mt-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
                    No active passes remain available from your selection.{" "}
                    <Link
                      href={`/events/${encodeURIComponent(listing.slug)}`}
                      className="font-semibold underline"
                    >
                      Return to event page
                    </Link>{" "}
                    to choose available passes.
                  </div>
                ) : (
                  <>
                    <ul className="mt-2 divide-y divide-slate-100">
                      {summary.lines.map((line) => (
                        <li
                          key={line.option.id}
                          className="flex items-start justify-between gap-3 py-2.5 text-sm"
                        >
                          <div>
                            <p className="font-semibold text-[#090F24]">
                              {line.quantity} × {line.option.name}
                            </p>
                            <p className="text-xs text-slate-500">
                              {formatInrFromPaise(line.option.pricePaise)} base
                              each
                            </p>
                          </div>
                          <span className="fw-tabular font-semibold text-[#090F24]">
                            {formatInrFromPaise(line.lineSubtotalPaise)}
                          </span>
                        </li>
                      ))}
                    </ul>

                    <div className="mt-3 space-y-2 border-t border-slate-200 pt-3 text-sm">
                      <div className="flex justify-between text-slate-600">
                        <span>Subtotal ({summary.totalQuantity} passes)</span>
                        <span className="fw-tabular font-medium">
                          {formatInrFromPaise(displaySubtotal)}
                        </span>
                      </div>
                      <div className="flex justify-between text-slate-600">
                        <span>Convenience Fee</span>
                        <span className="fw-tabular font-medium">
                          {formatInrFromPaise(displayFee)}
                        </span>
                      </div>
                      <div className="flex justify-between text-slate-600">
                        <span>GST (18%)</span>
                        <span className="fw-tabular font-medium">
                          {formatInrFromPaise(displayTax)}
                        </span>
                      </div>
                      <div className="flex justify-between border-t border-slate-200 pt-3 text-base font-bold text-[#090F24]">
                        <span>Total Payable (INR)</span>
                        <span className="fw-tabular text-lg">
                          {formatInrFromPaise(displayTotal)}
                        </span>
                      </div>
                    </div>

                    <p className="mt-3 text-[11px] leading-relaxed text-slate-500">
                      Authoritative prices, fees, and GST are verified on our
                      server from live database records before payment.
                    </p>
                  </>
                )}
              </div>

              <div className="mt-5 border-t border-slate-100 pt-4">
                <WhatsAppSupportButton
                  label="Need Help? WhatsApp Support"
                  message={`Hi FunWindo team, I need assistance checking out for "${listing.title}".`}
                  context={`checkout_${listing.slug}`}
                  className="inline-flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2 text-xs font-semibold text-emerald-800 transition hover:bg-emerald-100"
                />
              </div>
            </div>
          </aside>

          {/* Customer Details Form Column */}
          <section className="order-2 lg:order-1 lg:col-span-7">
            <form
              onSubmit={handleCreateOrderAndPay}
              noValidate
              className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7"
            >
              <h2 className="font-display text-xl font-bold text-[#090F24]">
                Guest &amp; Ticket Delivery Details
              </h2>
              <p className="mt-1 text-xs text-slate-600 sm:text-sm">
                Your confirmation link and QR passes will be sent to these
                details. Never encoded inside QR codes.
              </p>

              <div className="mt-5 space-y-4">
                <div>
                  <label
                    htmlFor="fw-customer-name"
                    className="block text-sm font-semibold text-[#090F24]"
                  >
                    Full Name <span className="text-rose-600">*</span>
                  </label>
                  <input
                    id="fw-customer-name"
                    name="customerName"
                    type="text"
                    autoComplete="name"
                    required
                    value={customerName}
                    onChange={(e) => {
                      setCustomerName(e.target.value);
                      if (fieldErrors.customerName) {
                        setFieldErrors((prev) => ({ ...prev, customerName: "" }));
                      }
                    }}
                    placeholder="e.g. Aarav Kulkarni"
                    className="mt-1.5 min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-[#090F24] shadow-xs transition placeholder:text-slate-400 focus:border-[#1D4ED8]"
                  />
                  {fieldErrors.customerName && (
                    <p className="mt-1 text-xs font-medium text-rose-600">
                      {fieldErrors.customerName}
                    </p>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="fw-customer-phone"
                    className="block text-sm font-semibold text-[#090F24]"
                  >
                    Indian Mobile Number (10 digits){" "}
                    <span className="text-rose-600">*</span>
                  </label>
                  <div className="mt-1.5 flex items-stretch overflow-hidden rounded-xl border border-slate-300 bg-white shadow-xs focus-within:border-[#1D4ED8]">
                    <span className="inline-flex items-center border-r border-slate-200 bg-slate-50 px-3.5 text-sm font-semibold text-slate-700">
                      +91
                    </span>
                    <input
                      id="fw-customer-phone"
                      name="customerPhone"
                      type="tel"
                      inputMode="numeric"
                      autoComplete="tel-national"
                      required
                      value={customerPhone}
                      onChange={(e) => {
                        setCustomerPhone(normalizeMobileInput(e.target.value));
                        if (fieldErrors.customerPhone) {
                          setFieldErrors((prev) => ({
                            ...prev,
                            customerPhone: "",
                          }));
                        }
                      }}
                      placeholder="98XXXXXXXX"
                      className="min-h-[44px] w-full bg-transparent px-3.5 py-2.5 text-sm text-[#090F24] placeholder:text-slate-400 focus:outline-none"
                    />
                  </div>
                  {fieldErrors.customerPhone && (
                    <p className="mt-1 text-xs font-medium text-rose-600">
                      {fieldErrors.customerPhone}
                    </p>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="fw-customer-email"
                    className="block text-sm font-semibold text-[#090F24]"
                  >
                    Email Address <span className="text-rose-600">*</span>
                  </label>
                  <input
                    id="fw-customer-email"
                    name="customerEmail"
                    type="email"
                    autoComplete="email"
                    required
                    value={customerEmail}
                    onChange={(e) => {
                      setCustomerEmail(e.target.value);
                      if (fieldErrors.customerEmail) {
                        setFieldErrors((prev) => ({
                          ...prev,
                          customerEmail: "",
                        }));
                      }
                    }}
                    placeholder="you@example.com"
                    className="mt-1.5 min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-[#090F24] shadow-xs transition placeholder:text-slate-400 focus:border-[#1D4ED8]"
                  />
                  {fieldErrors.customerEmail && (
                    <p className="mt-1 text-xs font-medium text-rose-600">
                      {fieldErrors.customerEmail}
                    </p>
                  )}
                </div>

                <label className="flex cursor-pointer items-start gap-3 rounded-2xl border border-slate-200 bg-slate-50/70 p-3.5">
                  <input
                    type="checkbox"
                    checked={customerOptInWhatsApp}
                    onChange={(e) => setCustomerOptInWhatsApp(e.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded border-slate-300 text-[#1D4ED8]"
                  />
                  <span className="text-xs leading-relaxed text-slate-700 sm:text-sm">
                    Send my confirmed QR ticket link &amp; entry reminders on{" "}
                    <strong className="text-[#090F24]">WhatsApp</strong>{" "}
                    (optional).
                  </span>
                </label>

                <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
                  <label className="flex cursor-pointer items-start gap-3">
                    <input
                      type="checkbox"
                      checked={termsAccepted}
                      onChange={(e) => {
                        setTermsAccepted(e.target.checked);
                        if (fieldErrors.termsAccepted) {
                          setFieldErrors((prev) => ({
                            ...prev,
                            termsAccepted: "",
                          }));
                        }
                      }}
                      className="mt-0.5 h-4 w-4 rounded border-slate-300 text-[#F97316]"
                    />
                    <span className="text-xs leading-relaxed text-slate-700 sm:text-sm">
                      I accept FunWindo’s{" "}
                      <button
                        type="button"
                        onClick={() => setOpenPolicyKey("TERMS")}
                        className="font-semibold text-[#1D4ED8] underline underline-offset-2 hover:text-[#090F24]"
                      >
                        Terms &amp; Conditions
                      </button>
                      ,{" "}
                      <button
                        type="button"
                        onClick={() => setOpenPolicyKey("PRIVACY")}
                        className="font-semibold text-[#1D4ED8] underline underline-offset-2 hover:text-[#090F24]"
                      >
                        Privacy Policy
                      </button>
                      , and{" "}
                      <button
                        type="button"
                        onClick={() => setOpenPolicyKey("REFUND")}
                        className="font-semibold text-[#1D4ED8] underline underline-offset-2 hover:text-[#090F24]"
                      >
                        Cancellation &amp; Refund Policy
                      </button>
                      . <span className="text-rose-600">*</span>
                    </span>
                  </label>

                  {fieldErrors.termsAccepted && (
                    <p className="mt-2 text-xs font-medium text-rose-600">
                      {fieldErrors.termsAccepted}
                    </p>
                  )}

                  {listing.policies.cancellation && (
                    <p className="mt-2.5 border-t border-slate-200 pt-2.5 text-xs text-slate-600">
                      <strong className="text-[#090F24]">Event Rule:</strong>{" "}
                      {listing.policies.cancellation}
                    </p>
                  )}
                </div>
              </div>

              <div className="mt-6">
                <button
                  type="submit"
                  disabled={submittingOrder || selectedLines.length === 0}
                  className="inline-flex min-h-[50px] w-full items-center justify-center gap-2 rounded-xl bg-[#F97316] px-6 py-3 text-base font-semibold text-white shadow-md transition hover:bg-[#EA580C] disabled:cursor-not-allowed disabled:opacity-55"
                >
                  {submittingOrder ? (
                    <>
                      <Loader2
                        className="h-4 w-4 animate-spin"
                        aria-hidden="true"
                      />
                      <span>Locking Passes &amp; Opening Payment…</span>
                    </>
                  ) : (
                    <>
                      <Lock className="h-4 w-4" aria-hidden="true" />
                      <span>
                        Proceed to Pay {formatInrFromPaise(displayTotal)}
                      </span>
                    </>
                  )}
                </button>

                <div className="mt-3 flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-xs text-slate-500">
                  <span className="inline-flex items-center gap-1">
                    <ShieldCheck
                      className="h-3.5 w-3.5 text-emerald-600"
                      aria-hidden="true"
                    />
                    <span>No card/UPI credentials stored by FunWindo</span>
                  </span>
                  <span>•</span>
                  <span>Instant QR issuance on verification</span>
                </div>
              </div>
            </form>
          </section>
        </div>
      </div>

      {/* Policy Preview Drawer Modal (keeps customer form state untouched) */}
      {openPolicyKey && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="fw-policy-modal-title"
          className="fixed inset-0 z-50 flex items-end justify-center bg-[#090F24]/70 p-0 backdrop-blur-xs sm:items-center sm:p-4"
        >
          <div className="max-h-[85vh] w-full max-w-2xl overflow-y-auto rounded-t-3xl bg-white p-6 shadow-2xl sm:rounded-3xl">
            <div className="flex items-center justify-between border-b border-slate-200 pb-4">
              <h3
                id="fw-policy-modal-title"
                className="font-display text-xl font-bold text-[#090F24]"
              >
                {activePolicy?.title || "Platform Policy"}
              </h3>
              <button
                type="button"
                onClick={() => setOpenPolicyKey(null)}
                aria-label="Close policy dialog"
                className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 text-slate-600 transition hover:bg-slate-100"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>
            <div className="mt-4">
              {activePolicy ? (
                <PolicyMarkdown markdown={activePolicy.contentMarkdown} />
              ) : (
                <p className="text-sm text-slate-600">
                  Policy content is available on our{" "}
                  <Link
                    href={`/policies/${openPolicyKey.toLowerCase()}`}
                    target="_blank"
                    className="font-semibold text-[#1D4ED8] underline"
                  >
                    dedicated policy page
                  </Link>
                  .
                </p>
              )}
            </div>
            <div className="mt-6 flex justify-end border-t border-slate-200 pt-4">
              <button
                type="button"
                onClick={() => setOpenPolicyKey(null)}
                className="inline-flex min-h-[42px] items-center justify-center rounded-xl bg-[#090F24] px-5 py-2 text-sm font-semibold text-white transition hover:bg-[#1D4ED8]"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* FunWindo Test Gateway Modal (Sandbox Mode only; zero card/CVV/PIN inputs) */}
      {sandboxModalOpen && activeOrder && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="fw-sandbox-modal-title"
          className="fixed inset-0 z-50 flex items-end justify-center bg-[#090F24]/75 p-0 backdrop-blur-sm sm:items-center sm:p-4"
        >
          <div className="w-full max-w-lg overflow-hidden rounded-t-3xl border border-slate-200 bg-white shadow-2xl sm:rounded-3xl">
            <div className="bg-[#090F24] px-6 py-5 text-white">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-[#E2B74B]/40 bg-[#1A1038] px-3 py-1 text-xs font-semibold text-[#E2B74B]">
                  <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>FunWindo Test Gateway (Sandbox Mode)</span>
                </span>
                <span className="fw-tabular inline-flex items-center gap-1 rounded-full bg-white/10 px-2.5 py-1 text-xs font-semibold text-slate-100">
                  <Clock className="h-3.5 w-3.5 text-[#E2B74B]" aria-hidden="true" />
                  <span>
                    Hold {formatCountdown(activeOrder.expiresAt, nowMs)}
                  </span>
                </span>
              </div>

              <h3
                id="fw-sandbox-modal-title"
                className="mt-3 font-display text-xl font-bold text-white"
              >
                {activeOrder.listing.title}
              </h3>
              <div className="mt-2 flex items-baseline justify-between gap-2 text-sm text-slate-300">
                <span>Ref: {activeOrder.bookingReference}</span>
                <span className="fw-tabular text-2xl font-bold text-white">
                  {formatInrFromPaise(activeOrder.amountPaise)}
                </span>
              </div>
            </div>

            <div className="p-6">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                Choose Simulated Method
              </p>
              <div className="mt-2.5 grid grid-cols-3 gap-2">
                {(
                  [
                    { id: "UPI", label: "UPI / QR", icon: Smartphone },
                    { id: "CARDS", label: "Cards", icon: CreditCard },
                    { id: "NETBANKING", label: "NetBanking", icon: Landmark },
                  ] as const
                ).map((item) => {
                  const Icon = item.icon;
                  const active = sandboxMethod === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setSandboxMethod(item.id)}
                      className={`flex min-h-[44px] flex-col items-center justify-center gap-1 rounded-xl border px-2 py-2.5 text-xs font-semibold transition ${
                        active
                          ? "border-[#1D4ED8] bg-blue-50 text-[#1D4ED8]"
                          : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                      }`}
                    >
                      <Icon className="h-4 w-4" aria-hidden="true" />
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </div>

              <div className="mt-4 rounded-2xl border border-slate-200 bg-slate-50 p-3.5 text-xs leading-relaxed text-slate-600">
                <p className="font-semibold text-[#090F24]">
                  Cryptographic HMAC Sandbox Simulation ({sandboxMethod})
                </p>
                <p className="mt-1">
                  Simulating success signs an HMAC-SHA256 payment on the server,
                  commits inventory, and issues verified QR tickets. No real
                  card or UPI credentials are requested.
                </p>
              </div>

              <div className="mt-5 space-y-2.5">
                <button
                  type="button"
                  disabled={sandboxProcessing}
                  onClick={() => void handleSandboxAction("CAPTURE")}
                  className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-5 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-emerald-700 disabled:opacity-60"
                >
                  {sandboxProcessing ? (
                    <Loader2
                      className="h-4 w-4 animate-spin"
                      aria-hidden="true"
                    />
                  ) : (
                    <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                  )}
                  <span>
                    Pay {formatInrFromPaise(activeOrder.amountPaise)} (Simulate
                    Verified Success)
                  </span>
                </button>

                <button
                  type="button"
                  disabled={sandboxProcessing}
                  onClick={() => void handleSandboxAction("FAIL")}
                  className="inline-flex min-h-[44px] w-full items-center justify-center rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-sm font-semibold text-rose-700 transition hover:bg-rose-100 disabled:opacity-60"
                >
                  Simulate Payment Failure
                </button>

                <button
                  type="button"
                  disabled={sandboxProcessing}
                  onClick={() => void handleSandboxAction("CANCEL")}
                  className="inline-flex min-h-[44px] w-full items-center justify-center rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-60"
                >
                  Cancel &amp; Release Passes
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
