import { NextResponse } from "next/server";
import { z } from "zod";
import { handleApiError, parseJsonBody } from "@/lib/api-helpers";
import { requirePermission } from "@/lib/auth";
import { processAdminRefund } from "@/lib/finance-service";
import prisma from "@/lib/prisma";
import { getClientIp } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

const createRefundSchema = z.object({
  bookingId: z.string().trim().min(1).optional(),
  bookingReference: z.string().trim().min(1).optional(),
  paymentId: z.string().trim().min(1).optional(),
  amountPaise: z.number().int().positive().optional(),
  reason: z.string().trim().min(3, "Refund reason must be at least 3 characters").max(500),
  restockInventory: z.boolean().optional().default(true),
});

export async function GET(request: Request) {
  try {
    await requirePermission("payments:view", request);

    const url = new URL(request.url);
    const bookingReference = url.searchParams.get("bookingReference")?.trim();

    const refunds = await prisma.refund.findMany({
      where: bookingReference
        ? {
            booking: {
              bookingReference: {
                contains: bookingReference,
                mode: "insensitive",
              },
            },
          }
        : undefined,
      orderBy: { createdAt: "desc" },
      take: 100,
      include: {
        booking: {
          select: {
            id: true,
            bookingReference: true,
            customerName: true,
            customerEmail: true,
            status: true,
            totalPaise: true,
            listing: {
              select: { id: true, title: true },
            },
          },
        },
        payment: {
          select: {
            id: true,
            gateway: true,
            gatewayOrderId: true,
            gatewayPaymentId: true,
            status: true,
          },
        },
        initiatedBy: {
          select: { id: true, name: true, email: true, role: true },
        },
      },
    });

    return NextResponse.json({
      ok: true,
      refunds: refunds.map((r) => ({
        ...r,
        processedAt: r.processedAt?.toISOString() ?? null,
        createdAt: r.createdAt.toISOString(),
        updatedAt: r.updatedAt.toISOString(),
      })),
    });
  } catch (error) {
    return handleApiError(error, "api/admin/refunds");
  }
}

export async function POST(request: Request) {
  try {
    const actor = await requirePermission("refunds:execute", request);
    const parsedJson = await parseJsonBody(request);
    if (!parsedJson.ok) {
      return parsedJson.response;
    }

    const input = createRefundSchema.parse(parsedJson.data);
    const result = await processAdminRefund({
      ...input,
      actorUserId: actor.id,
      ipAddress: getClientIp(request),
    });

    return NextResponse.json(result, { status: 201 });
  } catch (error) {
    return handleApiError(error, "api/admin/refunds");
  }
}
