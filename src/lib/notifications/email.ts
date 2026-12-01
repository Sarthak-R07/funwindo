import crypto from "node:crypto";
import { NotificationStatus } from "@/generated/prisma/enums";
import { getEnv, type EmailMode } from "../env";
import type {
  EmailProvider,
  NotificationSendResult,
  SendEmailInput,
} from "./types";

export class SandboxEmailProvider implements EmailProvider {
  readonly name = "sandbox";

  async send(input: SendEmailInput): Promise<NotificationSendResult> {
    const providerRef = `sbx_email_${crypto.randomBytes(6).toString("hex")}`;
    console.info(
      `[funwindo/email:sandbox] ref=${providerRef} to=${input.to} subject="${input.subject}"`,
    );
    return {
      status: NotificationStatus.SENT,
      providerRef,
      errorMessage: null,
    };
  }
}

export class ResendEmailProvider implements EmailProvider {
  readonly name = "resend";
  private readonly apiKey: string;
  private readonly fromAddress: string;

  constructor(options?: { apiKey?: string; fromAddress?: string }) {
    this.apiKey = options?.apiKey ?? process.env.RESEND_API_KEY?.trim() ?? "";
    this.fromAddress =
      options?.fromAddress ??
      process.env.EMAIL_FROM?.trim() ??
      "FunWindo <tickets@funwindo.com>";
  }

  async send(input: SendEmailInput): Promise<NotificationSendResult> {
    if (!this.apiKey) {
      return {
        status: NotificationStatus.FAILED,
        providerRef: null,
        errorMessage: "RESEND_API_KEY is not configured",
      };
    }

    try {
      const response = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${this.apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from: this.fromAddress,
          to: [input.to],
          subject: input.subject,
          html: input.html,
          text: input.text,
          reply_to: input.replyTo,
        }),
      });

      const payload = (await response.json().catch(() => ({}))) as {
        id?: string;
        message?: string;
      };

      if (!response.ok) {
        return {
          status: NotificationStatus.FAILED,
          providerRef: null,
          errorMessage:
            payload.message ?? `Resend HTTP ${String(response.status)}`,
        };
      }

      return {
        status: NotificationStatus.SENT,
        providerRef: payload.id ?? null,
        errorMessage: null,
      };
    } catch (error) {
      return {
        status: NotificationStatus.FAILED,
        providerRef: null,
        errorMessage:
          error instanceof Error ? error.message : "Resend transport failure",
      };
    }
  }
}

export class SmtpRelayEmailProvider implements EmailProvider {
  readonly name = "smtp";
  private readonly relayUrl: string;
  private readonly relayToken: string;
  private readonly fromAddress: string;

  constructor(options?: {
    relayUrl?: string;
    relayToken?: string;
    fromAddress?: string;
  }) {
    this.relayUrl =
      options?.relayUrl ?? process.env.SMTP_RELAY_URL?.trim() ?? "";
    this.relayToken =
      options?.relayToken ?? process.env.SMTP_RELAY_TOKEN?.trim() ?? "";
    this.fromAddress =
      options?.fromAddress ??
      process.env.EMAIL_FROM?.trim() ??
      "FunWindo <tickets@funwindo.com>";
  }

  async send(input: SendEmailInput): Promise<NotificationSendResult> {
    if (!this.relayUrl) {
      return {
        status: NotificationStatus.MANUAL_FALLBACK,
        providerRef: null,
        errorMessage:
          "SMTP_RELAY_URL not configured; confirmation link remains available on confirmation page",
      };
    }

    try {
      const headers: Record<string, string> = {
        "Content-Type": "application/json",
      };
      if (this.relayToken) {
        headers.Authorization = `Bearer ${this.relayToken}`;
      }

      const response = await fetch(this.relayUrl, {
        method: "POST",
        headers,
        body: JSON.stringify({
          from: this.fromAddress,
          to: input.to,
          subject: input.subject,
          html: input.html,
          text: input.text,
          replyTo: input.replyTo,
        }),
      });

      if (!response.ok) {
        return {
          status: NotificationStatus.FAILED,
          providerRef: null,
          errorMessage: `SMTP relay HTTP ${String(response.status)}`,
        };
      }

      const payload = (await response.json().catch(() => ({}))) as {
        messageId?: string;
      };
      return {
        status: NotificationStatus.SENT,
        providerRef: payload.messageId ?? null,
        errorMessage: null,
      };
    } catch (error) {
      return {
        status: NotificationStatus.FAILED,
        providerRef: null,
        errorMessage:
          error instanceof Error ? error.message : "SMTP transport failure",
      };
    }
  }
}

export function getEmailProvider(mode?: EmailMode): EmailProvider {
  const effectiveMode = mode ?? getEnv().emailMode;
  if (effectiveMode === "resend") {
    return new ResendEmailProvider();
  }
  if (effectiveMode === "smtp") {
    return new SmtpRelayEmailProvider();
  }
  return new SandboxEmailProvider();
}
