import crypto from "node:crypto";
import { jwtVerify, SignJWT } from "jose";
import { AdminRole } from "@/generated/prisma/enums";
import { getAuthSecret, getEnv } from "./env";

export const ADMIN_SESSION_COOKIE = "fw_admin_session";
const JWT_ISSUER = "funwindo.com";
const JWT_AUDIENCE = "funwindo-admin";
const SCRYPT_KEY_LENGTH = 64;

export interface SessionUser {
  id: string;
  email: string;
  name: string;
  role: AdminRole;
}

export type AdminPermission =
  | "dashboard:view"
  | "categories:manage"
  | "listings:manage"
  | "tickets:manage"
  | "organizers:view"
  | "organizers:manage"
  | "organizers:bank_view"
  | "bookings:view"
  | "bookings:resend"
  | "tickets:revoke_reissue"
  | "payments:view"
  | "refunds:execute"
  | "reports:commission"
  | "policies:manage"
  | "users:manage"
  | "audit:view"
  | "checkin:scan";

const ALL_PERMISSIONS: readonly AdminPermission[] = [
  "dashboard:view",
  "categories:manage",
  "listings:manage",
  "tickets:manage",
  "organizers:view",
  "organizers:manage",
  "organizers:bank_view",
  "bookings:view",
  "bookings:resend",
  "tickets:revoke_reissue",
  "payments:view",
  "refunds:execute",
  "reports:commission",
  "policies:manage",
  "users:manage",
  "audit:view",
  "checkin:scan",
];

/**
 * Least-privilege RBAC matrix matching Page 10 of the FunWindo brief:
 * - SUPER_ADMIN: full unrestricted system control
 * - EVENT_MANAGER: categories, listings, ticket tiers/inventory, organizers (non-bank), bookings view, gate scan
 * - SUPPORT: booking lookup, ticket resend, audited revoke/reissue, check-in lookup
 * - FINANCE: payment logs, refunds, commission/reconciliation reports, organizer bank/payout terms
 * - GATE_STAFF: QR gate check-in scanner + manual gate lookup only
 */
export const ROLE_PERMISSIONS: Record<
  AdminRole,
  ReadonlySet<AdminPermission>
> = {
  SUPER_ADMIN: new Set<AdminPermission>(ALL_PERMISSIONS),
  EVENT_MANAGER: new Set<AdminPermission>([
    "dashboard:view",
    "categories:manage",
    "listings:manage",
    "tickets:manage",
    "organizers:view",
    "organizers:manage",
    "bookings:view",
    "checkin:scan",
  ]),
  SUPPORT: new Set<AdminPermission>([
    "dashboard:view",
    "bookings:view",
    "bookings:resend",
    "tickets:revoke_reissue",
    "checkin:scan",
  ]),
  FINANCE: new Set<AdminPermission>([
    "dashboard:view",
    "organizers:view",
    "organizers:bank_view",
    "bookings:view",
    "payments:view",
    "refunds:execute",
    "reports:commission",
    "audit:view",
  ]),
  GATE_STAFF: new Set<AdminPermission>(["checkin:scan"]),
};

export class AuthError extends Error {
  readonly statusCode: 401 | 403;

  constructor(message: string, statusCode: 401 | 403) {
    super(message);
    this.name = "AuthError";
    this.statusCode = statusCode;
  }
}

