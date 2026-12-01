import { NextResponse } from "next/server";
import { z } from "zod";
import { BookingStatus, TicketStatus } from "@/generated/prisma/enums";
import { handleApiError, parseJsonBody } from "@/lib/api-helpers";
import { requirePermission } from "@/lib/auth";
import {
  lookupBookingForManualCheckIn,
  scanOrCheckInTicket,
} from "@/lib/checkin-service";
import prisma from "@/lib/prisma";

export const dynamic = "force-dynamic";

const checkInScanSchema = z.object({
  tokenOrCode: z.string().trim().min(1, "QR token or ticket code is required").max(256),
  deviceInfo: z.string().trim().max(200).optional(),
  notes: z.string().trim().max(300).optional(),
});

export async function GET(request: Request) {
  try {
    await requirePermission("checkin:scan", request);

    const url = new URL(request.url);
    const ref = url.searchParams.get("ref")?.trim() || null;
    const listingId = url.searchParams.get("listingId")?.trim() || null;

    const [lookup, recentCheckIns, totalActiveTickets, checkedInTickets] =
      await Promise.all([
        ref ? lookupBookingForManualCheckIn(ref) : Promise.resolve(null),
        prisma.checkIn.findMany({
          orderBy: { createdAt: "desc" },
          take: 25,
          include: {
            staffUser: {
              select: { id: true, name: true, role: true },
            },
            ticket: {
              select: {
                id: true,
                ticketCode: true,
                entitlementCount: true,
                status: true,
                option: { select: { name: true } },
                booking: {
                  select: {
                    bookingReference: true,
                    customerName: true,
                    listing: { select: { id: true, title: true } },
                  },
                },
              },
            },
          },
        }),
        prisma.ticket.count({
          where: {
            booking: {
              status: BookingStatus.CONFIRMED,
              ...(listingId ? { listingId } : {}),
            },
            status: { in: [TicketStatus.ISSUED, TicketStatus.CHECKED_IN] },
          },
        }),
        prisma.ticket.count({
          where: {
            booking: {
              status: BookingStatus.CONFIRMED,
              ...(listingId ? { listingId } : {}),
            },
            status: TicketStatus.CHECKED_IN,
          },
        }),
      ]);

    return NextResponse.json({
      ok: true,
      lookup,
      stats: {
        totalValidPasses: totalActiveTickets,
        checkedInPasses: checkedInTickets,
        remainingPasses: Math.max(0, totalActiveTickets - checkedInTickets),
      },
      recentCheckIns: recentCheckIns.map((c) => ({
        id: c.id,
        result: c.result,
        scannedTokenOrRef: c.scannedTokenOrRef,
        deviceInfo: c.deviceInfo,
        notes: c.notes,
        createdAt: c.createdAt.toISOString(),
        staffUser: c.staffUser,
        ticket: c.ticket,
      })),
    });
  } catch (error) {
    return handleApiError(error, "api/admin/checkin");
  }
}

export async function POST(request: Request) {
  try {
    const actor = await requirePermission("checkin:scan", request);
    const parsedJson = await parseJsonBody(request);
    if (!parsedJson.ok) {
      return parsedJson.response;
    }

    const input = checkInScanSchema.parse(parsedJson.data);
    const result = await scanOrCheckInTicket({
      tokenOrCode: input.tokenOrCode,
      staffUserId: actor.id,
      deviceInfo: input.deviceInfo,
      notes: input.notes,
    });

    return NextResponse.json(result, { status: result.statusCode });
  } catch (error) {
    return handleApiError(error, "api/admin/checkin");
  }
}
