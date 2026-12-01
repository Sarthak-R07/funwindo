"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Menu, X } from "lucide-react";
import { FunWindoLogo } from "@/components/brand/FunWindoLogo";
import { trackFunnelEvent } from "@/lib/analytics-client";
import {
  buildWhatsAppSupportUrl,
  type PublicCategoryNavItem,
} from "@/lib/catalog-types";

export interface SiteHeaderProps {
  categories: PublicCategoryNavItem[];
}

export function SiteHeader({ categories }: SiteHeaderProps) {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);

  const activeExtraCategories = categories.filter(
    (category) => category.slug !== "events" && category.listingCount > 0,
  );

  useEffect(() => {
    setMobileOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!mobileOpen) {
      return;
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setMobileOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [mobileOpen]);

  const navLinks = [
    { href: "/", label: "Home" },
    { href: "/new-year-pune", label: "New Year Events" },
    ...activeExtraCategories.map((cat) => ({
      href: `/categories/${cat.slug}`,
      label: cat.name,
    })),
    { href: "/about", label: "About" },
    { href: "/contact", label: "Contact" },
  ];

  const isLinkActive = (href: string): boolean => {
    if (href === "/") {
      return pathname === "/";
    }
    return pathname === href || pathname?.startsWith(`${href}/`) === true;
  };

  return (
    <header className="sticky top-0 z-30 border-b border-white/10 bg-[#090F24]/95 text-white backdrop-blur-md">
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-3 sm:px-6 lg:px-8">
        <Link
          href="/"
          aria-label="FunWindo.com Home"
          className="inline-flex shrink-0 items-center rounded-lg py-1 focus-visible:outline-none"
        >
          <span className="sm:hidden">
            <FunWindoLogo variant="light" size="sm" />
          </span>
          <span className="hidden sm:inline-flex">
            <FunWindoLogo variant="light" size="md" />
          </span>
        </Link>

        <nav
          aria-label="Primary navigation"
          className="hidden items-center gap-1 lg:flex"
        >
          {navLinks.map((item) => {
            const active = isLinkActive(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`inline-flex min-h-[40px] items-center rounded-lg px-3.5 py-2 text-sm font-medium transition ${
                  active
                    ? "bg-white/12 text-[#E2B74B]"
                    : "text-slate-200 hover:bg-white/8 hover:text-white"
                }`}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>

        <div className="flex shrink-0 items-center gap-2">
          <Link
            href="/new-year-pune"
            className="inline-flex min-h-[40px] sm:min-h-[44px] shrink-0 items-center justify-center whitespace-nowrap rounded-xl bg-[#F97316] px-3 sm:px-4 py-2 text-xs sm:text-sm font-semibold text-white shadow-sm transition hover:bg-[#EA580C]"
          >
            Book Passes
          </Link>

          <button
            type="button"
            onClick={() => setMobileOpen((prev) => !prev)}
            aria-expanded={mobileOpen}
            aria-controls="fw-mobile-navigation"
            aria-label={mobileOpen ? "Close navigation menu" : "Open navigation menu"}
            className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-white/15 bg-white/5 text-white transition hover:bg-white/12 lg:hidden"
          >
            {mobileOpen ? (
              <X className="h-5 w-5" aria-hidden="true" />
            ) : (
              <Menu className="h-5 w-5" aria-hidden="true" />
            )}
          </button>
        </div>
      </div>

      {mobileOpen && (
        <div
          id="fw-mobile-navigation"
          className="border-t border-white/10 bg-[#090F24] px-4 pb-5 pt-3 lg:hidden"
        >
          <nav aria-label="Mobile navigation" className="flex flex-col gap-1">
            {navLinks.map((item) => {
              const active = isLinkActive(item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setMobileOpen(false)}
                  className={`flex min-h-[44px] items-center rounded-xl px-3.5 py-2.5 text-sm font-medium transition ${
                    active
                      ? "bg-white/12 text-[#E2B74B]"
                      : "text-slate-200 hover:bg-white/8 hover:text-white"
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>

          <div className="mt-4 flex flex-col gap-2 border-t border-white/10 pt-4">
            <a
              href={buildWhatsAppSupportUrl()}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => {
                trackFunnelEvent("whatsapp_click", {
                  payload: { context: "mobile_nav_support" },
                });
                setMobileOpen(false);
              }}
              className="flex min-h-[44px] items-center justify-center rounded-xl border border-[#E2B74B]/40 bg-[#1A1038] px-4 py-2.5 text-sm font-medium text-[#E2B74B] transition hover:bg-[#1A1038]/80"
            >
              WhatsApp Concierge
            </a>
          </div>
        </div>
      )}
    </header>
  );
}
