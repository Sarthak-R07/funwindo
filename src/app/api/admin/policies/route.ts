import { NextResponse } from "next/server";
import { z } from "zod";
import { handleApiError, parseJsonBody } from "@/lib/api-helpers";
import { writeAuditLog } from "@/lib/audit";
import { requirePermission } from "@/lib/auth";
import prisma from "@/lib/prisma";
import { getClientIp } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

const patchPolicySchema = z.object({
  key: z
    .string()
    .trim()
    .toUpperCase()
    .min(2)
    .max(40)
    .regex(/^[A-Z0-9_]+$/, "Policy key must be uppercase alphanumeric/underscore"),
  title: z.string().trim().min(2).max(200),
  contentMarkdown: z.string().trim().min(10).max(50_000),
});

export async function GET(request: Request) {
  try {
    await requirePermission("policies:manage", request);

    const policies = await prisma.sitePolicy.findMany({
      orderBy: { key: "asc" },
      include: {
        updatedBy: {
          select: { id: true, name: true, email: true },
        },
      },
    });

    return NextResponse.json({
      ok: true,
      policies: policies.map((p) => ({
        id: p.id,
        key: p.key,
        title: p.title,
        contentMarkdown: p.contentMarkdown,
        updatedBy: p.updatedBy,
        createdAt: p.createdAt.toISOString(),
        updatedAt: p.updatedAt.toISOString(),
      })),
    });
  } catch (error) {
    return handleApiError(error, "api/admin/policies");
  }
}

export async function PATCH(request: Request) {
  try {
    const actor = await requirePermission("policies:manage", request);
    const parsedJson = await parseJsonBody(request);
    if (!parsedJson.ok) {
      return parsedJson.response;
    }

    const input = patchPolicySchema.parse(parsedJson.data);
    const ipAddress = getClientIp(request);

    const updated = await prisma.$transaction(async (tx) => {
      const before = await tx.sitePolicy.findUnique({
        where: { key: input.key },
      });

      const after = await tx.sitePolicy.upsert({
        where: { key: input.key },
        create: {
          key: input.key,
          title: input.title,
          contentMarkdown: input.contentMarkdown,
          updatedByUserId: actor.id,
        },
        update: {
          title: input.title,
          contentMarkdown: input.contentMarkdown,
          updatedByUserId: actor.id,
        },
      });

      await writeAuditLog(tx, {
        actorUserId: actor.id,
        entityType: "SitePolicy",
        entityId: after.id,
        action: before ? "POLICY_UPDATED" : "POLICY_CREATED",
        beforeJson: before,
        afterJson: after,
        ipAddress,
      });

      return after;
    });

    return NextResponse.json({
      ok: true,
      policy: {
        id: updated.id,
        key: updated.key,
        title: updated.title,
        contentMarkdown: updated.contentMarkdown,
        updatedByUserId: updated.updatedByUserId,
        createdAt: updated.createdAt.toISOString(),
        updatedAt: updated.updatedAt.toISOString(),
      },
    });
  } catch (error) {
    return handleApiError(error, "api/admin/policies");
  }
}
