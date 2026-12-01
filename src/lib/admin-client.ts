import { formatInrFromPaise } from "./catalog-types";

export {
  formatInrFromPaise,
  formatIstDateTime,
  formatIstEventDate,
  formatIstEventTime,
  formatIstTimeRange,
} from "./catalog-types";

export type AdminRole =
  | "SUPER_ADMIN"
  | "EVENT_MANAGER"
  | "SUPPORT"
  | "FINANCE"
  | "GATE_STAFF";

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

export interface AdminUserSession {
  id: string;
  email: string;
  name: string;
  role: AdminRole;
  lastLoginAt?: string | null;
}

const ALL_ADMIN_PERMISSIONS: readonly AdminPermission[] = [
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
 * Client-safe mirror of ROLE_PERMISSIONS in src/lib/auth.ts.
 * Server endpoints remain the authoritative RBAC enforcement layer.
 */
export const CLIENT_ROLE_PERMISSIONS: Record<
  AdminRole,
  readonly AdminPermission[]
> = {
  SUPER_ADMIN: ALL_ADMIN_PERMISSIONS,
  EVENT_MANAGER: [
    "dashboard:view",
    "categories:manage",
    "listings:manage",
    "tickets:manage",
    "organizers:view",
    "organizers:manage",
    "bookings:view",
    "checkin:scan",
  ],
  SUPPORT: [
    "dashboard:view",
    "bookings:view",
    "bookings:resend",
    "tickets:revoke_reissue",
    "checkin:scan",
  ],
  FINANCE: [
    "dashboard:view",
    "organizers:view",
    "organizers:bank_view",
    "bookings:view",
    "payments:view",
    "refunds:execute",
    "reports:commission",
    "audit:view",
  ],
  GATE_STAFF: ["checkin:scan"],
};

export function hasClientPermission(
  role: AdminRole | undefined | null,
  permission: AdminPermission,
): boolean {
  if (!role) {
    return false;
  }
  return CLIENT_ROLE_PERMISSIONS[role]?.includes(permission) ?? false;
}

export function hasAnyClientPermission(
  role: AdminRole | undefined | null,
  permissions: readonly AdminPermission[],
): boolean {
  if (!role) {
    return false;
  }
  return permissions.some((perm) => hasClientPermission(role, perm));
}

export function getDefaultAdminRoute(role: AdminRole | undefined | null): string {
  if (role === "GATE_STAFF") {
    return "/admin/checkin";
  }
  return "/admin";
}

export function getRoleLabel(role: AdminRole): string {
  switch (role) {
    case "SUPER_ADMIN":
      return "Super Admin";
    case "EVENT_MANAGER":
      return "Event Manager";
    case "SUPPORT":
      return "Support";
    case "FINANCE":
      return "Finance";
    case "GATE_STAFF":
      return "Gate Staff";
  }
}

export function getRoleBadgeClasses(role: AdminRole): string {
  switch (role) {
    case "SUPER_ADMIN":
      return "bg-[#1A1038] text-[#E2B74B] border-[#E2B74B]/40";
    case "EVENT_MANAGER":
      return "bg-blue-50 text-blue-700 border-blue-200";
    case "SUPPORT":
      return "bg-emerald-50 text-emerald-700 border-emerald-200";
    case "FINANCE":
      return "bg-amber-50 text-amber-800 border-amber-200";
    case "GATE_STAFF":
      return "bg-orange-50 text-orange-700 border-orange-200";
  }
}

export type AdminFetchResult<T> =
  | { ok: true; status: number; data: T }
  | { ok: false; status: number; error: string; code?: string };

export async function adminFetch<T>(
  url: string,
  init?: Omit<RequestInit, "body"> & { body?: unknown },
): Promise<AdminFetchResult<T>> {
  const headers = new Headers(init?.headers);
  let body: BodyInit | undefined;

  if (init?.body !== undefined) {
    if (
      typeof init.body === "string" ||
      init.body instanceof FormData ||
      init.body instanceof Blob ||
      init.body instanceof URLSearchParams
    ) {
      body = init.body;
    } else {
      body = JSON.stringify(init.body);
      if (!headers.has("Content-Type")) {
        headers.set("Content-Type", "application/json");
      }
    }
  }

  try {
    const response = await fetch(url, {
      ...init,
      headers,
      body,
      credentials: "same-origin",
      cache: init?.cache ?? "no-store",
    });

    const contentType = response.headers.get("content-type") ?? "";
    const isJson = contentType.includes("application/json");
    const payload = isJson ? await response.json().catch(() => null) : null;

    if (!response.ok || (payload && typeof payload === "object" && payload.ok === false)) {
      const errorMessage =
        payload && typeof payload === "object" && typeof payload.error === "string"
          ? payload.error
          : `Request failed with status ${response.status}`;
      const errorCode =
        payload && typeof payload === "object" && typeof payload.code === "string"
          ? payload.code
          : undefined;
      return {
        ok: false,
        status: response.status,
        error: errorMessage,
        code: errorCode,
      };
    }

    return {
      ok: true,
      status: response.status,
      data: payload as T,
    };
  } catch (error) {
    return {
      ok: false,
      status: 0,
      error:
        error instanceof Error
          ? error.message
          : "Network error while contacting server",
    };
  }
}

export function paiseToRupeesInput(paise: number | null | undefined): string {
  if (typeof paise !== "number" || !Number.isFinite(paise)) {
    return "0";
  }
  if (paise % 100 === 0) {
    return String(paise / 100);
  }
  return (paise / 100).toFixed(2);
}

export function rupeesInputToPaise(raw: string | number): number | null {
  const numeric = typeof raw === "number" ? raw : Number.parseFloat(raw.trim());
  if (!Number.isFinite(numeric) || numeric < 0) {
    return null;
  }
  return Math.round(numeric * 100);
}

export function bpsToPercentInput(bps: number | null | undefined): string {
  if (typeof bps !== "number" || !Number.isFinite(bps)) {
    return "0";
  }
  const pct = bps / 100;
  return Number.isInteger(pct) ? String(pct) : pct.toFixed(2).replace(/0+$/, "").replace(/\.$/, "");
}

export function percentInputToBps(raw: string | number): number | null {
  const numeric = typeof raw === "number" ? raw : Number.parseFloat(raw.trim());
  if (!Number.isFinite(numeric) || numeric < 0 || numeric > 100) {
    return null;
  }
  return Math.round(numeric * 100);
}

export function formatCommissionDisplay(
  commissionType: string,
  commissionValue: number,
): string {
  if (commissionType === "FLAT_PER_TICKET") {
    return `${formatInrFromPaise(commissionValue)} / ticket`;
  }
  return `${bpsToPercentInput(commissionValue)}%`;
}

/**
 * Converts an ISO timestamp into a `YYYY-MM-DDTHH:mm` string in IST (Asia/Kolkata)
 * for `<input type="datetime-local">`.
 */
export function isoToIstDatetimeLocal(iso: string | null | undefined): string {
  if (!iso) {
    return "";
  }
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return "";
  }
  // Shift by +05:30 (330 minutes) from UTC to format IST wall-clock components
  const istMs = date.getTime() + 330 * 60 * 1000;
  const ist = new Date(istMs);
  const yyyy = ist.getUTCFullYear();
  const mm = String(ist.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(ist.getUTCDate()).padStart(2, "0");
  const hh = String(ist.getUTCHours()).padStart(2, "0");
  const min = String(ist.getUTCMinutes()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}T${hh}:${min}`;
}

/**
 * Converts a `YYYY-MM-DDTHH:mm` IST datetime-local string into a UTC ISO string.
 */
export function istDatetimeLocalToIso(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) {
    return null;
  }
  const parsed = new Date(`${trimmed}:00+05:30`);
  if (Number.isNaN(parsed.getTime())) {
    return null;
  }
  return parsed.toISOString();
}

export function slugifyValue(raw: string): string {
  return raw
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export const POSTER_PRESETS: ReadonlyArray<{ label: string; url: string }> = [
  { label: "Kopa NYE Galaxia", url: "/posters/kopa-nye-galaxia.svg" },
  { label: "Hinjawadi Skyline Rooftop", url: "/posters/hinjawadi-skyline-rooftop.svg" },
  { label: "Mulshi Mist Estate", url: "/posters/mulshi-mist-estate.svg" },
  { label: "Baner Neon Vault", url: "/posters/baner-neon-vault.svg" },
  { label: "Viman Jazz Symphony", url: "/posters/viman-jazz-symphony.svg" },
  { label: "Wakad Velvet Pulse", url: "/posters/wakad-velvet-pulse.svg" },
];
