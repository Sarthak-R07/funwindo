import type { Metadata } from "next";
import {
  buildCategoryMetadata,
  CategoryCatalogView,
} from "@/components/events/CategoryCatalogView";

export const dynamic = "force-dynamic";

interface StaysPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export async function generateMetadata(): Promise<Metadata> {
  return buildCategoryMetadata("stays");
}

export default async function StaysPage({ searchParams }: StaysPageProps) {
  const resolvedSearchParams = await searchParams;
  return (
    <CategoryCatalogView
      slug="stays"
      basePath="/stays"
      searchParams={resolvedSearchParams}
    />
  );
}
