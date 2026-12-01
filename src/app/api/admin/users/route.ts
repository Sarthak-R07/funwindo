import { NextResponse } from "next/server";
import { z } from "zod";
import { AdminRole } from "@/generated/prisma/enums";
import { handleApiError, parseJsonBody } from "@/lib/api-helpers";
import { writeAuditLog } from "@/lib/audit";
import { hashPassword, requirePermission } from "@/lib/auth";
import prisma from "@/lib/prisma";
import { getClientIp } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

const USER_SAFE_SELECT = {
  id: true,
  email: true,
  name: true,
  role: true,
  isActive: true,
  lastLoginAt: true,
  createdAt: true,
  updatedAt: true,
} as const;

const createUserSchema = z.object({
  email: z
    .string()
    .trim()
    .email("Valid email address is required")
    .max(150)
    .transform((v) => v.toLowerCase()),
  name: z.string().trim().min(2).max(120),
  password: z.string().min(8, "Password must be at least 8 characters").max(200),
  role: z.nativeEnum(AdminRole),
  isActive: z.boolean().optional().default(true),
});

const patchUserSchema = z.object({
  id: z.string().trim().min(1),
  name: z.string().trim().min(2).max(120).optional(),
  role: z.nativeEnum(AdminRole).optional(),
  isActive: z.boolean().optional(),
  password: z.string().min(8, "Password must be at least 8 characters").max(200).optional(),
});

export async function GET(request: Request) {
  try {
    await requirePermission("users:manage", request);

    const users = await prisma.adminUser.findMany({
      orderBy: [{ role: "asc" }, { createdAt: "asc" }],
      select: USER_SAFE_SELECT,
    });

    return NextResponse.json({
      ok: true,
      users: users.map((u) => ({
        ...u,
        lastLoginAt: u.lastLoginAt?.toISOString() ?? null,
        createdAt: u.createdAt.toISOString(),
        updatedAt: u.updatedAt.toISOString(),
      })),
    });
  } catch (error) {
    return handleApiError(error, "api/admin/users");
  }
}

export async function POST(request: Request) {
  try {
    const actor = await requirePermission("users:manage", request);
    const parsedJson = await parseJsonBody(request);
    if (!parsedJson.ok) {
      return parsedJson.response;
    }

    const input = createUserSchema.parse(parsedJson.data);
    const ipAddress = getClientIp(request);

    const created = await prisma.$transaction(async (tx) => {
      const user = await tx.adminUser.create({
        data: {
          email: input.email,
          name: input.name,
          passwordHash: hashPassword(input.password),
          role: input.role,
          isActive: input.isActive,
        },
        select: USER_SAFE_SELECT,
      });

      await writeAuditLog(tx, {
        actorUserId: actor.id,
        entityType: "AdminUser",
        entityId: user.id,
        action: "ADMIN_USER_CREATED",
        afterJson: user,
        ipAddress,
      });

      return user;
    });

    return NextResponse.json(
      {
        ok: true,
        user: {
          ...created,
          lastLoginAt: created.lastLoginAt?.toISOString() ?? null,
          createdAt: created.createdAt.toISOString(),
          updatedAt: created.updatedAt.toISOString(),
        },
      },
      { status: 201 },
    );
  } catch (error) {
    return handleApiError(error, "api/admin/users");
  }
}

export async function PATCH(request: Request) {
  try {
    const actor = await requirePermission("users:manage", request);
    const parsedJson = await parseJsonBody(request);
    if (!parsedJson.ok) {
      return parsedJson.response;
    }

    const input = patchUserSchema.parse(parsedJson.data);
    if (
      input.id === actor.id &&
      (input.isActive === false ||
        (input.role !== undefined && input.role !== AdminRole.SUPER_ADMIN))
    ) {
      return NextResponse.json(
        {
          ok: false,
          code: "SELF_LOCKOUT_PREVENTED",
          error: "Cannot deactivate or demote your own active Super Admin account",
        },
        { status: 409 },
      );
    }

    const ipAddress = getClientIp(request);

    const updated = await prisma.$transaction(async (tx) => {
      const before = await tx.adminUser.findUnique({
        where: { id: input.id },
        select: USER_SAFE_SELECT,
      });
      if (!before) {
        return null;
      }

      const after = await tx.adminUser.update({
        where: { id: input.id },
        data: {
          name: input.name,
          role: input.role,
          isActive: input.isActive,
          passwordHash: input.password ? hashPassword(input.password) : undefined,
        },
        select: USER_SAFE_SELECT,
      });

      await writeAuditLog(tx, {
        actorUserId: actor.id,
        entityType: "AdminUser",
        entityId: input.id,
        action: input.password
          ? "ADMIN_USER_PASSWORD_AND_PROFILE_UPDATED"
          : "ADMIN_USER_UPDATED",
        beforeJson: before,
        afterJson: {
          ...after,
          passwordReset: Boolean(input.password),
        },
        ipAddress,
      });

      return after;
    });

    if (!updated) {
      return NextResponse.json(
        { ok: false, code: "NOT_FOUND", error: "Admin user not found" },
        { status: 404 },
      );
    }

    return NextResponse.json({
      ok: true,
      user: {
        ...updated,
        lastLoginAt: updated.lastLoginAt?.toISOString() ?? null,
        createdAt: updated.createdAt.toISOString(),
        updatedAt: updated.updatedAt.toISOString(),
      },
    });
  } catch (error) {
    return handleApiError(error, "api/admin/users");
  }
}
