import crypto from "node:crypto";
import { getQrSigningSecret } from "./env";

const TOKEN_VERSION = "FW1";
const TICKET_CODE_PATTERN = /^[A-Za-z0-9_-]{4,40}$/;
const REFERENCE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export interface SignedTicketPayload {
  token: string;
  ticketCode: string;
  nonce: string;
}

export type VerifiedTicketTokenResult =
  | {
      valid: true;
      ticketCode: string;
      nonce: string;
    }
  | {
      valid: false;
      reason: string;
    };

function computeTokenHmac(
  ticketCode: string,
  nonce: string,
  secret: string,
): string {
  return crypto
    .createHmac("sha256", secret)
    .update(`${TOKEN_VERSION}.${ticketCode}.${nonce}`)
    .digest("base64url");
}

/**
 * Signs an opaque QR pass token containing ONLY version, opaque ticket code,
 * random cryptographic nonce, and HMAC-SHA256 signature. Zero customer PII.
 */
export function signTicketToken(input: {
  ticketCode: string;
  nonce?: string;
  secret?: string;
}): SignedTicketPayload {
  const { ticketCode } = input;
  if (!TICKET_CODE_PATTERN.test(ticketCode)) {
    throw new Error(
      "ticketCode must match /^[A-Za-z0-9_-]{4,40}$/ and contain no PII or dots",
    );
  }

  const nonce = input.nonce ?? crypto.randomBytes(12).toString("base64url");
  if (!/^[A-Za-z0-9_-]{12,64}$/.test(nonce)) {
    throw new Error("nonce must be URL-safe alphanumeric without dots");
  }

  const secret = input.secret ?? getQrSigningSecret();
  const sig = computeTokenHmac(ticketCode, nonce, secret);
  const token = `${TOKEN_VERSION}.${ticketCode}.${nonce}.${sig}`;

  return { token, ticketCode, nonce };
}

/**
 * Verifies an opaque QR pass token using constant-time comparison.
 */
export function verifyTicketToken(
  token: string,
  secret: string = getQrSigningSecret(),
): VerifiedTicketTokenResult {
  if (typeof token !== "string" || token.length === 0 || token.length > 256) {
    return { valid: false, reason: "Malformed token length" };
  }

  const parts = token.trim().split(".");
  if (parts.length !== 4) {
    return { valid: false, reason: "Invalid token segment count" };
  }

  const [version, ticketCode, nonce, providedSig] = parts;
  if (version !== TOKEN_VERSION) {
    return { valid: false, reason: "Unsupported token version" };
  }

  if (!TICKET_CODE_PATTERN.test(ticketCode)) {
    return { valid: false, reason: "Invalid ticket code format" };
  }

  if (!/^[A-Za-z0-9_-]{12,64}$/.test(nonce)) {
    return { valid: false, reason: "Invalid nonce format" };
  }

  if (!/^[A-Za-z0-9_-]{16,128}$/.test(providedSig)) {
    return { valid: false, reason: "Invalid signature encoding" };
  }

  const expectedSig = computeTokenHmac(ticketCode, nonce, secret);
  const providedBuf = Buffer.from(providedSig, "utf8");
  const expectedBuf = Buffer.from(expectedSig, "utf8");

  if (
    providedBuf.length !== expectedBuf.length ||
    !crypto.timingSafeEqual(providedBuf, expectedBuf)
  ) {
    return { valid: false, reason: "Signature mismatch" };
  }

  return {
    valid: true,
    ticketCode,
    nonce,
  };
}

function randomAlphabetCode(length: number): string {
  const bytes = crypto.randomBytes(length);
  let output = "";
  for (let i = 0; i < length; i += 1) {
    output += REFERENCE_ALPHABET[bytes[i] % REFERENCE_ALPHABET.length];
  }
  return output;
}

/**
 * Generates an opaque, human-readable booking reference such as FW27-7K4M9P.
 */
export function generateBookingReference(prefix = "FW27"): string {
  return `${prefix}-${randomAlphabetCode(6)}`;
}

/**
 * Generates an opaque, human-readable ticket code such as FWT-9B4K2X7Q.
 */
export function generateTicketCode(prefix = "FWT"): string {
  return `${prefix}-${randomAlphabetCode(8)}`;
}

/**
 * Generates an opaque confirmation URL access secret (stored hashed in DB).
 */
export function createConfirmationAccessToken(): string {
  return crypto.randomBytes(24).toString("base64url");
}

/**
 * Returns the SHA-256 hex digest of a confirmation access token for DB storage.
 */
export function hashAccessToken(rawToken: string): string {
  return crypto.createHash("sha256").update(rawToken).digest("hex");
}

/**
 * Constant-time check comparing a raw confirmation token against its stored SHA-256 hex digest.
 */
export function verifyAccessToken(
  rawToken: string,
  storedHash: string,
): boolean {
  if (!rawToken || !storedHash) {
    return false;
  }
  const computedBuf = Buffer.from(hashAccessToken(rawToken), "hex");
  const storedBuf = Buffer.from(storedHash, "hex");
  if (computedBuf.length === 0 || computedBuf.length !== storedBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(computedBuf, storedBuf);
}
