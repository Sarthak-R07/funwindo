import { NextResponse } from "next/server";
import { z } from "zod";
import { Prisma } from "@/generated/prisma/client";
import { BookingType, ListingStatus } from "@/generated/prisma/enums";
import {
  handleApiError,
  parseJsonBody,
  requireAnyPermission,
} from "@/lib/api-helpers";
import { writeAuditLog } from "@/lib/audit";
import { requirePermission } from "@/lib/auth";
import prisma from "@/lib/prisma";
import { getClientIp } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

const createListingSchema = z.object({
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .min(2)
    .max(120)
    .regex(/^[a-z0-9-]+$/, "Slug must contain lowercase letters, numbers, and hyphens only"),
  title: z.string().trim().min(3).max(160),
  subtitle: z.string().trim().max(240).optional().nullable(),
  description: z.string().trim().min(10).max(10000),
  categoryId: z.string().trim().min(1),
  subcategoryId: z.string().trim().optional().nullable(),
  organizerId: z.string().trim().min(1),
  bookingType: z.nativeEnum(BookingType).optional().default(BookingType.EVENT_TICKET),
  status: z.nativeEnum(ListingStatus).optional().default(ListingStatus.DRAFT),
  isFeatured: z.boolean().optional().default(false),
  isSample: z.boolean().optional().default(false),
  city: z.string().trim().min(2).max(80),
  locality: z.string().trim().max(100).optional().nullable(),
  venueName: z.string().trim().min(2).max(160),
  fullAddress: z.string().trim().min(5).max(500),
  mapUrl: z.string().trim().max(500).optional().nullable(),
  latitude: z.number().min(-90).max(90).optional().nullable(),
  longitude: z.number().min(-180).max(180).optional().nullable(),
  posterUrl: z.string().trim().max(500).optional().nullable(),
  galleryUrls: z.array(z.string().trim().max(500)).optional().default([]),
  startAt: z.string().datetime().optional().nullable(),
  endAt: z.string().datetime().optional().nullable(),
  highlights: z.array(z.string().trim().max(240)).optional().default([]),
  rules: z.array(z.string().trim().max(400)).optional().default([]),
  policies: z.record(z.string(), z.unknown()).optional().default({}),
  categoryAttributes: z.record(z.string(), z.unknown()).optional().default({}),
  commissionOverrideBps: z.number().int().min(0).max(10000).optional().nullable(),
  seoTitle: z.string().trim().max(160).optional().nullable(),
  seoDescription: z.string().trim().max(320).optional().nullable(),
  ogImageUrl: z.string().trim().max(500).optional().nullable(),
});

export async function GET(request: Request) {
  try {
    await requireAnyPermission(["listings:manage", "dashboard:view"], request);

    const url = new URL(request.url);
    const statusParam = url.searchParams.get("status")?.trim();
    const categoryId = url.searchParams.get("categoryId")?.trim();
    const organizerId = url.searchParams.get("organizerId")?.trim();
    const q = url.searchParams.get("q")?.trim();

    const where: Prisma.ListingWhereInput = {};
    if (
      statusParam &&
      Object.values(ListingStatus).includes(statusParam as ListingStatus)
    ) {
      where.status = statusParam as ListingStatus;
    }
    if (categoryId) {
      where.categoryId = categoryId;
    }
    if (organizerId) {
      where.organizerId = organizerId;
    }
    if (q) {
      where.OR = [
        { title: { contains: q, mode: "insensitive" } },
        { slug: { contains: q, mode: "insensitive" } },
        { venueName: { contains: q, mode: "insensitive" } },
        { locality: { contains: q, mode: "insensitive" } },
      ];
    }

    const listings = await prisma.listing.findMany({
      where,
      orderBy: [{ isFeatured: "desc" }, { createdAt: "desc" }],
      include: {
        category: { select: { id: true, slug: true, name: true } },
        subcategory: { select: { id: true, slug: true, name: true } },
        organizer: {
          select: {
            id: true,
            brandName: true,
            legalName: true,
            authorizationStatus: true,
          },
        },
        options: {
          orderBy: { sortOrder: "asc" },
        },
        _count: {
          select: { bookings: true },
        },
      },
    });

    return NextResponse.json({
      ok: true,
      listings: listings.map((l) => ({
        ...l,
        bookingsCount: l._count.bookings,
        startAt: l.startAt?.toISOString() ?? null,
        endAt: l.endAt?.toISOString() ?? null,
        createdAt: l.createdAt.toISOString(),
        updatedAt: l.updatedAt.toISOString(),
        options: l.options.map((opt) => ({
          ...opt,
          saleStartAt: opt.saleStartAt?.toISOString() ?? null,
          saleEndAt: opt.saleEndAt?.toISOString() ?? null,
          createdAt: opt.createdAt.toISOString(),
          updatedAt: opt.updatedAt.toISOString(),
        })),
      })),
    });
  } catch (error) {
    return handleApiError(error, "api/admin/listings");
  }
}

export async function POST(request: Request) {
  try {
    const actor = await requirePermission("listings:manage", request);
    const parsedJson = await parseJsonBody(request);
    if (!parsedJson.ok) {
      return parsedJson.response;
    }

    const input = createListingSchema.parse(parsedJson.data);
    const ipAddress = getClientIp(request);

    const listing = await prisma.$transaction(async (tx) => {
      const created = await tx.listing.create({
        data: {
          slug: input.slug,
          title: input.title,
          subtitle: input.subtitle ?? null,
          description: input.description,
          categoryId: input.categoryId,
          subcategoryId: input.subcategoryId ?? null,
          organizerId: input.organizerId,
          bookingType: input.bookingType,
          status: input.status,
          isFeatured: input.isFeatured,
          isSample: input.isSample,
          city: input.city,
          locality: input.locality ?? null,
          venueName: input.venueName,
          fullAddress: input.fullAddress,
          mapUrl: input.mapUrl ?? null,
          latitude: input.latitude ?? null,
          longitude: input.longitude ?? null,
          posterUrl: input.posterUrl ?? null,
          galleryUrls: input.galleryUrls as Prisma.InputJsonValue,
          startAt: input.startAt ? new Date(input.startAt) : null,
          endAt: input.endAt ? new Date(input.endAt) : null,
          highlights: input.highlights as Prisma.InputJsonValue,
          rules: input.rules as Prisma.InputJsonValue,
          policies: input.policies as Prisma.InputJsonValue,
          categoryAttributes: input.categoryAttributes as Prisma.InputJsonValue,
          commissionOverrideBps: input.commissionOverrideBps ?? null,
          seoTitle: input.seoTitle ?? null,
          seoDescription: input.seoDescription ?? null,
          ogImageUrl: input.ogImageUrl ?? null,
        },
        include: {
          category: { select: { id: true, slug: true, name: true } },
          subcategory: { select: { id: true, slug: true, name: true } },
          organizer: { select: { id: true, brandName: true } },
        },
      });

      await writeAuditLog(tx, {
        actorUserId: actor.id,
        entityType: "Listing",
        entityId: created.id,
        action: "LISTING_CREATED",
        afterJson: created,
        ipAddress,
      });

      return created;
    });

    return NextResponse.json(
      {
        ok: true,
        listing: {
          ...listing,
          startAt: listing.startAt?.toISOString() ?? null,
          endAt: listing.endAt?.toISOString() ?? null,
          createdAt: listing.createdAt.toISOString(),
          updatedAt: listing.updatedAt.toISOString(),
        },
      },
      { status: 201 },
    );
  } catch (error) {
    return handleApiError(error, "api/admin/listings");
  }
}
