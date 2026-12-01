import { NextResponse } from "next/server";
import { handleApiError } from "@/lib/api-helpers";
import { getSessionUser, ROLE_PERMISSIONS } from "@/lib/auth";
import prisma from "@/lib/prisma";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const sessionUser = await getSessionUser(request);
    if (!sessionUser) {
      return NextResponse.json(
        { ok: false, code: "UNAUTHORIZED", error: "Authentication required" },
        { status: 401 },
      );
    }

    const dbUser = await prisma.adminUser.findUnique({
      where: { id: sessionUser.id },
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
        isActive: true,
        lastLoginAt: true,
      },
    });

    if (!dbUser || !dbUser.isActive) {
      return NextResponse.json(
        { ok: false, code: "UNAUTHORIZED", error: "Session is no longer active" },
        { status: 401 },
      );
    }

    return NextResponse.json({
      ok: true,
      user: {
        id: dbUser.id,
        email: dbUser.email,
        name: dbUser.name,
        role: dbUser.role,
        lastLoginAt: dbUser.lastLoginAt?.toISOString() ?? null,
      },
      permissions: Array.from(ROLE_PERMISSIONS[dbUser.role]),
    });
  } catch (error) {
    return handleApiError(error, "api/admin/auth/me");
  }
}
