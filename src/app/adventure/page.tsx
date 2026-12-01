import type { Metadata } from "next";
import {
  buildCategoryMetadata,
  CategoryCatalogView,
} from "@/components/events/CategoryCatalogView";

export const dynamic = "force-dynamic";

interface AdventurePageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export async function generateMetadata(): Promise<Metadata> {
  return buildCategoryMetadata("adventure");
}

export default async function AdventurePage({
  searchParams,
}: AdventurePageProps) {
  const resolvedSearchParams = await searchParams;
  return (
    <CategoryCatalogView
      slug="adventure"
      basePath="/adventure"
      searchParams={resolvedSearchParams}
    />
  );
}
