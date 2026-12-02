import { NextResponse } from "next/server";
import { Prisma } from "@/generated/prisma/client";
import { AuthorizationStatus, ListingStatus } from "@/generated/prisma/enums";
import {
  computeListingAvailability,
  computeOptionAvailability,
  getActiveReservedQuantities,
  releaseExpiredReservations,
} from "@/lib/availability";
import { isShowcasePreviewMode } from "@/lib/env";
import prisma from "@/lib/prisma";
import { filterShowcaseListings } from "@/lib/showcase-data";

export const dynamic = "force-dynamic";

function parsePricePaiseParam(
  rawPaise: string | null,
  rawRupees: string | null,
): number | null {
  if (rawPaise) {
    const val = Number.parseInt(rawPaise, 10);
    return Number.isFinite(val) && val >= 0 ? val : null;
  }
  if (rawRupees) {
    const val = Number.parseFloat(rawRupees);
    return Number.isFinite(val) && val >= 0 ? Math.round(val * 100) : null;
  }
  return null;
}

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const params = url.searchParams;

    const city = params.get("city")?.trim() || null;
    const locality = params.get("locality")?.trim() || null;
    const categorySlug = params.get("category")?.trim() || null;
    const subcategorySlug = params.get("subcategory")?.trim() || null;
    const ticketTypeFilter = params.get("ticketType")?.trim().toLowerCase() || null;
    const minPricePaise = parsePricePaiseParam(
      params.get("minPricePaise"),
      params.get("minPrice"),
    );
    const maxPricePaise = parsePricePaiseParam(
      params.get("maxPricePaise"),
      params.get("maxPrice"),
    );
    const dateFilter = params.get("date")?.trim() || null;
    const featuredParam = params.get("featured")?.trim().toLowerCase();
    const q = params.get("q")?.trim() || null;
    const sort = params.get("sort")?.trim() || "recommended";

    if (isShowcasePreviewMode()) {
      const showcase = filterShowcaseListings({
        city,
        locality,
        categorySlug,
        subcategorySlug,
        ticketType: ticketTypeFilter,
        minPricePaise,
        maxPricePaise,
        date: dateFilter,
        featured: featuredParam === "true",
        q,
        sort,
      });
      return NextResponse.json({
        ok: true,
        listings: showcase.listings,
        categories: showcase.categories,
        facets: showcase.facets,
      });
    }

    const now = new Date();
    await releaseExpiredReservations(prisma, now);

    const where: Prisma.ListingWhereInput = {
      status: ListingStatus.PUBLISHED,
      category: {
        isActive: true,
        ...(categorySlug ? { slug: categorySlug } : {}),
      },
      organizer: {
        isActive: true,
        authorizationStatus: AuthorizationStatus.AUTHORIZED,
      },
    };

    if (city) {
      where.city = { equals: city, mode: "insensitive" };
    }
    if (locality) {
      where.locality = { equals: locality, mode: "insensitive" };
    }
    if (subcategorySlug) {
      where.subcategory = {
        slug: subcategorySlug,
        isActive: true,
      };
    }
    if (featuredParam === "true") {
      where.isFeatured = true;
    }
    if (q) {
      where.OR = [
        { title: { contains: q, mode: "insensitive" } },
        { subtitle: { contains: q, mode: "insensitive" } },
        { venueName: { contains: q, mode: "insensitive" } },
        { locality: { contains: q, mode: "insensitive" } },
        { description: { contains: q, mode: "insensitive" } },
      ];
    }
    if (dateFilter && /^\d{4}-\d{2}-\d{2}$/.test(dateFilter)) {
      const dayStart = new Date(`${dateFilter}T00:00:00+05:30`);
      const dayEnd = new Date(`${dateFilter}T23:59:59.999+05:30`);
      if (!Number.isNaN(dayStart.getTime()) && !Number.isNaN(dayEnd.getTime())) {
        where.startAt = {
          gte: dayStart,
          lte: dayEnd,
        };
      }
    }

    const [categories, rawListings] = await Promise.all([
      prisma.category.findMany({
        where: { isActive: true },
        orderBy: { sortOrder: "asc" },
        include: {
          subcategories: {
            where: { isActive: true },
            orderBy: { sortOrder: "asc" },
          },
        },
      }),
      prisma.listing.findMany({
        where,
        orderBy: [{ isFeatured: "desc" }, { createdAt: "desc" }],
        include: {
          category: {
            select: { id: true, slug: true, name: true },
          },
          subcategory: {
            select: { id: true, slug: true, name: true },
          },
          organizer: {
            select: {
              id: true,
              brandName: true,
              authorizationStatus: true,
            },
          },
          options: {
            where: { isActive: true },
            orderBy: { sortOrder: "asc" },
          },
        },
      }),
    ]);

    const allOptionIds = rawListings.flatMap((listing) =>
      listing.options.map((opt) => opt.id),
    );
    const activeReservedMap = await getActiveReservedQuantities(
      prisma,
      allOptionIds,
      now,
    );

    const enrichedListings = rawListings
      .map((listing) => {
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

        return {
          id: listing.id,
          slug: listing.slug,
          title: listing.title,
          subtitle: listing.subtitle,
          bookingType: listing.bookingType,
          isFeatured: listing.isFeatured,
          isSample: listing.isSample,
          city: listing.city,
          locality: listing.locality,
          venueName: listing.venueName,
          posterUrl: listing.posterUrl,
          startAt: listing.startAt?.toISOString() ?? null,
          endAt: listing.endAt?.toISOString() ?? null,
          category: listing.category,
          subcategory: listing.subcategory,
          organizer: {
            id: listing.organizer.id,
            brandName: listing.organizer.brandName,
            authorizationStatus: listing.organizer.authorizationStatus,
          },
          availabilityLabel: listingAvailability.availabilityLabel,
          canPurchase: listingAvailability.canPurchase,
          startingPricePaise: listingAvailability.startingPricePaise,
          totalRemainingInventory: listingAvailability.totalRemainingInventory,
          createdAt: listing.createdAt.toISOString(),
          options: optionViews,
        };
      })
      .filter((listing) => {
        if (ticketTypeFilter) {
          const matchesTier = listing.options.some((opt) =>
            opt.name.toLowerCase().includes(ticketTypeFilter),
          );
          if (!matchesTier) {
            return false;
          }
        }
        if (minPricePaise !== null) {
          if (
            listing.startingPricePaise === null ||
            listing.startingPricePaise < minPricePaise
          ) {
            return false;
          }
        }
        if (maxPricePaise !== null) {
          if (
            listing.startingPricePaise === null ||
            listing.startingPricePaise > maxPricePaise
          ) {
            return false;
          }
        }
        return true;
      });

    enrichedListings.sort((a, b) => {
      if (sort === "price_asc") {
        return (
          (a.startingPricePaise ?? Number.MAX_SAFE_INTEGER) -
          (b.startingPricePaise ?? Number.MAX_SAFE_INTEGER)
        );
      }
      if (sort === "price_desc") {
        return (b.startingPricePaise ?? 0) - (a.startingPricePaise ?? 0);
      }
      if (sort === "newest") {
        return (
          new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
        );
      }
      if (sort === "date_asc") {
        const aTime = a.startAt
          ? new Date(a.startAt).getTime()
          : Number.MAX_SAFE_INTEGER;
        const bTime = b.startAt
          ? new Date(b.startAt).getTime()
          : Number.MAX_SAFE_INTEGER;
        return aTime - bTime;
      }
      // Recommended: featured first, open bookings before sold out, then lowest price
      if (a.isFeatured !== b.isFeatured) {
        return a.isFeatured ? -1 : 1;
      }
      if (a.canPurchase !== b.canPurchase) {
        return a.canPurchase ? -1 : 1;
      }
      return (
        (a.startingPricePaise ?? Number.MAX_SAFE_INTEGER) -
        (b.startingPricePaise ?? Number.MAX_SAFE_INTEGER)
      );
    });

    const cities = Array.from(
      new Set(enrichedListings.map((l) => l.city).filter(Boolean)),
    ).sort();
    const localities = Array.from(
      new Set(
        enrichedListings
          .map((l) => l.locality)
          .filter((loc): loc is string => Boolean(loc)),
      ),
    ).sort();
    const ticketTypes = Array.from(
      new Set(
        enrichedListings.flatMap((l) => l.options.map((o) => o.name)),
      ),
    );

    return NextResponse.json({
      ok: true,
      listings: enrichedListings,
      categories,
      facets: {
        cities,
        localities,
        ticketTypes,
      },
    });
  } catch (error) {
    console.error("[api/listings] Error fetching listings:", error);
    return NextResponse.json(
      { ok: false, error: "Unable to load event listings" },
      { status: 500 },
    );
  }
}
