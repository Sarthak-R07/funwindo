import { NextResponse } from "next/server";
import { z } from "zod";
import {
  BookingServiceError,
  failOrCancelPayment,
} from "@/lib/booking-service";
import { isShowcasePreviewMode } from "@/lib/env";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

const failPaymentSchema = z.object({
  gatewayOrderId: z.string().trim().min(1).max(128),
  gatewayPaymentId: z.string().trim().max(128).optional(),
  reason: z.string().trim().max(300).optional(),
});

export async function POST(request: Request) {
  const clientIp = getClientIp(request);
  const rateLimit = checkRateLimit({
    key: `payment_fail:${clientIp}`,
    limit: 30,
    windowMs: 60_000,
  });

  if (!rateLimit.allowed) {
    return NextResponse.json(
      {
        ok: false,
        code: "RATE_LIMITED",
        error: "Too many requests. Please wait a moment.",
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

  const parsed = failPaymentSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        ok: false,
        code: "VALIDATION_ERROR",
        error: parsed.error.issues[0]?.message ?? "Invalid payment failure payload",
      },
      { status: 400 },
    );
  }

  try {
    if (isShowcasePreviewMode()) {
      return NextResponse.json(
        {
          ok: true,
          idempotent: true,
          bookingReference: "SHOWCASE",
          status: "FAILED",
        },
        { status: 200 },
      );
    }

    const result = await failOrCancelPayment(parsed.data);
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
    console.error("[api/payments/fail] Unexpected error:", error);
    return NextResponse.json(
      {
        ok: false,
        code: "PAYMENT_FAIL_ERROR",
        error: "Unable to release reservation",
      },
      { status: 500 },
    );
  }
}
