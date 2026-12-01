import { NextResponse } from "next/server";
import { PaymentGateway } from "@/generated/prisma/enums";
import {
  BookingServiceError,
  handleWebhookEvent,
} from "@/lib/booking-service";
import { getPublicPaymentConfig } from "@/lib/payments";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const rawBody = await request.text();
  if (!rawBody) {
    return NextResponse.json(
      { ok: false, code: "EMPTY_BODY", error: "Webhook body is empty" },
      { status: 400 },
    );
  }

  const signature = request.headers.get("x-razorpay-signature");
  const eventIdHeader = request.headers.get("x-razorpay-event-id");
  const configuredConfig = getPublicPaymentConfig();

  // Never permit header-based downgrade to SANDBOX when live Razorpay is active
  const gateway =
    configuredConfig.gateway === PaymentGateway.RAZORPAY
      ? PaymentGateway.RAZORPAY
      : PaymentGateway.SANDBOX;

  try {
    const result = await handleWebhookEvent({
      rawBody,
      signature,
      gateway,
      eventIdHeader,
    });
    return NextResponse.json(result, { status: 200 });
  } catch (error) {
    if (error instanceof BookingServiceError) {
      return NextResponse.json(
        {
          ok: false,
          code: error.code,
          error: error.message,
        },
        { status: error.statusCode },
      );
    }
    console.error("[api/webhooks/razorpay] Unexpected error:", error);
    return NextResponse.json(
      {
        ok: false,
        code: "WEBHOOK_ERROR",
        error: "Unable to process webhook",
      },
      { status: 500 },
    );
  }
}
