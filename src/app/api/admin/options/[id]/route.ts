import { NextResponse } from "next/server";
import { z } from "zod";
import { Prisma } from "@/generated/prisma/client";
import { handleApiError, parseJsonBody } from "@/lib/api-helpers";
import { writeAuditLog } from "@/lib/audit";
import { requirePermission } from "@/lib/auth";
import prisma from "@/lib/prisma";
import { getClientIp } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

const patchOptionSchema = z.object({
  sku: z
    .string()
    .trim()
    .toUpperCase()
    .min(2)
    .max(64)
    .regex(/^[A-Z0-9_-]+$/)
    .optional(),
  name: z.string().trim().min(2).max(120).optional(),
  description: z.string().trim().max(500).optional().nullable(),
  inclusions: z.array(z.string().trim().max(240)).optional(),
  pricePaise: z.number().int().min(0).max(100_000_000).optional(),
  taxRateBps: z.number().int().min(0).max(10_000).optional(),
  feePaise: z.number().int().min(0).max(10_000_000).optional(),
  totalInventory: z.number().int().min(0).max(1_000_000).optional(),
  saleStartAt: z.string().datetime().optional().nullable(),
  saleEndAt: z.string().datetime().optional().nullable(),
  minPerOrder: z.number().int().min(1).max(50).optional(),
  maxPerOrder: z.number().int().min(1).max(50).optional(),
  validityNote: z.string().trim().max(240).optional().nullable(),
  metadata: z.record(z.string(), z.unknown()).optional(),
  isActive: z.boolean().optional(),
  sortOrder: z.number().int().min(0).max(10000).optional(),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const actor = await requirePermission("tickets:manage", request);
    const { id } = await context.params;
    const parsedJson = await parseJsonBody(request);
    if (!parsedJson.ok) {
      return parsedJson.response;
    }

    const input = patchOptionSchema.parse(parsedJson.data);
    const ipAddress = getClientIp(request);

    const outcome = await prisma.$transaction(async (tx) => {
      const before = await tx.listingOption.findUnique({ where: { id } });
      if (!before) {
        return { status: "not_found" as const };
      }

      const nextMin = input.minPerOrder ?? before.minPerOrder;
      const nextMax = input.maxPerOrder ?? before.maxPerOrder;
      if (nextMax < nextMin) {
        return {
          status: "invalid_limits" as const,
          error: "maxPerOrder must be greater than or equal to minPerOrder",
        };
      }

      if (
        input.totalInventory !== undefined &&
        input.totalInventory < before.soldCount
      ) {
        return {
          status: "inventory_below_sold" as const,
          error: `totalInventory (${input.totalInventory}) cannot be lower than already soldCount (${before.soldCount})`,
        };
      }

      const after = await tx.listingOption.update({
        where: { id },
        data: {
          sku: input.sku,
          name: input.name,
          description: input.description,
          inclusions:
            input.inclusions !== undefined
              ? (input.inclusions as Prisma.InputJsonValue)
              : undefined,
          pricePaise: input.pricePaise,
          taxRateBps: input.taxRateBps,
          feePaise: input.feePaise,
          totalInventory: input.totalInventory,
          saleStartAt:
            input.saleStartAt === undefined
              ? undefined
              : input.saleStartAt
                ? new Date(input.saleStartAt)
                : null,
          saleEndAt:
            input.saleEndAt === undefined
              ? undefined
              : input.saleEndAt
                ? new Date(input.saleEndAt)
                : null,
          minPerOrder: input.minPerOrder,
          maxPerOrder: input.maxPerOrder,
          validityNote: input.validityNote,
          metadata:
            input.metadata !== undefined
              ? (input.metadata as Prisma.InputJsonValue)
              : undefined,
          isActive: input.isActive,
          sortOrder: input.sortOrder,
        },
      });

      const changedPriceOrInv =
        before.pricePaise !== after.pricePaise ||
        before.feePaise !== after.feePaise ||
        before.taxRateBps !== after.taxRateBps ||
        before.totalInventory !== after.totalInventory;

      await writeAuditLog(tx, {
        actorUserId: actor.id,
        entityType: "ListingOption",
        entityId: id,
        action: changedPriceOrInv
          ? "OPTION_PRICE_OR_INVENTORY_UPDATED"
          : "OPTION_UPDATED",
        beforeJson: before,
        afterJson: after,
        ipAddress,
      });

      return { status: "updated" as const, option: after };
    });

    if (outcome.status === "not_found") {
      return NextResponse.json(
        { ok: false, code: "NOT_FOUND", error: "Ticket option not found" },
        { status: 404 },
      );
    }
    if (outcome.status === "invalid_limits") {
      return NextResponse.json(
        { ok: false, code: "VALIDATION_ERROR", error: outcome.error },
        { status: 400 },
      );
    }
    if (outcome.status === "inventory_below_sold") {
      return NextResponse.json(
        { ok: false, code: "INVENTORY_CONFLICT", error: outcome.error },
        { status: 409 },
      );
    }

    return NextResponse.json({
      ok: true,
      option: {
        ...outcome.option,
        saleStartAt: outcome.option.saleStartAt?.toISOString() ?? null,
        saleEndAt: outcome.option.saleEndAt?.toISOString() ?? null,
        createdAt: outcome.option.createdAt.toISOString(),
        updatedAt: outcome.option.updatedAt.toISOString(),
      },
    });
  } catch (error) {
    return handleApiError(error, "api/admin/options/[id]");
  }
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const actor = await requirePermission("tickets:manage", request);
    const { id } = await context.params;
    const ipAddress = getClientIp(request);

    const outcome = await prisma.$transaction(async (tx) => {
      const existing = await tx.listingOption.findUnique({
        where: { id },
        include: {
          _count: { select: { bookingItems: true, tickets: true } },
        },
      });
      if (!existing) {
        return { status: "not_found" as const };
      }
      if (
        existing.soldCount > 0 ||
        existing._count.bookingItems > 0 ||
        existing._count.tickets > 0
      ) {
        return { status: "in_use" as const };
      }

      await tx.listingOption.delete({ where: { id } });
      await writeAuditLog(tx, {
        actorUserId: actor.id,
        entityType: "ListingOption",
        entityId: id,
        action: "OPTION_DELETED",
        beforeJson: existing,
        ipAddress,
      });
      return { status: "deleted" as const };
    });

    if (outcome.status === "not_found") {
      return NextResponse.json(
        { ok: false, code: "NOT_FOUND", error: "Ticket option not found" },
        { status: 404 },
      );
    }
    if (outcome.status === "in_use") {
      return NextResponse.json(
        {
          ok: false,
          code: "OPTION_IN_USE",
          error: "Cannot delete ticket tier with existing bookings; set isActive=false instead",
        },
        { status: 409 },
      );
    }

    return NextResponse.json({ ok: true, deletedId: id });
  } catch (error) {
    return handleApiError(error, "api/admin/options/[id]");
  }
}
