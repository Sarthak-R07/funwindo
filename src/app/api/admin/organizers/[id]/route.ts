import { NextResponse } from "next/server";
import { z } from "zod";
import { Prisma } from "@/generated/prisma/client";
import { AuthorizationStatus, CommissionType } from "@/generated/prisma/enums";
import {
  handleApiError,
  parseJsonBody,
  redactOrganizerForRole,
  requireAnyPermission,
  sanitizeOrganizerForAudit,
} from "@/lib/api-helpers";
import { writeAuditLog } from "@/lib/audit";
import { AuthError, hasPermission, requirePermission } from "@/lib/auth";
import prisma from "@/lib/prisma";
import { getClientIp } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

const patchOrganizerSchema = z.object({
  legalName: z.string().trim().min(2).max(160).optional(),
  brandName: z.string().trim().min(2).max(160).optional(),
  contactName: z.string().trim().min(2).max(120).optional(),
  contactEmail: z
    .string()
    .trim()
    .email()
    .max(150)
    .transform((v) => v.toLowerCase())
    .optional(),
  contactPhone: z.string().trim().min(8).max(20).optional(),
  authorizationStatus: z.nativeEnum(AuthorizationStatus).optional(),
  authorizationRef: z.string().trim().max(120).optional().nullable(),
  agreementSignedAt: z.string().datetime().optional().nullable(),
  commissionType: z.nativeEnum(CommissionType).optional(),
  commissionValue: z.number().int().min(0).max(1_000_000).optional(),
  kycStatus: z.string().trim().min(2).max(40).optional(),
  permissionsChecklist: z.record(z.string(), z.unknown()).optional(),
  bankDetailsEncrypted: z.record(z.string(), z.unknown()).optional().nullable(),
  isActive: z.boolean().optional(),
});

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const actor = await requirePermission("organizers:view", request);
    const { id } = await context.params;

    const organizer = await prisma.organizer.findUnique({
      where: { id },
      include: {
        _count: { select: { listings: true, bookings: true } },
      },
    });

    if (!organizer) {
      return NextResponse.json(
        { ok: false, code: "NOT_FOUND", error: "Organizer not found" },
        { status: 404 },
      );
    }

    const redacted = redactOrganizerForRole(organizer, actor.role);
    return NextResponse.json({
      ok: true,
      organizer: {
        ...redacted,
        listingsCount: organizer._count.listings,
        bookingsCount: organizer._count.bookings,
        agreementSignedAt: organizer.agreementSignedAt?.toISOString() ?? null,
        createdAt: organizer.createdAt.toISOString(),
        updatedAt: organizer.updatedAt.toISOString(),
      },
    });
  } catch (error) {
    return handleApiError(error, "api/admin/organizers/[id]");
  }
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const actor = await requireAnyPermission(
      ["organizers:manage", "organizers:bank_view"],
      request,
    );
    const { id } = await context.params;
    const parsedJson = await parseJsonBody(request);
    if (!parsedJson.ok) {
      return parsedJson.response;
    }

    const input = patchOrganizerSchema.parse(parsedJson.data);

    const touchesBank = input.bankDetailsEncrypted !== undefined;
    const touchesGeneralOrgFields =
      input.legalName !== undefined ||
      input.brandName !== undefined ||
      input.contactName !== undefined ||
      input.contactEmail !== undefined ||
      input.contactPhone !== undefined ||
      input.authorizationStatus !== undefined ||
      input.authorizationRef !== undefined ||
      input.agreementSignedAt !== undefined ||
      input.kycStatus !== undefined ||
      input.permissionsChecklist !== undefined ||
      input.isActive !== undefined;

    if (touchesBank && !hasPermission(actor.role, "organizers:bank_view")) {
      throw new AuthError(
        `Role ${actor.role} lacks required permission: organizers:bank_view`,
        403,
      );
    }
    if (
      touchesGeneralOrgFields &&
      !hasPermission(actor.role, "organizers:manage")
    ) {
      throw new AuthError(
        `Role ${actor.role} lacks required permission: organizers:manage`,
        403,
      );
    }

    const ipAddress = getClientIp(request);

    const updated = await prisma.$transaction(async (tx) => {
      const before = await tx.organizer.findUnique({ where: { id } });
      if (!before) {
        return null;
      }

      const after = await tx.organizer.update({
        where: { id },
        data: {
          legalName: input.legalName,
          brandName: input.brandName,
          contactName: input.contactName,
          contactEmail: input.contactEmail,
          contactPhone: input.contactPhone,
          authorizationStatus: input.authorizationStatus,
          authorizationRef: input.authorizationRef,
          agreementSignedAt:
            input.agreementSignedAt === undefined
              ? undefined
              : input.agreementSignedAt
                ? new Date(input.agreementSignedAt)
                : null,
          commissionType: input.commissionType,
          commissionValue: input.commissionValue,
          kycStatus: input.kycStatus,
          permissionsChecklist:
            input.permissionsChecklist !== undefined
              ? (input.permissionsChecklist as Prisma.InputJsonValue)
              : undefined,
          bankDetailsEncrypted:
            input.bankDetailsEncrypted === undefined
              ? undefined
              : input.bankDetailsEncrypted === null
                ? Prisma.JsonNull
                : (input.bankDetailsEncrypted as Prisma.InputJsonValue),
          isActive: input.isActive,
        },
      });

      await writeAuditLog(tx, {
        actorUserId: actor.id,
        entityType: "Organizer",
        entityId: id,
        action: touchesBank ? "ORGANIZER_BANK_OR_TERMS_UPDATED" : "ORGANIZER_UPDATED",
        beforeJson: sanitizeOrganizerForAudit(before),
        afterJson: sanitizeOrganizerForAudit(after),
        ipAddress,
      });

      return after;
    });

    if (!updated) {
      return NextResponse.json(
        { ok: false, code: "NOT_FOUND", error: "Organizer not found" },
        { status: 404 },
      );
    }

    const redacted = redactOrganizerForRole(updated, actor.role);
    return NextResponse.json({
      ok: true,
      organizer: {
        ...redacted,
        agreementSignedAt: updated.agreementSignedAt?.toISOString() ?? null,
        createdAt: updated.createdAt.toISOString(),
        updatedAt: updated.updatedAt.toISOString(),
      },
    });
  } catch (error) {
    return handleApiError(error, "api/admin/organizers/[id]");
  }
}
