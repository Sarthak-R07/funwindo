"use client";

import type { ReactNode } from "react";
import { usePathname } from "next/navigation";
import { TrackingConsentBanner } from "@/components/analytics/TrackingConsentBanner";
import { SiteFooter } from "@/components/layout/SiteFooter";
import { SiteHeader } from "@/components/layout/SiteHeader";
import type { PublicCategoryNavItem } from "@/lib/catalog-types";

export interface SiteChromeProps {
  categories: PublicCategoryNavItem[];
  children: ReactNode;
}

export function SiteChrome({ categories, children }: SiteChromeProps) {
  const pathname = usePathname();
  const isAdminRoute = pathname?.startsWith("/admin") ?? false;

  if (isAdminRoute) {
    return <>{children}</>;
  }

  return (
    <div className="flex min-h-screen flex-col">
      <SiteHeader categories={categories} />
      <main className="flex-1">{children}</main>
      <SiteFooter categories={categories} />
      <TrackingConsentBanner />
    </div>
  );
}
