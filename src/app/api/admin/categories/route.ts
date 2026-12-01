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
    .regex(/^[a-zA-Z][a-zA-Z0-9_]*$/, "Attribute key must be alphanumeric/underscore"),
  label: z.string().trim().min(1).max(100),
  type: z.enum(["text", "boolean", "select", "number"]),
  required: z.boolean().optional(),
  options: z.array(z.string().trim().min(1).max(80)).optional(),
});

const createCategorySchema = z.object({
  kind: z.literal("category").optional().default("category"),
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .min(2)
    .max(64)
    .regex(/^[a-z0-9-]+$/, "Slug must contain lowercase letters, numbers, and hyphens only"),
  name: z.string().trim().min(2).max(100),
  description: z.string().trim().max(1000).optional().nullable(),
  icon: z.string().trim().max(80).optional().nullable(),
  bannerUrl: z.string().trim().max(300).optional().nullable(),
  defaultBookingType: z.nativeEnum(BookingType).optional().default(BookingType.EVENT_TICKET),
  attributeSchema: z.array(attributeFieldSchema).optional().default([]),
  isActive: z.boolean().optional().default(true),
  isFeatured: z.boolean().optional().default(false),
  sortOrder: z.number().int().min(0).max(10000).optional().default(0),
  seoTitle: z.string().trim().max(160).optional().nullable(),
  seoDescription: z.string().trim().max(320).optional().nullable(),
  subcategories: z
    .array(
      z.object({
        slug: z
          .string()
          .trim()
          .toLowerCase()
          .min(2)
          .max(64)
          .regex(/^[a-z0-9-]+$/),
        name: z.string().trim().min(2).max(100),
        isActive: z.boolean().optional().default(true),
        sortOrder: z.number().int().min(0).max(10000).optional().default(0),
      }),
    )
    .optional(),
});

const createSubcategorySchema = z.object({
  kind: z.literal("subcategory"),
  categoryId: z.string().trim().min(1),
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .min(2)
    .max(64)
    .regex(/^[a-z0-9-]+$/),
  name: z.string().trim().min(2).max(100),
  isActive: z.boolean().optional().default(true),
  sortOrder: z.number().int().min(0).max(10000).optional().default(0),
});

export async function GET(request: Request) {
  try {
    await requirePermission("categories:manage", request);

    const categories = await prisma.category.findMany({
      orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
      include: {
        subcategories: {
          orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
        },
        _count: {
          select: { listings: true },
        },
      },
    });

    return NextResponse.json({
      ok: true,
      categories: categories.map((cat) => ({
        ...cat,
        listingsCount: cat._count.listings,
        createdAt: cat.createdAt.toISOString(),
        updatedAt: cat.updatedAt.toISOString(),
        subcategories: cat.subcategories.map((sub) => ({
          ...sub,
          createdAt: sub.createdAt.toISOString(),
          updatedAt: sub.updatedAt.toISOString(),
        })),
      })),
    });
  } catch (error) {
    return handleApiError(error, "api/admin/categories");
  }
}

export async function POST(request: Request) {
  try {
    const actor = await requirePermission("categories:manage", request);
    const parsedJson = await parseJsonBody(request);
    if (!parsedJson.ok) {
      return parsedJson.response;
    }

    const ipAddress = getClientIp(request);
    const rawObj =
      typeof parsedJson.data === "object" && parsedJson.data !== null
        ? (parsedJson.data as Record<string, unknown>)
        : {};

    if (rawObj.kind === "subcategory") {
      const subInput = createSubcategorySchema.parse(rawObj);
      const subcategory = await prisma.$transaction(async (tx) => {
        const created = await tx.subcategory.create({
          data: {
            categoryId: subInput.categoryId,
            slug: subInput.slug,
            name: subInput.name,
            isActive: subInput.isActive,
            sortOrder: subInput.sortOrder,
          },
        });
        await writeAuditLog(tx, {
          actorUserId: actor.id,
          entityType: "Subcategory",
          entityId: created.id,
          action: "SUBCATEGORY_CREATED",
          afterJson: created,
          ipAddress,
        });
        return created;
      });

      return NextResponse.json(
        {
          ok: true,
          subcategory: {
            ...subcategory,
            createdAt: subcategory.createdAt.toISOString(),
            updatedAt: subcategory.updatedAt.toISOString(),
          },
        },
        { status: 201 },
      );
    }

    const input = createCategorySchema.parse(rawObj);
    const createdCategory = await prisma.$transaction(async (tx) => {
      const category = await tx.category.create({
        data: {
          slug: input.slug,
          name: input.name,
          description: input.description ?? null,
          icon: input.icon ?? null,
          bannerUrl: input.bannerUrl ?? null,
          defaultBookingType: input.defaultBookingType,
          attributeSchema: input.attributeSchema as unknown as Prisma.InputJsonValue,
          isActive: input.isActive,
          isFeatured: input.isFeatured,
          sortOrder: input.sortOrder,
          seoTitle: input.seoTitle ?? null,
          seoDescription: input.seoDescription ?? null,
          subcategories: input.subcategories?.length
            ? {
                create: input.subcategories.map((sub) => ({
                  slug: sub.slug,
                  name: sub.name,
                  isActive: sub.isActive,
                  sortOrder: sub.sortOrder,
                })),
              }
            : undefined,
        },
        include: {
          subcategories: {
            orderBy: { sortOrder: "asc" },
          },
        },
      });

      await writeAuditLog(tx, {
        actorUserId: actor.id,
        entityType: "Category",
        entityId: category.id,
        action: "CATEGORY_CREATED",
        afterJson: category,
        ipAddress,
      });

      return category;
    });

    return NextResponse.json(
      {
        ok: true,
        category: {
          ...createdCategory,
          createdAt: createdCategory.createdAt.toISOString(),
          updatedAt: createdCategory.updatedAt.toISOString(),
          subcategories: createdCategory.subcategories.map((sub) => ({
            ...sub,
            createdAt: sub.createdAt.toISOString(),
            updatedAt: sub.updatedAt.toISOString(),
          })),
        },
      },
      { status: 201 },
    );
  } catch (error) {
    return handleApiError(error, "api/admin/categories");
  }
}
