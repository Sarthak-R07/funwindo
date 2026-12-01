import type { Metadata } from "next";
import {
  buildCategoryMetadata,
  CategoryCatalogView,
} from "@/components/events/CategoryCatalogView";

export const dynamic = "force-dynamic";

interface CategoryPageProps {
  params: Promise<{ slug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export async function generateMetadata({
  params,
}: CategoryPageProps): Promise<Metadata> {
  const { slug } = await params;
  return buildCategoryMetadata(slug);
}

export default async function CategorySlugPage({
  params,
  searchParams,
}: CategoryPageProps) {
  const [{ slug }, resolvedSearchParams] = await Promise.all([
    params,
    searchParams,
  ]);
  return (
    <CategoryCatalogView
      slug={slug}
      basePath={`/categories/${encodeURIComponent(slug)}`}
      searchParams={resolvedSearchParams}
    />
  );
}
