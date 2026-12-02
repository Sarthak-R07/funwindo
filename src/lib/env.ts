import crypto from "node:crypto";

export type PaymentMode = "razorpay" | "sandbox";
export type EmailMode = "smtp" | "resend" | "sandbox";
export type WhatsAppMode = "meta" | "sandbox";

export interface AppEnv {
  nodeEnv: "development" | "production" | "test";
  databaseUrl: string;
  authSecret: string;
  qrSigningSecret: string;
  paymentMode: PaymentMode;
  razorpayKeyId: string;
  razorpayKeySecret: string;
  razorpayWebhookSecret: string;
  reservationTtlMinutes: number;
  emailMode: EmailMode;
  whatsappMode: WhatsAppMode;
  siteUrl: string;
  whatsappSupportNumber: string;
  gaMeasurementId: string;
  metaPixelId: string;
}

// Ephemeral per-process fallback for local dev/test when env vars are unset.
// Production builds/deployments must supply real secrets via environment variables.
let ephemeralAuthSecret: string | null = null;
let ephemeralQrSecret: string | null = null;

function getEphemeralAuthSecret(): string {
  if (!ephemeralAuthSecret) {
    ephemeralAuthSecret = crypto.randomBytes(32).toString("hex");
  }
  return ephemeralAuthSecret;
}

function getEphemeralQrSecret(): string {
  if (!ephemeralQrSecret) {
    ephemeralQrSecret = crypto.randomBytes(32).toString("hex");
  }
  return ephemeralQrSecret;
}

const PLACEHOLDER_SECRETS = new Set([
  "",
  "replace-with-32-byte-hex-or-base64-auth-secret",
  "replace-with-32-byte-hex-or-base64-qr-secret",
  "<generate-32-byte-hex-secret>",
]);

let envLoaded = false;
let warnedWeakSecrets = false;

function ensureEnvLoaded(): void {
  if (envLoaded) {
    return;
  }
  envLoaded = true;
  if (typeof process.loadEnvFile === "function") {
    try {
      process.loadEnvFile();
    } catch {
      // .env is optional in container/CI runtimes
    }
  }
}

