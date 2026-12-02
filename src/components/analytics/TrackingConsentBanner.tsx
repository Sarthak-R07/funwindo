"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import Script from "next/script";
import { ShieldCheck, X } from "lucide-react";
import {
  captureUtmAttribution,
  getTrackingConsent,
  setTrackingConsent,
  trackFunnelEvent,
  type TrackingConsentChoice,
} from "@/lib/analytics-client";

const GA_ID = process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID?.trim() || "";
const META_PIXEL_ID = process.env.NEXT_PUBLIC_META_PIXEL_ID?.trim() || "";

export function TrackingConsentBanner() {
  const pathname = usePathname();
  const [mounted, setMounted] = useState(false);
  const [consent, setConsent] = useState<TrackingConsentChoice | null>(null);

  useEffect(() => {
    setMounted(true);
    setConsent(getTrackingConsent());

    const handleConsentChange = (event: Event) => {
      const customEvent = event as CustomEvent<TrackingConsentChoice>;
      if (customEvent.detail === "granted" || customEvent.detail === "essential") {
        setConsent(customEvent.detail);
      }
    };

    window.addEventListener("fw:tracking-consent-changed", handleConsentChange);
    return () => {
      window.removeEventListener(
        "fw:tracking-consent-changed",
        handleConsentChange,
      );
    };
  }, []);

  useEffect(() => {
    if (!pathname || pathname.startsWith("/admin")) {
      return;
    }
    captureUtmAttribution();
    trackFunnelEvent("page_view", {
      payload: { path: pathname },
    });
  }, [pathname]);

  if (pathname?.startsWith("/admin")) {
    return null;
  }

  const handleChoose = (choice: TrackingConsentChoice) => {
    setTrackingConsent(choice);
    setConsent(choice);
  };

  return (
    <>
      {consent === "granted" && GA_ID && (
        <>
          <Script
            src={`https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(GA_ID)}`}
            strategy="afterInteractive"
          />
          <Script id="fw-ga4-init" strategy="afterInteractive">
            {`window.dataLayer = window.dataLayer || []; function gtag(){dataLayer.push(arguments);} window.gtag = gtag; gtag('js', new Date()); gtag('config', '${GA_ID}');`}
          </Script>
        </>
      )}

      {consent === "granted" && META_PIXEL_ID && (
        <Script id="fw-meta-pixel-init" strategy="afterInteractive">
          {`!function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';n.queue=[];t=b.createElement(e);t.async=!0;t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}(window,document,'script','https://connect.facebook.net/en_US/fbevents.js');fbq('init','${META_PIXEL_ID}');fbq('track','PageView');`}
        </Script>
      )}

      {mounted && consent === null && Boolean(GA_ID || META_PIXEL_ID) && (
        <aside
          aria-label="Privacy and analytics preferences"
          className={`fixed inset-x-0 z-40 mx-auto max-w-4xl px-3 sm:px-4 ${
            pathname?.startsWith("/events/")
              ? "bottom-24 lg:bottom-5"
              : "bottom-3 sm:bottom-5"
          }`}
        >
          <div className="flex flex-col gap-3 rounded-2xl border border-white/15 bg-[#090F24]/95 p-4 text-slate-100 shadow-2xl backdrop-blur-md sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3">
              <ShieldCheck
                className="mt-0.5 h-5 w-5 shrink-0 text-[#E2B74B]"
                aria-hidden="true"
              />
              <div className="text-xs leading-relaxed text-slate-200 sm:text-sm">
                <p className="font-medium text-white">
                  Privacy-first booking analytics
                </p>
                <p className="mt-0.5 text-slate-300">
                  We use essential session storage for ticket reservations and
                  optional campaign analytics to improve discovery. Review our{" "}
                  <Link
                    href="/policies/privacy"
                    className="underline decoration-[#E2B74B]/70 underline-offset-2 hover:text-white"
                  >
                    Privacy Policy
                  </Link>
                  .
                </p>
              </div>
            </div>

            <div className="flex shrink-0 flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => handleChoose("essential")}
                className="inline-flex min-h-[40px] items-center justify-center rounded-xl border border-white/20 bg-white/5 px-3.5 py-2 text-xs font-semibold text-slate-100 transition hover:bg-white/15"
              >
                Essential Only
              </button>
              <button
                type="button"
                onClick={() => handleChoose("granted")}
                className="inline-flex min-h-[40px] items-center justify-center rounded-xl bg-[#F97316] px-4 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-[#EA580C]"
              >
                Accept
              </button>
              <button
                type="button"
                onClick={() => handleChoose("essential")}
                aria-label="Dismiss analytics notice using essential mode only"
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-slate-400 transition hover:bg-white/10 hover:text-white sm:hidden"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </div>
        </aside>
      )}
    </>
  );
}
