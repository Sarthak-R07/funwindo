import crypto from "node:crypto";
import { NotificationStatus } from "@/generated/prisma/enums";
import { getEnv, type WhatsAppMode } from "../env";
import type {
  NotificationSendResult,
  SendWhatsAppInput,
  WhatsAppProvider,
} from "./types";

export function normalizeIndianPhoneE164Digits(rawPhone: string): string {
  const digits = rawPhone.replace(/\D/g, "");
  if (digits.length === 10) {
    return `91${digits}`;
  }
  if (digits.length === 12 && digits.startsWith("91")) {
    return digits;
  }
  return digits;
}

export function buildWhatsAppFallbackUrl(
  phoneDigits: string,
  messageText: string,
): string {
  return `https://wa.me/${encodeURIComponent(phoneDigits)}?text=${encodeURIComponent(messageText)}`;
}

export class SandboxManualFallbackWhatsAppProvider implements WhatsAppProvider {
  readonly name = "sandbox";

  async send(input: SendWhatsAppInput): Promise<NotificationSendResult> {
    const phoneDigits = normalizeIndianPhoneE164Digits(input.toPhone);
    const providerRef = `wa_fallback_${crypto.randomBytes(6).toString("hex")}`;
    const fallbackUrl = buildWhatsAppFallbackUrl(phoneDigits, input.messageText);

    console.info(
      `[funwindo/whatsapp:sandbox] ref=${providerRef} booking=${input.bookingReference} phone=${phoneDigits}`,
    );

    return {
      status: NotificationStatus.MANUAL_FALLBACK,
      providerRef,
      errorMessage: null,
      fallbackUrl,
    };
  }
}

export class MetaCloudWhatsAppProvider implements WhatsAppProvider {
  readonly name = "meta";
  private readonly accessToken: string;
  private readonly phoneNumberId: string;

  constructor(options?: { accessToken?: string; phoneNumberId?: string }) {
    this.accessToken =
      options?.accessToken ?? process.env.WHATSAPP_ACCESS_TOKEN?.trim() ?? "";
    this.phoneNumberId =
      options?.phoneNumberId ??
      process.env.WHATSAPP_PHONE_NUMBER_ID?.trim() ??
      "";
  }

  async send(input: SendWhatsAppInput): Promise<NotificationSendResult> {
    const phoneDigits = normalizeIndianPhoneE164Digits(input.toPhone);
    const fallbackUrl = buildWhatsAppFallbackUrl(phoneDigits, input.messageText);

    if (!this.accessToken || !this.phoneNumberId) {
      return {
        status: NotificationStatus.MANUAL_FALLBACK,
        providerRef: null,
        errorMessage:
          "WHATSAPP_ACCESS_TOKEN or WHATSAPP_PHONE_NUMBER_ID not configured",
        fallbackUrl,
      };
    }

    try {
      const response = await fetch(
        `https://graph.facebook.com/v21.0/${encodeURIComponent(this.phoneNumberId)}/messages`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${this.accessToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            messaging_product: "whatsapp",
            to: phoneDigits,
            type: "text",
            text: {
              preview_url: false,
              body: input.messageText,
            },
          }),
        },
      );

      const payload = (await response.json().catch(() => ({}))) as {
        messages?: Array<{ id?: string }>;
        error?: { message?: string };
      };

      if (!response.ok) {
        return {
          status: NotificationStatus.FAILED,
          providerRef: null,
          errorMessage:
            payload.error?.message ??
            `Meta WhatsApp HTTP ${String(response.status)}`,
          fallbackUrl,
        };
      }

      return {
        status: NotificationStatus.SENT,
        providerRef: payload.messages?.[0]?.id ?? null,
        errorMessage: null,
      };
    } catch (error) {
      return {
        status: NotificationStatus.FAILED,
        providerRef: null,
        errorMessage:
          error instanceof Error
            ? error.message
            : "Meta WhatsApp transport failure",
        fallbackUrl,
      };
    }
  }
}

export function getWhatsAppProvider(mode?: WhatsAppMode): WhatsAppProvider {
  const effectiveMode = mode ?? getEnv().whatsappMode;
  if (effectiveMode === "meta") {
    return new MetaCloudWhatsAppProvider();
  }
  return new SandboxManualFallbackWhatsAppProvider();
}