export function hashPassword(password: string): string {
  if (!password || password.length < 8) {
    throw new Error("Password must be at least 8 characters long");
  }
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto
    .scryptSync(password, salt, SCRYPT_KEY_LENGTH)
    .toString("hex");
  return `scrypt$${salt}$${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  if (!password || !storedHash) {
    return false;
  }

  const parts = storedHash.split("$");
  if (parts.length !== 3 || parts[0] !== "scrypt") {
    return false;
  }

  const [, saltHex, hashHex] = parts;
  if (!saltHex || !hashHex) {
    return false;
  }

  try {
    const expectedBuf = Buffer.from(hashHex, "hex");
    if (expectedBuf.length !== SCRYPT_KEY_LENGTH) {
      return false;
    }
    const derivedBuf = crypto.scryptSync(
      password,
      saltHex,
      SCRYPT_KEY_LENGTH,
    );
    return crypto.timingSafeEqual(derivedBuf, expectedBuf);
  } catch {
    return false;
  }
}

function getJwtSecretBytes(): Uint8Array {
  return new TextEncoder().encode(getAuthSecret());
}

export async function signAdminSessionToken(
  user: SessionUser,
  expiresIn = "12h",
): Promise<string> {
  return new SignJWT({
    email: user.email,
    name: user.name,
    role: user.role,
  })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(user.id)
    .setIssuer(JWT_ISSUER)
    .setAudience(JWT_AUDIENCE)
    .setIssuedAt()
    .setExpirationTime(expiresIn)
    .sign(getJwtSecretBytes());
}

function isValidAdminRole(value: unknown): value is AdminRole {
  return (
    typeof value === "string" &&
    Object.values(AdminRole).includes(value as AdminRole)
  );
}

export async function verifyAdminSessionToken(
  token: string,
): Promise<SessionUser | null> {
  if (!token) {
    return null;
  }

  try {
    const { payload } = await jwtVerify(token, getJwtSecretBytes(), {
      issuer: JWT_ISSUER,
      audience: JWT_AUDIENCE,
    });

    const id = payload.sub;
    const email = payload.email;
    const name = payload.name;
    const role = payload.role;

    if (
      typeof id !== "string" ||
      !id ||
      typeof email !== "string" ||
      !email ||
      typeof name !== "string" ||
      !name ||
      !isValidAdminRole(role)
    ) {
      return null;
    }

    return { id, email, name, role };
  } catch {
    return null;
  }
}

function parseCookieValue(
  cookieHeader: string | null,
  cookieName: string,
): string | null {
  if (!cookieHeader) {
    return null;
  }

  const segments = cookieHeader.split(";");
  for (const segment of segments) {
    const eqIndex = segment.indexOf("=");
    if (eqIndex === -1) {
      continue;
    }
    const name = segment.slice(0, eqIndex).trim();
    if (name === cookieName) {
      const rawVal = segment.slice(eqIndex + 1).trim();
      try {
        return decodeURIComponent(rawVal);
      } catch {
        return rawVal;
      }
    }
  }
  return null;
}

export async function getSessionUser(
  request?: Request,
): Promise<SessionUser | null> {
  let token: string | null = null;

  if (request) {
    token = parseCookieValue(
      request.headers.get("cookie"),
      ADMIN_SESSION_COOKIE,
    );
  } else {
    try {
      const { cookies } = await import("next/headers");
      const cookieStore = await cookies();
      token = cookieStore.get(ADMIN_SESSION_COOKIE)?.value ?? null;
    } catch {
      return null;
    }
  }

  if (!token) {
    return null;
  }

  return verifyAdminSessionToken(token);
}

export function hasRole(
  userRole: AdminRole,
  allowedRoles: readonly AdminRole[],
): boolean {
  return allowedRoles.includes(userRole);
}

export function hasPermission(
  userRole: AdminRole,
  permission: AdminPermission,
): boolean {
  return ROLE_PERMISSIONS[userRole]?.has(permission) ?? false;
}

export async function requireRole(
  allowedRoles: readonly AdminRole[],
  request?: Request,
): Promise<SessionUser> {
  const user = await getSessionUser(request);
  if (!user) {
    throw new AuthError("Authentication required", 401);
  }
  if (!hasRole(user.role, allowedRoles)) {
    throw new AuthError(
      `Role ${user.role} is not authorized for this action`,
      403,
    );
  }
  return user;
}

export async function requirePermission(
  permission: AdminPermission,
  request?: Request,
): Promise<SessionUser> {
  const user = await getSessionUser(request);
  if (!user) {
    throw new AuthError("Authentication required", 401);
  }
  if (!hasPermission(user.role, permission)) {
    throw new AuthError(
      `Role ${user.role} lacks required permission: ${permission}`,
      403,
    );
  }
  return user;
}

export function getAdminSessionCookieOptions(maxAgeSeconds = 60 * 60 * 12) {
  const { nodeEnv } = getEnv();
  return {
    name: ADMIN_SESSION_COOKIE,
    httpOnly: true,
    sameSite: "lax" as const,
    secure: nodeEnv === "production",
    path: "/",
    maxAge: maxAgeSeconds,
  };
}
