import type { Metadata } from "next";
import {
  buildCategoryMetadata,
  CategoryCatalogView,
} from "@/components/events/CategoryCatalogView";

export const dynamic = "force-dynamic";

interface ExperiencesPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export async function generateMetadata(): Promise<Metadata> {
  return buildCategoryMetadata("experiences");
}

export default async function ExperiencesPage({
  searchParams,
}: ExperiencesPageProps) {
  const resolvedSearchParams = await searchParams;
  return (
    <CategoryCatalogView
      slug="experiences"
      basePath="/experiences"
      searchParams={resolvedSearchParams}
    />
  );
}
