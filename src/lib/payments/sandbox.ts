import crypto from "node:crypto";
import { PaymentGateway } from "@/generated/prisma/enums";
import { getAuthSecret } from "../env";
import type {
  CreateGatewayOrderInput,
  CreateGatewayOrderResult,
  CreateRefundInput,
  CreateRefundResult,
  PaymentProvider,
  VerifyCheckoutSignatureInput,
  VerifyWebhookSignatureInput,
} from "./types";

export interface SandboxAdapterConfig {
  secretKey?: string;
}

function timingSafeHexEqual(provided: string, expected: string): boolean {
  const cleanProvided = provided.trim().toLowerCase();
  const cleanExpected = expected.trim().toLowerCase();
  if (
    !cleanProvided ||
    !cleanExpected ||
    cleanProvided.length !== cleanExpected.length
  ) {
    return false;
  }
  const providedBuf = Buffer.from(cleanProvided, "utf8");
  const expectedBuf = Buffer.from(cleanExpected, "utf8");
  if (providedBuf.length !== expectedBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(providedBuf, expectedBuf);
}

/**
 * Cryptographic Sandbox Payment Adapter for local development, QA, and CI.
 * Enforces real HMAC-SHA256 checkout & webhook signature validation so
 * tampered payloads are strictly rejected just like live Razorpay.
 */
export class SandboxTestAdapter implements PaymentProvider {
  readonly gatewayName = PaymentGateway.SANDBOX;
  private readonly secretKey: string;

  constructor(config?: SandboxAdapterConfig) {
    this.secretKey = config?.secretKey || getAuthSecret();
  }

  async createOrder(
    input: CreateGatewayOrderInput,
  ): Promise<CreateGatewayOrderResult> {
    if (!Number.isInteger(input.amountPaise) || input.amountPaise <= 0) {
      throw new Error(
        `Invalid sandbox order amountPaise: ${String(input.amountPaise)}`,
      );
    }

    const gatewayOrderId = `order_sbx_${crypto.randomBytes(8).toString("hex")}`;
    return {
      gateway: this.gatewayName,
      gatewayOrderId,
      amountPaise: input.amountPaise,
      currency: input.currency ?? "INR",
      receipt: input.receipt,
      rawMeta: {
        sandbox: true,
        notes: input.notes ?? {},
      },
    };
  }

  generateSimulatedPaymentId(): string {
    return `pay_sbx_${crypto.randomBytes(8).toString("hex")}`;
  }

  signSimulatedPayment(
    gatewayOrderId: string,
    gatewayPaymentId: string,
  ): string {
    return crypto
      .createHmac("sha256", this.secretKey)
      .update(`${gatewayOrderId}|${gatewayPaymentId}`)
      .digest("hex");
  }

  signSimulatedWebhook(rawBody: string | Buffer): string {
    return crypto
      .createHmac("sha256", this.secretKey)
      .update(rawBody)
      .digest("hex");
  }

  verifyCheckoutSignature(input: VerifyCheckoutSignatureInput): boolean {
    if (
      !input.gatewayOrderId ||
      !input.gatewayPaymentId ||
      !input.gatewaySignature
    ) {
      return false;
    }

    const expectedSignature = this.signSimulatedPayment(
      input.gatewayOrderId,
      input.gatewayPaymentId,
    );
    return timingSafeHexEqual(input.gatewaySignature, expectedSignature);
  }

  verifyWebhookSignature(input: VerifyWebhookSignatureInput): boolean {
    if (!input.signatureHeader) {
      return false;
    }

    const expectedSignature = this.signSimulatedWebhook(input.rawBody);
    return timingSafeHexEqual(input.signatureHeader, expectedSignature);
  }

  async createRefund(input: CreateRefundInput): Promise<CreateRefundResult> {
    if (!Number.isInteger(input.amountPaise) || input.amountPaise <= 0) {
      throw new Error(
        `Invalid sandbox refund amountPaise: ${String(input.amountPaise)}`,
      );
    }

    const gatewayRefundId = `rfnd_sbx_${crypto.randomBytes(8).toString("hex")}`;
    return {
      gateway: this.gatewayName,
      gatewayRefundId,
      amountPaise: input.amountPaise,
      status: "PROCESSED",
      rawMeta: {
        sandbox: true,
        paymentId: input.gatewayPaymentId,
        reason: input.reason ?? null,
      },
    };
  }
}

export { SandboxTestAdapter as SandboxPaymentProvider };
