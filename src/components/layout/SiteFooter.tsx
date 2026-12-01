"use client";

import Link from "next/link";
import { Mail, MessageCircle, ShieldCheck } from "lucide-react";
import { FunWindoLogo } from "@/components/brand/FunWindoLogo";
import { trackFunnelEvent } from "@/lib/analytics-client";
import {
  buildWhatsAppSupportUrl,
  type PublicCategoryNavItem,
} from "@/lib/catalog-types";

export interface SiteFooterProps {
  categories: PublicCategoryNavItem[];
}

export function SiteFooter({ categories }: SiteFooterProps) {
  const activeExtraCategories = categories.filter(
    (category) => category.slug !== "events" && category.listingCount > 0,
  );
  const whatsappUrl = buildWhatsAppSupportUrl(
    "Hi FunWindo Concierge, I need help with New Year 2027 event passes.",
  );

  return (
    <footer className="border-t border-white/10 bg-[#090F24] text-slate-300">
      <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8 lg:py-14">
        <div className="grid gap-10 md:grid-cols-2 lg:grid-cols-4">
          <div className="space-y-4">
            <Link href="/" aria-label="FunWindo.com Home" className="inline-block">
              <FunWindoLogo variant="light" showTagline size="md" />
            </Link>
            <p className="max-w-xs text-sm leading-relaxed text-slate-300">
              Curated New Year 2027 celebrations in Pune with verified venue
              organizers, transparent INR checkout, and encrypted digital QR
              passes.
            </p>
            <div className="inline-flex items-center gap-2 rounded-full border border-[#E2B74B]/30 bg-[#1A1038]/80 px-3 py-1.5 text-xs font-medium text-[#E2B74B]">
              <ShieldCheck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Authorized Venues &amp; Verified Passes</span>
            </div>
          </div>

          <div>
            <h2 className="font-display text-base font-semibold text-white">
              Discover
            </h2>
            <ul className="mt-4 space-y-2.5 text-sm">
              <li>
                <Link href="/" className="transition hover:text-white">
                  Home
                </Link>
              </li>
              <li>
                <Link
                  href="/new-year-pune"
                  className="transition hover:text-white"
                >
                  Pune New Year 2027
                </Link>
              </li>
              <li>
                <Link href="/events" className="transition hover:text-white">
                  All Events
                </Link>
              </li>
              <li>
                <Link
                  href="/destinations/pune"
                  className="transition hover:text-white"
                >
                  Pune Celebrations
                </Link>
              </li>
              {activeExtraCategories.map((category) => (
                <li key={category.id}>
                  <Link
                    href={`/categories/${category.slug}`}
                    className="transition hover:text-white"
                  >
                    {category.name}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <h2 className="font-display text-base font-semibold text-white">
              Support &amp; Policies
            </h2>
            <ul className="mt-4 space-y-2.5 text-sm">
              <li>
                <Link href="/about" className="transition hover:text-white">
                  About
                </Link>
              </li>
              <li>
                <Link href="/contact" className="transition hover:text-white">
                  Contact
                </Link>
              </li>
              <li>
                <Link
                  href="/policies/terms"
                  className="transition hover:text-white"
                >
                  Terms &amp; Conditions
                </Link>
              </li>
              <li>
                <Link
                  href="/policies/privacy"
                  className="transition hover:text-white"
                >
                  Privacy Policy
                </Link>
              </li>
              <li>
                <Link
                  href="/policies/refund"
                  className="transition hover:text-white"
                >
                  Refund &amp; Cancellation Policy
                </Link>
              </li>
            </ul>
          </div>

          <div>
            <h2 className="font-display text-base font-semibold text-white">
              Concierge &amp; Social
            </h2>
            <div className="mt-4 space-y-3 text-sm">
              <a
                href={whatsappUrl}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() =>
                  trackFunnelEvent("whatsapp_click", {
                    payload: { context: "footer_support" },
                  })
                }
                className="flex min-h-[44px] items-center gap-2.5 rounded-xl border border-emerald-400/25 bg-emerald-500/10 px-3.5 py-2 font-medium text-emerald-300 transition hover:bg-emerald-500/20"
              >
                <MessageCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>WhatsApp Support</span>
              </a>

              <a
                href="https://www.instagram.com/funwindo/"
                target="_blank"
                rel="noopener noreferrer"
                className="flex min-h-[44px] items-center gap-2.5 rounded-xl border border-white/10 bg-white/5 px-3.5 py-2 font-medium text-slate-200 transition hover:bg-white/10 hover:text-white"
              >
                <svg
                  className="h-4 w-4 shrink-0"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <rect width="20" height="20" x="2" y="2" rx="5" ry="5" />
                  <path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z" />
                  <line x1="17.5" x2="17.51" y1="6.5" y2="6.5" />
                </svg>
                <span>@funwindo on Instagram</span>
              </a>

              <a
                href="mailto:support@funwindo.com"
                className="flex min-h-[44px] items-center gap-2.5 rounded-xl border border-white/10 bg-white/5 px-3.5 py-2 text-slate-200 transition hover:bg-white/10 hover:text-white"
              >
                <Mail className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>support@funwindo.com</span>
              </a>
            </div>
          </div>
        </div>

        <div className="mt-10 flex flex-col gap-3 border-t border-white/10 pt-6 text-xs text-slate-400 sm:flex-row sm:items-center sm:justify-between">
          <p>
            © {new Date().getFullYear()} FunWindo.com · Luxury Is Finding You.
          </p>
          <div className="flex flex-wrap items-center gap-4">
            <span>Koregaon Park, Pune · IST Support</span>
            <Link
              href="/admin"
              className="text-slate-400 underline decoration-slate-600 underline-offset-2 transition hover:text-slate-200"
            >
              Admin &amp; Gate Staff
            </Link>
          </div>
        </div>
      </div>
    </footer>
  );
}
