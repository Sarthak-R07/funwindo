import { NextResponse } from "next/server";
import { AuthorizationStatus, ListingStatus } from "@/generated/prisma/enums";
import {
  computeListingAvailability,
  computeOptionAvailability,
  getActiveReservedQuantities,
  releaseExpiredReservations,
} from "@/lib/availability";
import { isShowcasePreviewMode } from "@/lib/env";
import prisma from "@/lib/prisma";
import { SHOWCASE_LISTINGS } from "@/lib/showcase-data";

export const dynamic = "force-dynamic";

export async function GET(
  _request: Request,
  context: { params: Promise<{ slug: string }> },
) {
  try {
    const { slug } = await context.params;
    const cleanSlug = slug?.trim();
    if (!cleanSlug) {
      return NextResponse.json(
        { ok: false, error: "Listing slug is required" },
        { status: 400 },
      );
    }

    if (isShowcasePreviewMode()) {
      const match = SHOWCASE_LISTINGS.find((l) => l.slug === cleanSlug);
      if (!match) {
        return NextResponse.json(
          { ok: false, error: "Event listing not found" },
          { status: 404 },
        );
      }
      return NextResponse.json({ ok: true, listing: match });
    }

    const now = new Date();
    await releaseExpiredReservations(prisma, now);

    const listing = await prisma.listing.findUnique({
      where: { slug: cleanSlug },
      include: {
        category: {
          select: {
            id: true,
            slug: true,
            name: true,
            attributeSchema: true,
          },
        },
        subcategory: {
          select: { id: true, slug: true, name: true },
        },
        organizer: {
          select: {
            id: true,
            brandName: true,
            contactName: true,
            contactEmail: true,
            contactPhone: true,
            authorizationStatus: true,
            isActive: true,
          },
        },
        options: {
          where: { isActive: true },
          orderBy: { sortOrder: "asc" },
        },
      },
    });

    if (
      !listing ||
      listing.status === ListingStatus.DRAFT ||
      !listing.organizer.isActive ||
      listing.organizer.authorizationStatus !== AuthorizationStatus.AUTHORIZED
    ) {
      return NextResponse.json(
        { ok: false, error: "Event listing not found" },
        { status: 404 },
      );
    }

    const optionIds = listing.options.map((opt) => opt.id);
    const activeReservedMap = await getActiveReservedQuantities(
      prisma,
      optionIds,
      now,
    );

    const optionViews = listing.options.map((option) => {
      const activeReserved = activeReservedMap.get(option.id) ?? 0;
      const availability = computeOptionAvailability(
        option,
        activeReserved,
        now,
      );
      return {
        id: option.id,
        sku: option.sku,
        name: option.name,
        description: option.description,
        inclusions: option.inclusions,
        pricePaise: option.pricePaise,
        taxRateBps: option.taxRateBps,
        feePaise: option.feePaise,
        minPerOrder: option.minPerOrder,
        maxPerOrder: option.maxPerOrder,
        validityNote: option.validityNote,
        metadata: option.metadata,
        saleStartAt: option.saleStartAt?.toISOString() ?? null,
        saleEndAt: option.saleEndAt?.toISOString() ?? null,
        availability,
      };
    });

    const listingAvailability = computeListingAvailability(
      listing,
      optionViews.map((ov) => ov.availability),
      now,
    );

    return NextResponse.json({
      ok: true,
      listing: {
        id: listing.id,
        slug: listing.slug,
        title: listing.title,
        subtitle: listing.subtitle,
        description: listing.description,
        bookingType: listing.bookingType,
        status: listing.status,
        isFeatured: listing.isFeatured,
        isSample: listing.isSample,
        city: listing.city,
        locality: listing.locality,
        venueName: listing.venueName,
        fullAddress: listing.fullAddress,
        mapUrl: listing.mapUrl,
        latitude: listing.latitude,
        longitude: listing.longitude,
        posterUrl: listing.posterUrl,
        galleryUrls: listing.galleryUrls,
        startAt: listing.startAt?.toISOString() ?? null,
        endAt: listing.endAt?.toISOString() ?? null,
        highlights: listing.highlights,
        rules: listing.rules,
        policies: listing.policies,
        categoryAttributes: listing.categoryAttributes,
        seoTitle: listing.seoTitle,
        seoDescription: listing.seoDescription,
        ogImageUrl: listing.ogImageUrl,
        category: listing.category,
        subcategory: listing.subcategory,
        organizer: {
          id: listing.organizer.id,
          brandName: listing.organizer.brandName,
          contactName: listing.organizer.contactName,
          contactEmail: listing.organizer.contactEmail,
          contactPhone: listing.organizer.contactPhone,
          authorizationStatus: listing.organizer.authorizationStatus,
        },
        availabilityLabel: listingAvailability.availabilityLabel,
        canPurchase: listingAvailability.canPurchase,
        startingPricePaise: listingAvailability.startingPricePaise,
        totalRemainingInventory: listingAvailability.totalRemainingInventory,
        options: optionViews,
      },
    });
  } catch (error) {
    console.error("[api/listings/[slug]] Error fetching listing:", error);
    return NextResponse.json(
      { ok: false, error: "Unable to load event details" },
      { status: 500 },
    );
  }
}
