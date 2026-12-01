import { NextResponse } from "next/server";
import { Prisma } from "@/generated/prisma/client";
import { handleApiError } from "@/lib/api-helpers";
import { requirePermission } from "@/lib/auth";
import prisma from "@/lib/prisma";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    await requirePermission("audit:view", request);

    const url = new URL(request.url);
    const params = url.searchParams;

    const entityType = params.get("entityType")?.trim();
    const entityId = params.get("entityId")?.trim();
    const actorUserId = params.get("actorUserId")?.trim();
    const action = params.get("action")?.trim();
    const limitRaw = Number.parseInt(params.get("limit") ?? "50", 10);
    const offsetRaw = Number.parseInt(params.get("offset") ?? "0", 10);
    const limit = Number.isFinite(limitRaw)
      ? Math.min(Math.max(limitRaw, 1), 200)
      : 50;
    const offset = Number.isFinite(offsetRaw) ? Math.max(offsetRaw, 0) : 0;

    const where: Prisma.AuditLogWhereInput = {};
    if (entityType) {
      where.entityType = entityType;
    }
    if (entityId) {
      where.entityId = entityId;
    }
    if (actorUserId) {
      where.actorUserId = actorUserId;
    }
    if (action) {
      where.action = { contains: action, mode: "insensitive" };
    }

    const [total, logs] = await Promise.all([
      prisma.auditLog.count({ where }),
      prisma.auditLog.findMany({
        where,
        orderBy: { createdAt: "desc" },
        take: limit,
        skip: offset,
        include: {
          actor: {
            select: {
              id: true,
              name: true,
              email: true,
              role: true,
            },
          },
        },
      }),
    ]);

    return NextResponse.json({
      ok: true,
      total,
      limit,
      offset,
      logs: logs.map((log) => ({
        ...log,
        createdAt: log.createdAt.toISOString(),
      })),
    });
  } catch (error) {
    return handleApiError(error, "api/admin/audit-logs");
  }
}
