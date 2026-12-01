import { Prisma } from "@/generated/prisma/client";

export type AuditDbClient = Pick<Prisma.TransactionClient, "auditLog">;

export interface WriteAuditLogParams {
  actorUserId?: string | null;
  entityType: string;
  entityId: string;
  action: string;
  beforeJson?: unknown;
  afterJson?: unknown;
  ipAddress?: string | null;
}

const REDACTED_KEYS = new Set([
  "password",
  "passwordHash",
  "secret",
  "razorpayKeySecret",
  "razorpayWebhookSecret",
  "accessToken",
  "signedToken",
]);

function sanitizeAuditValue(value: unknown): unknown {
  if (value === null || value === undefined) {
    return undefined;
  }
  if (value instanceof Date) {
    return value.toISOString();
  }
  if (typeof value === "bigint") {
    return value.toString();
  }
  if (Array.isArray(value)) {
    return value.map((item) => sanitizeAuditValue(item) ?? null);
  }
  if (typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (REDACTED_KEYS.has(k) || v === undefined) {
        continue;
      }
      const sanitized = sanitizeAuditValue(v);
      if (sanitized !== undefined) {
        out[k] = sanitized;
      }
    }
    return out;
  }
  return value;
}

function toInputJson(
  value: unknown,
): Prisma.InputJsonValue | Prisma.NullableJsonNullValueInput | undefined {
  if (value === undefined) {
    return undefined;
  }
  if (value === null) {
    return Prisma.JsonNull;
  }
  const sanitized = sanitizeAuditValue(value);
  if (sanitized === undefined) {
    return undefined;
  }
  return sanitized as Prisma.InputJsonValue;
}

/**
 * Writes an immutable AuditLog row within the supplied Prisma client or
 * transaction, stripping sensitive credentials automatically.
 */
export async function writeAuditLog(
  tx: AuditDbClient,
  params: WriteAuditLogParams,
) {
  return tx.auditLog.create({
    data: {
      actorUserId: params.actorUserId ?? null,
      entityType: params.entityType,
      entityId: params.entityId,
      action: params.action,
      beforeJson: toInputJson(params.beforeJson),
      afterJson: toInputJson(params.afterJson),
      ipAddress: params.ipAddress ?? null,
    },
  });
}
