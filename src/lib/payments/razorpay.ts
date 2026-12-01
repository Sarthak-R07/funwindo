import crypto from "node:crypto";
import Razorpay from "razorpay";
import { PaymentGateway } from "@/generated/prisma/enums";
import { getEnv } from "../env";
import type {
  CreateGatewayOrderInput,
  CreateGatewayOrderResult,
  CreateRefundInput,
  CreateRefundResult,
  PaymentProvider,
  VerifyCheckoutSignatureInput,
  VerifyWebhookSignatureInput,
} from "./types";

export interface RazorpayAdapterConfig {
  keyId?: string;
  keySecret?: string;
  webhookSecret?: string;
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

export class RazorpayPaymentAdapter implements PaymentProvider {
  readonly gatewayName = PaymentGateway.RAZORPAY;
  private readonly keyId: string;
  private readonly keySecret: string;
  private readonly webhookSecret: string;
  private client: Razorpay | null = null;

  constructor(config?: RazorpayAdapterConfig) {
    const env = getEnv();
    this.keyId = config?.keyId ?? env.razorpayKeyId;
    this.keySecret = config?.keySecret ?? env.razorpayKeySecret;
    this.webhookSecret = config?.webhookSecret ?? env.razorpayWebhookSecret;
  }

  private getClient(): Razorpay {
    if (!this.keyId || !this.keySecret) {
      throw new Error(
        "Razorpay credentials (RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET) are not configured",
      );
    }
    if (!this.client) {
      this.client = new Razorpay({
        key_id: this.keyId,
        key_secret: this.keySecret,
      });
    }
    return this.client;
  }

  async createOrder(
    input: CreateGatewayOrderInput,
  ): Promise<CreateGatewayOrderResult> {
    if (!Number.isInteger(input.amountPaise) || input.amountPaise <= 0) {
      throw new Error(
        `Invalid order amountPaise: ${String(input.amountPaise)}`,
      );
    }

    const currency = input.currency ?? "INR";
    const client = this.getClient();
    const order = await client.orders.create({
      amount: input.amountPaise,
      currency,
      receipt: input.receipt.slice(0, 40),
      notes: input.notes,
    });

    return {
      gateway: this.gatewayName,
      gatewayOrderId: order.id,
      amountPaise:
        typeof order.amount === "number" ? order.amount : input.amountPaise,
      currency: order.currency ?? currency,
      receipt: order.receipt ?? input.receipt,
      rawMeta: {
        status: order.status,
        created_at: order.created_at,
      },
    };
  }

  verifyCheckoutSignature(input: VerifyCheckoutSignatureInput): boolean {
    if (
      !this.keySecret ||
      !input.gatewayOrderId ||
      !input.gatewayPaymentId ||
      !input.gatewaySignature
    ) {
      return false;
    }

    const expectedSignature = crypto
      .createHmac("sha256", this.keySecret)
      .update(`${input.gatewayOrderId}|${input.gatewayPaymentId}`)
      .digest("hex");

    return timingSafeHexEqual(input.gatewaySignature, expectedSignature);
  }

  verifyWebhookSignature(input: VerifyWebhookSignatureInput): boolean {
    if (!this.webhookSecret || !input.signatureHeader) {
      return false;
    }

    const expectedSignature = crypto
      .createHmac("sha256", this.webhookSecret)
      .update(input.rawBody)
      .digest("hex");

    return timingSafeHexEqual(input.signatureHeader, expectedSignature);
  }

  async createRefund(input: CreateRefundInput): Promise<CreateRefundResult> {
    if (!Number.isInteger(input.amountPaise) || input.amountPaise <= 0) {
      throw new Error(
        `Invalid refund amountPaise: ${String(input.amountPaise)}`,
      );
    }

    const client = this.getClient();
    const notes: Record<string, string | number> = {
      ...(input.notes ?? {}),
    };
    if (input.reason) {
      notes.reason = input.reason.slice(0, 250);
    }

    const refund = await client.payments.refund(input.gatewayPaymentId, {
      amount: input.amountPaise,
      receipt: input.receipt ? input.receipt.slice(0, 40) : undefined,
      notes,
    });

    const normalizedStatus =
      refund.status === "processed"
        ? "PROCESSED"
        : refund.status === "failed"
          ? "FAILED"
          : "PENDING";

    return {
      gateway: this.gatewayName,
      gatewayRefundId: refund.id,
      amountPaise:
        typeof refund.amount === "number" ? refund.amount : input.amountPaise,
      status: normalizedStatus,
      rawMeta: {
        payment_id: refund.payment_id,
        status: refund.status,
        created_at: refund.created_at,
      },
    };
  }
}
