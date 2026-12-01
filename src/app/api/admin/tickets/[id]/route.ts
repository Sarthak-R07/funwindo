import { NextResponse } from "next/server";
import { z } from "zod";
import { BookingStatus, TicketStatus } from "@/generated/prisma/enums";
import { handleApiError, parseJsonBody } from "@/lib/api-helpers";
import { writeAuditLog } from "@/lib/audit";
import { requirePermission } from "@/lib/auth";
import prisma from "@/lib/prisma";
import { generateTicketCode, signTicketToken } from "@/lib/qr-token";
import { getClientIp } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

const ticketActionSchema = z.object({
  action: z.enum(["REVOKE", "REISSUE"]),
  reason: z.string().trim().min(3, "Mandatory audit reason must be at least 3 characters").max(500),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const actor = await requirePermission("tickets:revoke_reissue", request);
    const { id } = await context.params;
    const parsedJson = await parseJsonBody(request);
    if (!parsedJson.ok) {
      return parsedJson.response;
    }

    const input = ticketActionSchema.parse(parsedJson.data);
    const ipAddress = getClientIp(request);
    const now = new Date();

    const outcome = await prisma.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT id FROM "Ticket" WHERE id = ${id} FOR UPDATE
      `;
      if (locked.length === 0) {
        return { status: "not_found" as const };
      }

      const ticket = await tx.ticket.findUniqueOrThrow({
        where: { id },
        include: {
          booking: {
            select: { id: true, bookingReference: true, status: true },
          },
        },
      });

      if (ticket.booking.status !== BookingStatus.CONFIRMED) {
        return {
          status: "conflict" as const,
          error: `Cannot ${input.action.toLowerCase()} ticket when booking is ${ticket.booking.status}`,
        };
      }

      if (input.action === "REVOKE") {
        if (
          ticket.status === TicketStatus.VOID ||
          ticket.status === TicketStatus.REFUNDED ||
          ticket.status === TicketStatus.CANCELLED
        ) {
          return {
            status: "conflict" as const,
            error: `Ticket is already ${ticket.status}`,
          };
        }

        const revoked = await tx.ticket.update({
          where: { id: ticket.id },
          data: {
            status: TicketStatus.VOID,
            revokedAt: now,
            revokeReason: input.reason,
          },
          select: {
            id: true,
            ticketCode: true,
            status: true,
            entitlementCount: true,
            revokedAt: true,
            revokeReason: true,
          },
        });

        await writeAuditLog(tx, {
          actorUserId: actor.id,
          entityType: "Ticket",
          entityId: ticket.id,
          action: "TICKET_REVOKED",
          beforeJson: {
            ticketCode: ticket.ticketCode,
            status: ticket.status,
            bookingId: ticket.bookingId,
          },
          afterJson: {
            ticketCode: revoked.ticketCode,
            status: revoked.status,
            reason: input.reason,
          },
          ipAddress,
        });

        return { status: "revoked" as const, revokedTicket: revoked };
      }

      // REISSUE
      if (ticket.status !== TicketStatus.ISSUED) {
        return {
          status: "conflict" as const,
          error: `Only ISSUED passes can be reissued (current status: ${ticket.status})`,
        };
      }

      const voidedOld = await tx.ticket.update({
        where: { id: ticket.id },
        data: {
          status: TicketStatus.VOID,
          revokedAt: now,
          revokeReason: `Reissued: ${input.reason}`,
        },
        select: {
          id: true,
          ticketCode: true,
          status: true,
          revokedAt: true,
          revokeReason: true,
        },
      });

      const newTicketCode = generateTicketCode();
      const signed = signTicketToken({ ticketCode: newTicketCode });

      const reissued = await tx.ticket.create({
        data: {
          ticketCode: newTicketCode,
          bookingId: ticket.bookingId,
          bookingItemId: ticket.bookingItemId,
          optionId: ticket.optionId,
          signedToken: signed.token,
          tokenNonce: signed.nonce,
          entitlementCount: ticket.entitlementCount,
          status: TicketStatus.ISSUED,
        },
        select: {
          id: true,
          ticketCode: true,
          status: true,
          entitlementCount: true,
          createdAt: true,
        },
      });

      await writeAuditLog(tx, {
        actorUserId: actor.id,
        entityType: "Ticket",
        entityId: ticket.id,
        action: "TICKET_REISSUED",
        beforeJson: {
          ticketId: ticket.id,
          ticketCode: ticket.ticketCode,
          status: ticket.status,
        },
        afterJson: {
          voidedTicketId: voidedOld.id,
          newTicketId: reissued.id,
          newTicketCode: reissued.ticketCode,
          reason: input.reason,
        },
        ipAddress,
      });

      return {
        status: "reissued" as const,
        revokedTicket: voidedOld,
        newTicket: reissued,
      };
    });

    if (outcome.status === "not_found") {
      return NextResponse.json(
        { ok: false, code: "NOT_FOUND", error: "Ticket not found" },
        { status: 404 },
      );
    }
    if (outcome.status === "conflict") {
      return NextResponse.json(
        { ok: false, code: "TICKET_STATE_CONFLICT", error: outcome.error },
        { status: 409 },
      );
    }
    if (outcome.status === "revoked") {
      return NextResponse.json({
        ok: true,
        action: "REVOKE",
        revokedTicket: {
          ...outcome.revokedTicket,
          revokedAt: outcome.revokedTicket.revokedAt?.toISOString() ?? null,
        },
      });
    }

    return NextResponse.json({
      ok: true,
      action: "REISSUE",
      revokedTicket: {
        ...outcome.revokedTicket,
        revokedAt: outcome.revokedTicket.revokedAt?.toISOString() ?? null,
      },
      newTicket: {
        ...outcome.newTicket,
        createdAt: outcome.newTicket.createdAt.toISOString(),
      },
    });
  } catch (error) {
    return handleApiError(error, "api/admin/tickets/[id]");
  }
}
