import { NextResponse } from "next/server";
import { z } from "zod";
import { Prisma } from "@/generated/prisma/client";
import { BookingType } from "@/generated/prisma/enums";
import { handleApiError, parseJsonBody } from "@/lib/api-helpers";
import { writeAuditLog } from "@/lib/audit";
import { requirePermission } from "@/lib/auth";
import prisma from "@/lib/prisma";
import { getClientIp } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

const attributeFieldSchema = z.object({
  key: z
    .string()
    .trim()
    .min(1)
    .max(60)
    .regex(/^[a-zA-Z][a-zA-Z0-9_]*$/),
  label: z.string().trim().min(1).max(100),
  type: z.enum(["text", "boolean", "select", "number"]),
  required: z.boolean().optional(),
  options: z.array(z.string().trim().min(1).max(80)).optional(),
});

const patchCategorySchema = z.object({
  kind: z.enum(["category", "subcategory"]).optional().default("category"),
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .min(2)
    .max(64)
    .regex(/^[a-z0-9-]+$/)
    .optional(),
  name: z.string().trim().min(2).max(100).optional(),
  description: z.string().trim().max(1000).optional().nullable(),
  icon: z.string().trim().max(80).optional().nullable(),
  bannerUrl: z.string().trim().max(300).optional().nullable(),
  defaultBookingType: z.nativeEnum(BookingType).optional(),
  attributeSchema: z.array(attributeFieldSchema).optional(),
  isActive: z.boolean().optional(),
  isFeatured: z.boolean().optional(),
  sortOrder: z.number().int().min(0).max(10000).optional(),
  seoTitle: z.string().trim().max(160).optional().nullable(),
  seoDescription: z.string().trim().max(320).optional().nullable(),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const actor = await requirePermission("categories:manage", request);
    const { id } = await context.params;
    const parsedJson = await parseJsonBody(request);
    if (!parsedJson.ok) {
      return parsedJson.response;
    }

    const input = patchCategorySchema.parse(parsedJson.data);
    const ipAddress = getClientIp(request);

    if (input.kind === "subcategory") {
      const updatedSub = await prisma.$transaction(async (tx) => {
        const before = await tx.subcategory.findUnique({ where: { id } });
        if (!before) {
          return null;
        }
        const after = await tx.subcategory.update({
          where: { id },
          data: {
            slug: input.slug,
            name: input.name,
            isActive: input.isActive,
            sortOrder: input.sortOrder,
          },
        });
        await writeAuditLog(tx, {
          actorUserId: actor.id,
          entityType: "Subcategory",
          entityId: id,
          action: "SUBCATEGORY_UPDATED",
          beforeJson: before,
          afterJson: after,
          ipAddress,
        });
        return after;
      });

      if (!updatedSub) {
        return NextResponse.json(
          { ok: false, code: "NOT_FOUND", error: "Subcategory not found" },
          { status: 404 },
        );
      }

      return NextResponse.json({
        ok: true,
        subcategory: {
          ...updatedSub,
          createdAt: updatedSub.createdAt.toISOString(),
          updatedAt: updatedSub.updatedAt.toISOString(),
        },
      });
    }

    const updated = await prisma.$transaction(async (tx) => {
      const before = await tx.category.findUnique({ where: { id } });
      if (!before) {
        return null;
      }

      const after = await tx.category.update({
        where: { id },
        data: {
          slug: input.slug,
          name: input.name,
          description: input.description,
          icon: input.icon,
          bannerUrl: input.bannerUrl,
          defaultBookingType: input.defaultBookingType,
          attributeSchema:
            input.attributeSchema !== undefined
              ? (input.attributeSchema as unknown as Prisma.InputJsonValue)
              : undefined,
          isActive: input.isActive,
          isFeatured: input.isFeatured,
          sortOrder: input.sortOrder,
          seoTitle: input.seoTitle,
          seoDescription: input.seoDescription,
        },
        include: {
          subcategories: { orderBy: { sortOrder: "asc" } },
        },
      });

      await writeAuditLog(tx, {
        actorUserId: actor.id,
        entityType: "Category",
        entityId: id,
        action: "CATEGORY_UPDATED",
        beforeJson: before,
        afterJson: after,
        ipAddress,
      });

      return after;
    });

    if (!updated) {
      return NextResponse.json(
        { ok: false, code: "NOT_FOUND", error: "Category not found" },
        { status: 404 },
      );
    }

    return NextResponse.json({
      ok: true,
      category: {
        ...updated,
        createdAt: updated.createdAt.toISOString(),
        updatedAt: updated.updatedAt.toISOString(),
        subcategories: updated.subcategories.map((sub) => ({
          ...sub,
          createdAt: sub.createdAt.toISOString(),
          updatedAt: sub.updatedAt.toISOString(),
        })),
      },
    });
  } catch (error) {
    return handleApiError(error, "api/admin/categories/[id]");
  }
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const actor = await requirePermission("categories:manage", request);
    const { id } = await context.params;
    const url = new URL(request.url);
    const kind = url.searchParams.get("kind");
    const ipAddress = getClientIp(request);

    if (kind === "subcategory") {
      const result = await prisma.$transaction(async (tx) => {
        const existing = await tx.subcategory.findUnique({
          where: { id },
          include: { _count: { select: { listings: true } } },
        });
        if (!existing) {
          return { status: "not_found" as const };
        }
        if (existing._count.listings > 0) {
          return { status: "has_listings" as const };
        }
        await tx.subcategory.delete({ where: { id } });
        await writeAuditLog(tx, {
          actorUserId: actor.id,
          entityType: "Subcategory",
          entityId: id,
          action: "SUBCATEGORY_DELETED",
          beforeJson: existing,
          ipAddress,
        });
        return { status: "deleted" as const };
      });

      if (result.status === "not_found") {
        return NextResponse.json(
          { ok: false, code: "NOT_FOUND", error: "Subcategory not found" },
          { status: 404 },
        );
      }
      if (result.status === "has_listings") {
        return NextResponse.json(
          {
            ok: false,
            code: "CATEGORY_IN_USE",
            error: "Cannot delete subcategory with linked listings; deactivate it instead",
          },
          { status: 409 },
        );
      }
      return NextResponse.json({ ok: true, deletedId: id });
    }

    const result = await prisma.$transaction(async (tx) => {
      const existing = await tx.category.findUnique({
        where: { id },
        include: { _count: { select: { listings: true } } },
      });
      if (!existing) {
        return { status: "not_found" as const };
      }
      if (existing._count.listings > 0) {
        return { status: "has_listings" as const };
      }
      await tx.category.delete({ where: { id } });
      await writeAuditLog(tx, {
        actorUserId: actor.id,
        entityType: "Category",
        entityId: id,
        action: "CATEGORY_DELETED",
        beforeJson: existing,
        ipAddress,
      });
      return { status: "deleted" as const };
    });

    if (result.status === "not_found") {
      return NextResponse.json(
        { ok: false, code: "NOT_FOUND", error: "Category not found" },
        { status: 404 },
      );
    }
    if (result.status === "has_listings") {
      return NextResponse.json(
        {
          ok: false,
          code: "CATEGORY_IN_USE",
          error: "Cannot delete category with existing listings; deactivate it instead",
        },
        { status: 409 },
      );
    }

    return NextResponse.json({ ok: true, deletedId: id });
  } catch (error) {
    return handleApiError(error, "api/admin/categories/[id]");
  }
}
