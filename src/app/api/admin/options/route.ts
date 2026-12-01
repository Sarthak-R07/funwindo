import { NextResponse } from "next/server";
import { z } from "zod";
import { Prisma } from "@/generated/prisma/client";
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

const createOptionSchema = z
  .object({
    listingId: z.string().trim().min(1),
    sku: z
      .string()
      .trim()
      .toUpperCase()
      .min(2)
      .max(64)
      .regex(/^[A-Z0-9_-]+$/, "SKU must be uppercase alphanumeric, dashes, or underscores"),
    name: z.string().trim().min(2).max(120),
    description: z.string().trim().max(500).optional().nullable(),
    inclusions: z.array(z.string().trim().max(240)).optional().default([]),
    pricePaise: z.number().int().min(0).max(100_000_000),
    taxRateBps: z.number().int().min(0).max(10_000).optional().default(1800),
    feePaise: z.number().int().min(0).max(10_000_000).optional().default(0),
    totalInventory: z.number().int().min(0).max(1_000_000),
    saleStartAt: z.string().datetime().optional().nullable(),
    saleEndAt: z.string().datetime().optional().nullable(),
    minPerOrder: z.number().int().min(1).max(50).optional().default(1),
    maxPerOrder: z.number().int().min(1).max(50).optional().default(10),
    validityNote: z.string().trim().max(240).optional().nullable(),
    metadata: z.record(z.string(), z.unknown()).optional().default({}),
    isActive: z.boolean().optional().default(true),
    sortOrder: z.number().int().min(0).max(10000).optional().default(0),
  })
  .refine((val) => val.maxPerOrder >= val.minPerOrder, {
    message: "maxPerOrder must be greater than or equal to minPerOrder",
  });

export async function GET(request: Request) {
  try {
    await requireAnyPermission(
      ["tickets:manage", "listings:manage", "dashboard:view"],
      request,
    );

    const url = new URL(request.url);
    const listingId = url.searchParams.get("listingId")?.trim();

    const options = await prisma.listingOption.findMany({
      where: listingId ? { listingId } : undefined,
      orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
      include: {
        listing: { select: { id: true, slug: true, title: true } },
      },
    });

    return NextResponse.json({
      ok: true,
      options: options.map((opt) => ({
        ...opt,
        saleStartAt: opt.saleStartAt?.toISOString() ?? null,
        saleEndAt: opt.saleEndAt?.toISOString() ?? null,
        createdAt: opt.createdAt.toISOString(),
        updatedAt: opt.updatedAt.toISOString(),
      })),
    });
  } catch (error) {
    return handleApiError(error, "api/admin/options");
  }
}

export async function POST(request: Request) {
  try {
    const actor = await requirePermission("tickets:manage", request);
    const parsedJson = await parseJsonBody(request);
    if (!parsedJson.ok) {
      return parsedJson.response;
    }

    const input = createOptionSchema.parse(parsedJson.data);
    const ipAddress = getClientIp(request);

    const option = await prisma.$transaction(async (tx) => {
      const created = await tx.listingOption.create({
        data: {
          listingId: input.listingId,
          sku: input.sku,
          name: input.name,
          description: input.description ?? null,
          inclusions: input.inclusions as Prisma.InputJsonValue,
          pricePaise: input.pricePaise,
          taxRateBps: input.taxRateBps,
          feePaise: input.feePaise,
          totalInventory: input.totalInventory,
          soldCount: 0,
          saleStartAt: input.saleStartAt ? new Date(input.saleStartAt) : null,
          saleEndAt: input.saleEndAt ? new Date(input.saleEndAt) : null,
          minPerOrder: input.minPerOrder,
          maxPerOrder: input.maxPerOrder,
          validityNote: input.validityNote ?? null,
          metadata: input.metadata as Prisma.InputJsonValue,
          isActive: input.isActive,
          sortOrder: input.sortOrder,
        },
      });

      await writeAuditLog(tx, {
        actorUserId: actor.id,
        entityType: "ListingOption",
        entityId: created.id,
        action: "OPTION_CREATED",
        afterJson: created,
        ipAddress,
      });

      return created;
    });

    return NextResponse.json(
      {
        ok: true,
        option: {
          ...option,
          saleStartAt: option.saleStartAt?.toISOString() ?? null,
          saleEndAt: option.saleEndAt?.toISOString() ?? null,
          createdAt: option.createdAt.toISOString(),
          updatedAt: option.updatedAt.toISOString(),
        },
      },
      { status: 201 },
    );
  } catch (error) {
    return handleApiError(error, "api/admin/options");
  }
}
