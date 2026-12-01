import { cache } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { EventDetailsClient } from "@/components/events/EventDetailsClient";
import {
  getPublishedListingDetailBySlug,
  getSitePoliciesByKeys,
} from "@/lib/catalog-queries";

export const dynamic = "force-dynamic";

interface EventPageProps {
  params: Promise<{ slug: string }>;
}

const getCachedPublishedListing = cache(async (slug: string) => {
  return getPublishedListingDetailBySlug(slug);
});

export async function generateMetadata({
  params,
}: EventPageProps): Promise<Metadata> {
  const { slug } = await params;
  const listing = await getCachedPublishedListing(slug);

  if (!listing) {
    return {
      title: "Event Not Found",
      robots: { index: false, follow: false },
    };
  }

  const pageTitle = `${listing.title} | Pune NYE 2027 | FunWindo`;
  const description =
    listing.seoDescription ||
    listing.subtitle ||
    listing.description.slice(0, 160);
  const ogImage = listing.ogImageUrl || listing.posterUrl || "/logo-funwindo.svg";
  const canonicalPath = `/events/${listing.slug}`;

  return {
    title: {
      absolute: pageTitle,
    },
    description,
    alternates: {
      canonical: canonicalPath,
    },
    openGraph: {
      type: "website",
      url: canonicalPath,
      title: listing.seoTitle || pageTitle,
      description,
      siteName: "FunWindo.com",
      images: [
        {
          url: ogImage,
          width: 1200,
          height: 800,
          alt: listing.title,
        },
      ],
    },
    twitter: {
      card: "summary_large_image",
      title: listing.seoTitle || pageTitle,
      description,
      images: [ogImage],
    },
  };
}

export default async function EventDetailsPage({ params }: EventPageProps) {
  const { slug } = await params;
  const [listing, policies] = await Promise.all([
    getCachedPublishedListing(slug),
    getSitePoliciesByKeys(["REFUND", "TERMS"]),
  ]);

  if (!listing) {
    notFound();
  }

  return (
    <EventDetailsClient
      listing={listing}
      refundPolicy={policies.REFUND ?? null}
      termsPolicy={policies.TERMS ?? null}
    />
  );
}
