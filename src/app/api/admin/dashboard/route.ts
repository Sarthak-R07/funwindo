import { NextResponse } from "next/server";
import { BookingStatus, ListingStatus } from "@/generated/prisma/enums";
import { handleApiError } from "@/lib/api-helpers";
import { requirePermission } from "@/lib/auth";
import { releaseExpiredReservations } from "@/lib/availability";
import prisma from "@/lib/prisma";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    await requirePermission("dashboard:view", request);

    const now = new Date();
    await releaseExpiredReservations(prisma, now);

    const [bookingsByStatus, confirmedAggregate, confirmedBookings, upcomingListings, funnelCounts] =
      await Promise.all([
        prisma.booking.groupBy({
          by: ["status"],
          _count: { _all: true },
          _sum: { totalPaise: true },
        }),
        prisma.booking.aggregate({
          where: { status: BookingStatus.CONFIRMED },
          _count: { _all: true },
          _sum: {
            totalPaise: true,
            commissionPaise: true,
            organizerPayablePaise: true,
          },
        }),
        prisma.booking.findMany({
          where: { status: BookingStatus.CONFIRMED },
          select: {
            listingId: true,
            totalPaise: true,
            commissionPaise: true,
            listing: {
              select: { id: true, slug: true, title: true },
            },
            items: {
              select: { quantity: true },
            },
          },
        }),
        prisma.listing.findMany({
          where: {
            status: { in: [ListingStatus.PUBLISHED, ListingStatus.DRAFT] },
            OR: [{ endAt: null }, { endAt: { gte: now } }],
          },
          orderBy: [{ startAt: "asc" }, { createdAt: "desc" }],
          take: 10,
          select: {
            id: true,
            slug: true,
            title: true,
            status: true,
            city: true,
            locality: true,
            startAt: true,
            options: {
              select: {
                totalInventory: true,
                soldCount: true,
              },
            },
          },
        }),
        prisma.analyticsEvent.groupBy({
          by: ["eventName"],
          _count: { _all: true },
        }),
      ]);

    const statusSummary: Record<string, { count: number; amountPaise: number }> = {};
    let totalBookings = 0;
    for (const row of bookingsByStatus) {
      statusSummary[row.status] = {
        count: row._count._all,
        amountPaise: row._sum.totalPaise ?? 0,
      };
      totalBookings += row._count._all;
    }

    const salesByListingMap = new Map<
      string,
      {
        listingId: string;
        slug: string;
        title: string;
        bookingsCount: number;
        ticketsSold: number;
        gmvPaise: number;
        commissionPaise: number;
      }
    >();

    for (const b of confirmedBookings) {
      const existing = salesByListingMap.get(b.listingId) ?? {
        listingId: b.listing.id,
        slug: b.listing.slug,
        title: b.listing.title,
        bookingsCount: 0,
        ticketsSold: 0,
        gmvPaise: 0,
        commissionPaise: 0,
      };
      existing.bookingsCount += 1;
      existing.ticketsSold += b.items.reduce((s, item) => s + item.quantity, 0);
      existing.gmvPaise += b.totalPaise;
      existing.commissionPaise += b.commissionPaise;
      salesByListingMap.set(b.listingId, existing);
    }

    const eventWiseSales = Array.from(salesByListingMap.values()).sort(
      (a, b) => b.gmvPaise - a.gmvPaise,
    );

    const funnelStats: Record<string, number> = {};
    for (const item of funnelCounts) {
      funnelStats[item.eventName] = item._count._all;
    }

    return NextResponse.json({
      ok: true,
      summary: {
        totalBookings,
        confirmedBookings: confirmedAggregate._count._all,
        totalGmvPaise: confirmedAggregate._sum.totalPaise ?? 0,
        totalCommissionPaise: confirmedAggregate._sum.commissionPaise ?? 0,
        totalOrganizerPayablePaise:
          confirmedAggregate._sum.organizerPayablePaise ?? 0,
        bookingsByStatus: statusSummary,
      },
      eventWiseSales,
      upcomingEvents: upcomingListings.map((l) => ({
        id: l.id,
        slug: l.slug,
        title: l.title,
        status: l.status,
        city: l.city,
        locality: l.locality,
        startAt: l.startAt?.toISOString() ?? null,
        totalInventory: l.options.reduce((s, o) => s + o.totalInventory, 0),
        soldCount: l.options.reduce((s, o) => s + o.soldCount, 0),
      })),
      funnelStats,
    });
  } catch (error) {
    return handleApiError(error, "api/admin/dashboard");
  }
}
