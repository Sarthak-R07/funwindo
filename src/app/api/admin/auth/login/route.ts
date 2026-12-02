import { NextResponse } from "next/server";
import { z } from "zod";
import {
  handleApiError,
  parseJsonBody,
  rateLimitExceededResponse,
} from "@/lib/api-helpers";
import { writeAuditLog } from "@/lib/audit";
import {
  getAdminSessionCookieOptions,
  ROLE_PERMISSIONS,
  signAdminSessionToken,
  verifyPassword,
} from "@/lib/auth";
import { isShowcasePreviewMode } from "@/lib/env";
import prisma from "@/lib/prisma";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

const loginSchema = z.object({
  email: z.string().trim().email("Enter a valid email address").max(150),
  password: z.string().min(1, "Password is required").max(200),
});

export async function POST(request: Request) {
  const ip = getClientIp(request);
  const ipLimit = checkRateLimit({
    key: `admin_login_ip:${ip}`,
    limit: 20,
    windowMs: 60_000,
  });
  if (!ipLimit.allowed) {
    return rateLimitExceededResponse(
      ipLimit,
      "Too many login attempts. Please wait a minute.",
    );
  }

  const parsedJson = await parseJsonBody(request);
  if (!parsedJson.ok) {
    return parsedJson.response;
  }

  try {
    if (isShowcasePreviewMode()) {
      return NextResponse.json(
        {
          ok: false,
          code: "PREVIEW_MODE",
          error:
            "Admin Console sign-in is paused in showcase preview mode. Connect PostgreSQL DATABASE_URL and AUTH_SECRET to enable staff login.",
        },
        { status: 503 },
      );
    }

    const { email, password } = loginSchema.parse(parsedJson.data);
    const normalizedEmail = email.toLowerCase();

    const accountLimit = checkRateLimit({
      key: `admin_login_acct:${ip}:${normalizedEmail}`,
      limit: 10,
      windowMs: 60_000,
    });
    if (!accountLimit.allowed) {
      return rateLimitExceededResponse(
        accountLimit,
        "Too many failed attempts for this account. Please wait a minute.",
      );
    }

    const user = await prisma.adminUser.findUnique({
      where: { email: normalizedEmail },
    });

    if (!user || !user.isActive || !verifyPassword(password, user.passwordHash)) {
      return NextResponse.json(
        {
          ok: false,
          code: "INVALID_CREDENTIALS",
          error: "Invalid email or password",
        },
        { status: 401 },
      );
    }

    const sessionUser = {
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
    };

    const token = await signAdminSessionToken(sessionUser);

    await prisma.adminUser.update({
      where: { id: user.id },
      data: { lastLoginAt: new Date() },
    });

    await writeAuditLog(prisma, {
      actorUserId: user.id,
      entityType: "AdminUser",
      entityId: user.id,
      action: "ADMIN_LOGIN",
      afterJson: { email: user.email, role: user.role },
      ipAddress: ip,
    });

    const cookieOptions = getAdminSessionCookieOptions();
    const response = NextResponse.json({
      ok: true,
      user: sessionUser,
      permissions: Array.from(ROLE_PERMISSIONS[user.role]),
    });

    response.cookies.set(cookieOptions.name, token, {
      httpOnly: cookieOptions.httpOnly,
      sameSite: cookieOptions.sameSite,
      secure: cookieOptions.secure,
      path: cookieOptions.path,
      maxAge: cookieOptions.maxAge,
    });

    return response;
  } catch (error) {
    return handleApiError(error, "api/admin/auth/login");
  }
}
