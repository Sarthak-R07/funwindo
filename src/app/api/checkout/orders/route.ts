import { NextResponse } from "next/server";
import { BookingServiceError, createPendingOrder } from "@/lib/booking-service";
import { isShowcasePreviewMode } from "@/lib/env";
import { PricingValidationError } from "@/lib/pricing";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { createShowcaseOrder } from "@/lib/showcase-server";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const clientIp = getClientIp(request);
  const rateLimit = checkRateLimit({
    key: `checkout_order:${clientIp}`,
    limit: 20,
    windowMs: 60_000,
  });

  if (!rateLimit.allowed) {
    return NextResponse.json(
      {
        ok: false,
        code: "RATE_LIMITED",
        error: "Too many checkout attempts. Please wait a moment and try again.",
      },
      {
        status: 429,
        headers: {
          "Retry-After": String(rateLimit.retryAfterSeconds),
        },
      },
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { ok: false, code: "INVALID_JSON", error: "Request body must be valid JSON" },
      { status: 400 },
    );
  }

  try {
    if (isShowcasePreviewMode()) {
      const order = createShowcaseOrder(body as never);
      return NextResponse.json({ ok: true, ...order }, { status: 201 });
    }
    const order = await createPendingOrder(body as never);
    return NextResponse.json({ ok: true, ...order }, { status: 201 });
  } catch (error) {
    if (error instanceof BookingServiceError) {
      return NextResponse.json(
        {
          ok: false,
          code: error.code,
          error: error.message,
          details: error.details,
        },
        { status: error.statusCode },
      );
    }
    if (error instanceof PricingValidationError) {
      return NextResponse.json(
        {
          ok: false,
          code: "PRICING_ERROR",
          error: error.message,
        },
        { status: 400 },
      );
    }
    console.error("[api/checkout/orders] Unexpected error:", error);
    return NextResponse.json(
      {
        ok: false,
        code: "CHECKOUT_ERROR",
        error: "Unable to create checkout order",
      },
      { status: 500 },
    );
  }
}
