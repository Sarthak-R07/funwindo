import { PaymentGateway } from "@/generated/prisma/enums";
import { getEnv } from "../env";
import { RazorpayPaymentAdapter } from "./razorpay";
import { SandboxTestAdapter } from "./sandbox";
import type { PaymentProvider, PublicPaymentConfig } from "./types";

export * from "./types";
export { RazorpayPaymentAdapter } from "./razorpay";
export { SandboxTestAdapter, SandboxPaymentProvider } from "./sandbox";

function hasRazorpayCredentials(): boolean {
  const env = getEnv();
  return Boolean(
    env.paymentMode === "razorpay" &&
      env.razorpayKeyId &&
      env.razorpayKeySecret,
  );
}

export function getPaymentProvider(): PaymentProvider {
  if (hasRazorpayCredentials()) {
    return new RazorpayPaymentAdapter();
  }
  return new SandboxTestAdapter();
}

export function getPaymentProviderForGateway(
  gateway: PaymentGateway,
): PaymentProvider {
  if (gateway === PaymentGateway.RAZORPAY) {
    return new RazorpayPaymentAdapter();
  }
  return new SandboxTestAdapter();
}

/**
 * Returns strictly public-safe checkout gateway metadata (never secrets).
 */
export function getPublicPaymentConfig(): PublicPaymentConfig {
  const env = getEnv();
  if (hasRazorpayCredentials()) {
    return {
      mode: "razorpay",
      gateway: PaymentGateway.RAZORPAY,
      keyId: env.razorpayKeyId,
      currency: "INR",
    };
  }

  return {
    mode: "sandbox",
    gateway: PaymentGateway.SANDBOX,
    keyId: null,
    currency: "INR",
  };
}
