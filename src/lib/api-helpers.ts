import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { AdminRole } from "@/generated/prisma/enums";
import {
  AuthError,
  getSessionUser,
  hasPermission,
  type AdminPermission,
  type SessionUser,
} from "./auth";
import { BookingServiceError } from "./booking-service";
import { PricingValidationError } from "./pricing";
import type { RateLimitResult } from "./rate-limit";

export function rateLimitExceededResponse(
  rateLimit: RateLimitResult,
  message = "Too many requests. Please wait a moment and try again.",
): NextResponse {
  return NextResponse.json(
    {
      ok: false,
      code: "RATE_LIMITED",
      error: message,
    },
    {
      status: 429,
      headers: {
        "Retry-After": String(rateLimit.retryAfterSeconds),
      },
    },
  );
}

export async function parseJsonBody<T = unknown>(
  request: Request,
): Promise<{ ok: true; data: T } | { ok: false; response: NextResponse }> {
  try {
    const data = (await request.json()) as T;
    return { ok: true, data };
  } catch {
    return {
      ok: false,
      response: NextResponse.json(
        {
          ok: false,
          code: "INVALID_JSON",
          error: "Request body must be valid JSON",
        },
        { status: 400 },
      ),
    };
  }
}

export function isPrismaErrorCode(error: unknown, code: string): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: unknown }).code === code
  );
}

export function handleApiError(
  error: unknown,
  contextLabel: string,
): NextResponse {
  if (error instanceof AuthError) {
    return NextResponse.json(
      {
        ok: false,
        code: error.statusCode === 401 ? "UNAUTHORIZED" : "FORBIDDEN",
        error: error.message,
      },
      { status: error.statusCode },
    );
  }

  if (error instanceof BookingServiceError) {
    return NextResponse.json(
      {
        ok: false,
        code: error.code,
        error: error.message,
        details: error.details,
      },
      { status: error.statusCode },
    );
  }

  if (error instanceof PricingValidationError) {
    return NextResponse.json(
      {
        ok: false,
        code: "PRICING_ERROR",
        error: error.message,
      },
      { status: 400 },
    );
  }

  if (error instanceof ZodError) {
    return NextResponse.json(
      {
        ok: false,
        code: "VALIDATION_ERROR",
        error: error.issues[0]?.message ?? "Validation failed",
        details: error.flatten(),
      },
      { status: 400 },
    );
  }

  if (isPrismaErrorCode(error, "P2002")) {
    return NextResponse.json(
      {
        ok: false,
        code: "DUPLICATE_RECORD",
        error: "A record with this unique identifier already exists",
      },
      { status: 409 },
    );
  }

  if (isPrismaErrorCode(error, "P2025")) {
    return NextResponse.json(
      {
        ok: false,
        code: "NOT_FOUND",
        error: "Requested record was not found",
      },
      { status: 404 },
    );
  }

  if (isPrismaErrorCode(error, "P2003")) {
    return NextResponse.json(
      {
        ok: false,
        code: "INVALID_REFERENCE",
        error: "Referenced related record does not exist",
      },
      { status: 400 },
    );
  }

  console.error(`[${contextLabel}] Unexpected API error:`, error);
  return NextResponse.json(
    {
      ok: false,
      code: "INTERNAL_ERROR",
      error: "An unexpected error occurred while processing the request",
    },
    { status: 500 },
  );
}

export function extractBookingAccessToken(
  request: Request,
  bodyToken?: string | null,
): string | null {
  const url = new URL(request.url);
  const queryToken = url.searchParams.get("token")?.trim();
  if (queryToken) {
    return queryToken;
  }

  const headerToken = request.headers.get("x-booking-token")?.trim();
  if (headerToken) {
    return headerToken;
  }

  const authHeader = request.headers.get("authorization")?.trim();
  if (authHeader && authHeader.toLowerCase().startsWith("bearer ")) {
    const bearer = authHeader.slice(7).trim();
    if (bearer) {
      return bearer;
    }
  }

  const cleanBodyToken = bodyToken?.trim();
  return cleanBodyToken || null;
}

export function maskEmail(email: string): string {
  const clean = email.trim();
  const atIndex = clean.indexOf("@");
  if (atIndex <= 1) {
    return "***";
  }
  const local = clean.slice(0, atIndex);
  const domain = clean.slice(atIndex + 1);
  return `${local[0]}${"*".repeat(Math.min(Math.max(local.length - 1, 2), 6))}@${domain}`;
}

export function maskPhone(phone: string): string {
  const digits = phone.replace(/\D/g, "");
  if (digits.length < 4) {
    return "******";
  }
  return `******${digits.slice(-4)}`;
}

export function escapeCsvCell(value: string | number | boolean | null | undefined): string {
  if (value === null || value === undefined) {
    return "";
  }
  let text = String(value);
  // Neutralize spreadsheet formula prefixes
  if (/^[=+\-@\t\r]/.test(text)) {
    text = `'${text}`;
  }
  if (/[",\r\n]/.test(text)) {
    return `"${text.replaceAll('"', '""')}"`;
  }
  return text;
}

export async function requireAnyPermission(
  permissions: readonly AdminPermission[],
  request?: Request,
): Promise<SessionUser> {
  const user = await getSessionUser(request);
  if (!user) {
    throw new AuthError("Authentication required", 401);
  }
  const allowed = permissions.some((perm) => hasPermission(user.role, perm));
  if (!allowed) {
    throw new AuthError(
      `Role ${user.role} lacks any required permission: ${permissions.join(", ")}`,
      403,
    );
  }
  return user;
}

export function redactOrganizerForRole<
  T extends { bankDetailsEncrypted?: unknown },
>(
  organizer: T,
  role: AdminRole,
): Omit<T, "bankDetailsEncrypted"> & {
  bankDetailsEncrypted: unknown;
  bankDetailsRedacted: boolean;
} {
  const canViewBank = hasPermission(role, "organizers:bank_view");
  return {
    ...organizer,
    bankDetailsEncrypted: canViewBank
      ? (organizer.bankDetailsEncrypted ?? null)
      : null,
    bankDetailsRedacted: !canViewBank,
  };
}

export function sanitizeOrganizerForAudit<
  T extends { bankDetailsEncrypted?: unknown },
>(organizer: T): Omit<T, "bankDetailsEncrypted"> & { hasBankDetails: boolean } {
  const { bankDetailsEncrypted, ...rest } = organizer;
  return {
    ...rest,
    hasBankDetails: Boolean(bankDetailsEncrypted),
  };
}
