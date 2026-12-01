import { NextResponse } from "next/server";
import { z } from "zod";
import { PaymentGateway } from "@/generated/prisma/enums";
import {
  BookingServiceError,
  confirmPaymentAndIssueTickets,
} from "@/lib/booking-service";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

const verifyPaymentSchema = z.object({
  gateway: z.nativeEnum(PaymentGateway).optional(),
  gatewayOrderId: z.string().trim().min(1).max(128),
  gatewayPaymentId: z.string().trim().min(1).max(128),
  gatewaySignature: z.string().trim().min(1).max(256),
  accessToken: z.string().trim().min(1).max(256).optional(),
});

export async function POST(request: Request) {
  const clientIp = getClientIp(request);
  const rateLimit = checkRateLimit({
    key: `payment_verify:${clientIp}`,
    limit: 30,
    windowMs: 60_000,
  });

  if (!rateLimit.allowed) {
    return NextResponse.json(
      {
        ok: false,
        code: "RATE_LIMITED",
        error: "Too many verification attempts. Please wait a moment.",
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

  const parsed = verifyPaymentSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        ok: false,
        code: "VALIDATION_ERROR",
        error: parsed.error.issues[0]?.message ?? "Invalid payment verification payload",
      },
      { status: 400 },
    );
  }

  try {
    const result = await confirmPaymentAndIssueTickets(parsed.data);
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
    console.error("[api/payments/verify] Unexpected error:", error);
    return NextResponse.json(
      {
        ok: false,
        code: "PAYMENT_VERIFICATION_ERROR",
        error: "Unable to verify payment",
      },
      { status: 500 },
    );
  }
}
