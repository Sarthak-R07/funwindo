import type { PaymentGateway } from "@/generated/prisma/enums";

export interface CreateGatewayOrderInput {
  amountPaise: number;
  currency?: string;
  receipt: string;
  notes?: Record<string, string | number>;
}

export interface CreateGatewayOrderResult {
  gateway: PaymentGateway;
  gatewayOrderId: string;
  amountPaise: number;
  currency: string;
  receipt: string;
  rawMeta?: Record<string, unknown>;
}

export interface VerifyCheckoutSignatureInput {
  gatewayOrderId: string;
  gatewayPaymentId: string;
  gatewaySignature: string;
}

export interface VerifyWebhookSignatureInput {
  rawBody: string | Buffer;
  signatureHeader: string | null | undefined;
}

export interface CreateRefundInput {
  gatewayPaymentId: string;
  amountPaise: number;
  reason?: string;
  receipt?: string;
  notes?: Record<string, string | number>;
}

export interface CreateRefundResult {
  gateway: PaymentGateway;
  gatewayRefundId: string;
  amountPaise: number;
  status: "PENDING" | "PROCESSED" | "FAILED";
  rawMeta?: Record<string, unknown>;
}

export interface PaymentProvider {
  readonly gatewayName: PaymentGateway;
  createOrder(
    input: CreateGatewayOrderInput,
  ): Promise<CreateGatewayOrderResult>;
  verifyCheckoutSignature(input: VerifyCheckoutSignatureInput): boolean;
  verifyWebhookSignature(input: VerifyWebhookSignatureInput): boolean;
  createRefund(input: CreateRefundInput): Promise<CreateRefundResult>;
}

export interface PublicPaymentConfig {
  mode: "razorpay" | "sandbox";
  gateway: PaymentGateway;
  keyId: string | null;
  currency: "INR";
}
