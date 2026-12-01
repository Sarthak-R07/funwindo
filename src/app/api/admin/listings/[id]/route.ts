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

const patchListingSchema = z.object({
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .min(2)
    .max(120)
    .regex(/^[a-z0-9-]+$/)
    .optional(),
  title: z.string().trim().min(3).max(160).optional(),
  subtitle: z.string().trim().max(240).optional().nullable(),
  description: z.string().trim().min(10).max(10000).optional(),
  categoryId: z.string().trim().min(1).optional(),
  subcategoryId: z.string().trim().optional().nullable(),
  organizerId: z.string().trim().min(1).optional(),
  bookingType: z.nativeEnum(BookingType).optional(),
  status: z.nativeEnum(ListingStatus).optional(),
  isFeatured: z.boolean().optional(),
  isSample: z.boolean().optional(),
  city: z.string().trim().min(2).max(80).optional(),
  locality: z.string().trim().max(100).optional().nullable(),
  venueName: z.string().trim().min(2).max(160).optional(),
  fullAddress: z.string().trim().min(5).max(500).optional(),
  mapUrl: z.string().trim().max(500).optional().nullable(),
  latitude: z.number().min(-90).max(90).optional().nullable(),
  longitude: z.number().min(-180).max(180).optional().nullable(),
  posterUrl: z.string().trim().max(500).optional().nullable(),
  galleryUrls: z.array(z.string().trim().max(500)).optional(),
  startAt: z.string().datetime().optional().nullable(),
  endAt: z.string().datetime().optional().nullable(),
  highlights: z.array(z.string().trim().max(240)).optional(),
  rules: z.array(z.string().trim().max(400)).optional(),
  policies: z.record(z.string(), z.unknown()).optional(),
  categoryAttributes: z.record(z.string(), z.unknown()).optional(),
  commissionOverrideBps: z.number().int().min(0).max(10000).optional().nullable(),
  seoTitle: z.string().trim().max(160).optional().nullable(),
  seoDescription: z.string().trim().max(320).optional().nullable(),
  ogImageUrl: z.string().trim().max(500).optional().nullable(),
});

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    await requireAnyPermission(["listings:manage", "dashboard:view"], request);
    const { id } = await context.params;

    const listing = await prisma.listing.findUnique({
      where: { id },
      include: {
        category: true,
        subcategory: true,
        organizer: {
          select: {
            id: true,
            brandName: true,
            legalName: true,
            authorizationStatus: true,
            isActive: true,
          },
        },
        options: { orderBy: { sortOrder: "asc" } },
      },
    });

    if (!listing) {
      return NextResponse.json(
        { ok: false, code: "NOT_FOUND", error: "Listing not found" },
        { status: 404 },
      );
    }

    return NextResponse.json({
      ok: true,
      listing: {
        ...listing,
        startAt: listing.startAt?.toISOString() ?? null,
        endAt: listing.endAt?.toISOString() ?? null,
        createdAt: listing.createdAt.toISOString(),
        updatedAt: listing.updatedAt.toISOString(),
        options: listing.options.map((opt) => ({
          ...opt,
          saleStartAt: opt.saleStartAt?.toISOString() ?? null,
          saleEndAt: opt.saleEndAt?.toISOString() ?? null,
          createdAt: opt.createdAt.toISOString(),
          updatedAt: opt.updatedAt.toISOString(),
        })),
      },
    });
  } catch (error) {
    return handleApiError(error, "api/admin/listings/[id]");
  }
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const actor = await requirePermission("listings:manage", request);
    const { id } = await context.params;
    const parsedJson = await parseJsonBody(request);
    if (!parsedJson.ok) {
      return parsedJson.response;
    }

    const input = patchListingSchema.parse(parsedJson.data);
    const ipAddress = getClientIp(request);

    const updated = await prisma.$transaction(async (tx) => {
      const before = await tx.listing.findUnique({ where: { id } });
      if (!before) {
        return null;
      }

      const after = await tx.listing.update({
        where: { id },
        data: {
          slug: input.slug,
          title: input.title,
          subtitle: input.subtitle,
          description: input.description,
          categoryId: input.categoryId,
          subcategoryId: input.subcategoryId,
          organizerId: input.organizerId,
          bookingType: input.bookingType,
          status: input.status,
          isFeatured: input.isFeatured,
          isSample: input.isSample,
          city: input.city,
          locality: input.locality,
          venueName: input.venueName,
          fullAddress: input.fullAddress,
          mapUrl: input.mapUrl,
          latitude: input.latitude,
          longitude: input.longitude,
          posterUrl: input.posterUrl,
          galleryUrls:
            input.galleryUrls !== undefined
              ? (input.galleryUrls as Prisma.InputJsonValue)
              : undefined,
          startAt:
            input.startAt === undefined
              ? undefined
              : input.startAt
                ? new Date(input.startAt)
                : null,
          endAt:
            input.endAt === undefined
              ? undefined
              : input.endAt
                ? new Date(input.endAt)
                : null,
          highlights:
            input.highlights !== undefined
              ? (input.highlights as Prisma.InputJsonValue)
              : undefined,
          rules:
            input.rules !== undefined
              ? (input.rules as Prisma.InputJsonValue)
              : undefined,
          policies:
            input.policies !== undefined
              ? (input.policies as Prisma.InputJsonValue)
              : undefined,
          categoryAttributes:
            input.categoryAttributes !== undefined
              ? (input.categoryAttributes as Prisma.InputJsonValue)
              : undefined,
          commissionOverrideBps: input.commissionOverrideBps,
          seoTitle: input.seoTitle,
          seoDescription: input.seoDescription,
          ogImageUrl: input.ogImageUrl,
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
        entityId: id,
        action:
          before.status !== after.status
            ? `LISTING_STATUS_${after.status}`
            : "LISTING_UPDATED",
        beforeJson: before,
        afterJson: after,
        ipAddress,
      });

      return after;
    });

    if (!updated) {
      return NextResponse.json(
        { ok: false, code: "NOT_FOUND", error: "Listing not found" },
        { status: 404 },
      );
    }

    return NextResponse.json({
      ok: true,
      listing: {
        ...updated,
        startAt: updated.startAt?.toISOString() ?? null,
        endAt: updated.endAt?.toISOString() ?? null,
        createdAt: updated.createdAt.toISOString(),
        updatedAt: updated.updatedAt.toISOString(),
      },
    });
  } catch (error) {
    return handleApiError(error, "api/admin/listings/[id]");
  }
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const actor = await requirePermission("listings:manage", request);
    const { id } = await context.params;
    const ipAddress = getClientIp(request);

    const result = await prisma.$transaction(async (tx) => {
      const existing = await tx.listing.findUnique({
        where: { id },
        include: { _count: { select: { bookings: true } } },
      });
      if (!existing) {
        return { status: "not_found" as const };
      }
      if (existing._count.bookings > 0) {
        return { status: "has_bookings" as const };
      }

      await tx.listing.delete({ where: { id } });
      await writeAuditLog(tx, {
        actorUserId: actor.id,
        entityType: "Listing",
        entityId: id,
        action: "LISTING_DELETED",
        beforeJson: existing,
        ipAddress,
      });
      return { status: "deleted" as const };
    });

    if (result.status === "not_found") {
      return NextResponse.json(
        { ok: false, code: "NOT_FOUND", error: "Listing not found" },
        { status: 404 },
      );
    }
    if (result.status === "has_bookings") {
      return NextResponse.json(
        {
          ok: false,
          code: "LISTING_HAS_BOOKINGS",
          error: "Cannot delete a listing with existing bookings; set status to CLOSED or UNLISTED instead",
        },
        { status: 409 },
      );
    }

    return NextResponse.json({ ok: true, deletedId: id });
  } catch (error) {
    return handleApiError(error, "api/admin/listings/[id]");
  }
}