function parsePositiveInt(raw: string | undefined, fallback: number): number {
  if (!raw) {
    return fallback;
  }
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

function normalizePaymentMode(raw: string | undefined): PaymentMode {
  return raw?.trim().toLowerCase() === "razorpay" ? "razorpay" : "sandbox";
}

function normalizeEmailMode(raw: string | undefined): EmailMode {
  const normalized = raw?.trim().toLowerCase();
  if (normalized === "smtp" || normalized === "resend") {
    return normalized;
  }
  return "sandbox";
}

function normalizeWhatsAppMode(raw: string | undefined): WhatsAppMode {
  return raw?.trim().toLowerCase() === "meta" ? "meta" : "sandbox";
}

function resolveNodeEnv(
  raw: string | undefined,
): "development" | "production" | "test" {
  if (raw === "production" || raw === "test") {
    return raw;
  }
  return "development";
}

function warnIfWeakProductionSecrets(envConfig: AppEnv): void {
  if (envConfig.nodeEnv !== "production" || warnedWeakSecrets) {
    return;
  }
  const issues = getProductionSecretIssues(envConfig);
  if (issues.length > 0) {
    warnedWeakSecrets = true;
    console.warn(
      `[funwindo/env] Security warning in production mode: ${issues.join("; ")}`,
    );
  }
}

export function getProductionSecretIssues(envConfig: AppEnv = getEnv()): string[] {
  const issues: string[] = [];

  if (
    PLACEHOLDER_SECRETS.has(envConfig.authSecret) ||
    envConfig.authSecret.length < 32
  ) {
    issues.push(
      "AUTH_SECRET must be set to a unique secret of at least 32 characters",
    );
  }

  if (
    PLACEHOLDER_SECRETS.has(envConfig.qrSigningSecret) ||
    envConfig.qrSigningSecret.length < 32
  ) {
    issues.push(
      "QR_SIGNING_SECRET must be set to a unique secret of at least 32 characters",
    );
  }

  if (envConfig.paymentMode === "razorpay") {
    if (!envConfig.razorpayKeyId || !envConfig.razorpayKeySecret) {
      issues.push(
        "RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET are required when PAYMENT_MODE=razorpay",
      );
    }
    if (!envConfig.razorpayWebhookSecret) {
      issues.push(
        "RAZORPAY_WEBHOOK_SECRET is required when PAYMENT_MODE=razorpay",
      );
    }
  }

  return issues;
}

export function getEnv(): AppEnv {
  ensureEnvLoaded();

  const nodeEnv = resolveNodeEnv(process.env.NODE_ENV);
  const rawAuthSecret = process.env.AUTH_SECRET?.trim() || "";
  const rawQrSecret = process.env.QR_SIGNING_SECRET?.trim() || "";

  const envConfig: AppEnv = {
    nodeEnv,
    databaseUrl:
      process.env.DATABASE_URL?.trim() || "pglite://./prisma/pglite-data",
    authSecret:
      rawAuthSecret ||
      (nodeEnv === "production" ? "" : getEphemeralAuthSecret()),
    qrSigningSecret:
      rawQrSecret ||
      (nodeEnv === "production" ? "" : getEphemeralQrSecret()),
    paymentMode: normalizePaymentMode(process.env.PAYMENT_MODE),
    razorpayKeyId: process.env.RAZORPAY_KEY_ID?.trim() || "",
    razorpayKeySecret: process.env.RAZORPAY_KEY_SECRET?.trim() || "",
    razorpayWebhookSecret: process.env.RAZORPAY_WEBHOOK_SECRET?.trim() || "",
    reservationTtlMinutes: parsePositiveInt(
      process.env.RESERVATION_TTL_MINUTES,
      15,
    ),
    emailMode: normalizeEmailMode(process.env.EMAIL_MODE),
    whatsappMode: normalizeWhatsAppMode(process.env.WHATSAPP_MODE),
    siteUrl: process.env.NEXT_PUBLIC_SITE_URL?.trim() || "http://localhost:3000",
    whatsappSupportNumber:
      process.env.NEXT_PUBLIC_WHATSAPP_SUPPORT_NUMBER?.trim() || "919822000000",
    gaMeasurementId: process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID?.trim() || "",
    metaPixelId: process.env.NEXT_PUBLIC_META_PIXEL_ID?.trim() || "",
  };

  warnIfWeakProductionSecrets(envConfig);
  return envConfig;
}

export function isShowcasePreviewMode(): boolean {
  if (process.env.NEXT_PUBLIC_STATIC_SHOWCASE === "1") {
    return true;
  }
  if (process.env.VITEST === "true") {
    return false;
  }
  const dbUrl = process.env.DATABASE_URL?.trim() || "";
  const hasRemoteDatabase =
    dbUrl.startsWith("postgresql://") || dbUrl.startsWith("postgres://");
  if (process.env.VERCEL === "1" || Boolean(process.env.VERCEL_ENV)) {
    return !hasRemoteDatabase;
  }
  const nodeEnv = resolveNodeEnv(process.env.NODE_ENV);
  return !dbUrl && nodeEnv === "production";
}

function getShowcasePreviewSecret(kind: "auth" | "qr"): string {
  const seed =
    process.env.VERCEL_PROJECT_ID?.trim() ||
    process.env.VERCEL_URL?.trim() ||
    "funwindo-showcase-preview";
  return crypto
    .createHmac("sha256", `funwindo-${kind}-showcase-preview-v1`)
    .update(seed)
    .digest("hex");
}

export function getAuthSecret(): string {
  const env = getEnv();
  if (isShowcasePreviewMode() && !env.authSecret) {
    return getShowcasePreviewSecret("auth");
  }
  if (
    env.nodeEnv === "production" &&
    !isShowcasePreviewMode() &&
    (PLACEHOLDER_SECRETS.has(env.authSecret) || env.authSecret.length < 32)
  ) {
    throw new Error(
      "AUTH_SECRET must be configured with at least 32 characters in production.",
    );
  }
  return env.authSecret || getEphemeralAuthSecret();
}

export function getQrSigningSecret(): string {
  const env = getEnv();
  if (isShowcasePreviewMode() && !env.qrSigningSecret) {
    return getShowcasePreviewSecret("qr");
  }
  if (
    env.nodeEnv === "production" &&
    !isShowcasePreviewMode() &&
    (PLACEHOLDER_SECRETS.has(env.qrSigningSecret) ||
      env.qrSigningSecret.length < 32)
  ) {
    throw new Error(
      "QR_SIGNING_SECRET must be configured with at least 32 characters in production.",
    );
  }
  return env.qrSigningSecret || getEphemeralQrSecret();
}

export function assertProductionSecrets(): void {
  const envConfig = getEnv();
  if (envConfig.nodeEnv !== "production") {
    return;
  }
  const issues = getProductionSecretIssues(envConfig);
  if (issues.length > 0) {
    throw new Error(
      `Invalid production environment configuration: ${issues.join("; ")}`,
    );
  }
}
