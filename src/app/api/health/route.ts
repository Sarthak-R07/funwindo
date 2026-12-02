import { NextResponse } from "next/server";
import { isShowcasePreviewMode } from "@/lib/env";
import { getPublicPaymentConfig } from "@/lib/payments";
import prisma from "@/lib/prisma";

export const dynamic = "force-dynamic";

export async function GET() {
  if (isShowcasePreviewMode()) {
    return NextResponse.json({
      ok: true,
      status: "healthy",
      database: "showcase-preview",
      paymentMode: "sandbox",
      gateway: "SANDBOX",
      timestamp: new Date().toISOString(),
    });
  }
  try {
    await prisma.$queryRaw`SELECT 1 AS ok`;
    const paymentConfig = getPublicPaymentConfig();

    return NextResponse.json({
      ok: true,
      status: "healthy",
      database: "connected",
      paymentMode: paymentConfig.mode,
      gateway: paymentConfig.gateway,
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    console.error("[api/health] Database health check failed:", error);
    return NextResponse.json(
      {
        ok: false,
        status: "unhealthy",
        database: "disconnected",
        timestamp: new Date().toISOString(),
      },
      { status: 503 },
    );
  }
}
