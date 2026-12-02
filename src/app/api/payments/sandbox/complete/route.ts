import { NextResponse } from "next/server";
import { z } from "zod";
import { PaymentGateway } from "@/generated/prisma/enums";
import {
  handleApiError,
  parseJsonBody,
  rateLimitExceededResponse,
} from "@/lib/api-helpers";
import {
  confirmPaymentAndIssueTickets,
  failOrCancelPayment,
} from "@/lib/booking-service";
import { getEnv, isShowcasePreviewMode } from "@/lib/env";
import { SandboxTestAdapter } from "@/lib/payments/sandbox";
import prisma from "@/lib/prisma";
import { verifyAccessToken } from "@/lib/qr-token";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { completeShowcaseSandboxOrder } from "@/lib/showcase-server";

export const dynamic = "force-dynamic";

const sandboxCompleteSchema = z.object({
  gatewayOrderId: z.string().trim().min(1, "gatewayOrderId is required").max(128),
  accessToken: z.string().trim().min(1, "accessToken is required").max(2048),
  simulateAction: z.enum(["CAPTURE", "FAIL"]),
  reason: z.string().trim().max(300).optional(),
});

export async function POST(request: Request) {
  const env = getEnv();
  if (env.paymentMode !== "sandbox") {
    return NextResponse.json(
      {
        ok: false,
        code: "SANDBOX_DISABLED",
        error: "Sandbox payment completion is disabled in live gateway mode",
      },
      { status: 403 },
    );
  }

  const clientIp = getClientIp(request);
  const rateLimit = checkRateLimit({
    key: `sandbox_complete:${clientIp}`,
    limit: 30,
    windowMs: 60_000,
  });
  if (!rateLimit.allowed) {
    return rateLimitExceededResponse(rateLimit);
  }

  const parsedJson = await parseJsonBody(request);
  if (!parsedJson.ok) {
    return parsedJson.response;
  }

  try {
    const { gatewayOrderId, accessToken, simulateAction, reason } =
      sandboxCompleteSchema.parse(parsedJson.data);

    if (isShowcasePreviewMode()) {
      const showcaseResult = completeShowcaseSandboxOrder({
        gatewayOrderId,
        accessToken,
        simulateAction,
      });
      if (!showcaseResult) {
        return NextResponse.json(
          { ok: false, code: "FORBIDDEN", error: "Invalid booking access token" },
          { status: 403 },
        );
      }
      if (!showcaseResult.ok) {
        return NextResponse.json(showcaseResult, { status: 200 });
      }
      return NextResponse.json(showcaseResult, { status: 200 });
    }

    const payment = await prisma.payment.findUnique({
      where: { gatewayOrderId },
      select: {
        id: true,
        gateway: true,
        booking: {
          select: {
            id: true,
            bookingReference: true,
            accessTokenHash: true,
            status: true,
          },
        },
      },
    });

    if (!payment || !payment.booking) {
      return NextResponse.json(
        {
          ok: false,
          code: "PAYMENT_ORDER_NOT_FOUND",
          error: "Sandbox payment order not found",
        },
        { status: 404 },
      );
    }

    if (payment.gateway !== PaymentGateway.SANDBOX) {
      return NextResponse.json(
        {
          ok: false,
          code: "SANDBOX_GATEWAY_MISMATCH",
          error: "Only sandbox gateway orders can be completed via sandbox endpoint",
        },
        { status: 403 },
      );
    }

    if (!verifyAccessToken(accessToken, payment.booking.accessTokenHash)) {
      return NextResponse.json(
        {
          ok: false,
          code: "FORBIDDEN",
          error: "Invalid booking access token for this order",
        },
        { status: 403 },
      );
    }

    if (simulateAction === "CAPTURE") {
      const adapter = new SandboxTestAdapter();
      const gatewayPaymentId = adapter.generateSimulatedPaymentId();
      const gatewaySignature = adapter.signSimulatedPayment(
        gatewayOrderId,
        gatewayPaymentId,
      );

      const confirmed = await confirmPaymentAndIssueTickets({
        gateway: PaymentGateway.SANDBOX,
        gatewayOrderId,
        gatewayPaymentId,
        gatewaySignature,
        accessToken,
        rawMeta: {
          simulatedVia: "funwindo_sandbox_modal",
        },
      });

      return NextResponse.json({
        ok: true,
        alreadyConfirmed: confirmed.alreadyConfirmed,
        bookingReference: confirmed.bookingReference,
        accessToken: confirmed.accessToken ?? accessToken,
        ticketsCount: confirmed.ticketsCount,
        gatewayOrderId,
        gatewayPaymentId,
      });
    }

    const failResult = await failOrCancelPayment({
      gatewayOrderId,
      reason: reason || "Simulated payment failure in FunWindo Sandbox",
    });

    if (failResult.alreadyConfirmed) {
      return NextResponse.json(
        {
          ok: false,
          code: "ALREADY_CONFIRMED",
          error: "Booking has already been confirmed and cannot be marked failed",
          bookingReference: failResult.bookingReference,
        },
        { status: 409 },
      );
    }

    return NextResponse.json({
      ok: false,
      failed: true,
      bookingReference: failResult.bookingReference,
      status: failResult.status,
    });
  } catch (error) {
    return handleApiError(error, "api/payments/sandbox/complete");
  }
}
