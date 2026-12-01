import { NextResponse } from "next/server";
import { z } from "zod";
import { Prisma } from "@/generated/prisma/client";
import { AuthorizationStatus, CommissionType } from "@/generated/prisma/enums";
import {
  handleApiError,
  parseJsonBody,
  redactOrganizerForRole,
  sanitizeOrganizerForAudit,
} from "@/lib/api-helpers";
import { writeAuditLog } from "@/lib/audit";
import { AuthError, hasPermission, requirePermission } from "@/lib/auth";
import prisma from "@/lib/prisma";
import { getClientIp } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

const createOrganizerSchema = z.object({
  legalName: z.string().trim().min(2).max(160),
  brandName: z.string().trim().min(2).max(160),
  contactName: z.string().trim().min(2).max(120),
  contactEmail: z.string().trim().email().max(150).transform((v) => v.toLowerCase()),
  contactPhone: z.string().trim().min(8).max(20),
  authorizationStatus: z
    .nativeEnum(AuthorizationStatus)
    .optional()
    .default(AuthorizationStatus.PENDING),
  authorizationRef: z.string().trim().max(120).optional().nullable(),
  agreementSignedAt: z.string().datetime().optional().nullable(),
  commissionType: z
    .nativeEnum(CommissionType)
    .optional()
    .default(CommissionType.PERCENTAGE),
  commissionValue: z.number().int().min(0).max(1_000_000).optional().default(1000),
  kycStatus: z.string().trim().min(2).max(40).optional().default("PENDING"),
  permissionsChecklist: z.record(z.string(), z.unknown()).optional().default({}),
  bankDetailsEncrypted: z.record(z.string(), z.unknown()).optional().nullable(),
  isActive: z.boolean().optional().default(true),
});

export async function GET(request: Request) {
  try {
    const actor = await requirePermission("organizers:view", request);

    const organizers = await prisma.organizer.findMany({
      orderBy: [{ isActive: "desc" }, { createdAt: "desc" }],
      include: {
        _count: {
          select: { listings: true, bookings: true },
        },
      },
    });

    return NextResponse.json({
      ok: true,
      organizers: organizers.map((org) => {
        const redacted = redactOrganizerForRole(org, actor.role);
        return {
          ...redacted,
          listingsCount: org._count.listings,
          bookingsCount: org._count.bookings,
          agreementSignedAt: org.agreementSignedAt?.toISOString() ?? null,
          createdAt: org.createdAt.toISOString(),
          updatedAt: org.updatedAt.toISOString(),
        };
      }),
    });
  } catch (error) {
    return handleApiError(error, "api/admin/organizers");
  }
}

export async function POST(request: Request) {
  try {
    const actor = await requirePermission("organizers:manage", request);
    const parsedJson = await parseJsonBody(request);
    if (!parsedJson.ok) {
      return parsedJson.response;
    }

    const input = createOrganizerSchema.parse(parsedJson.data);
    if (
      input.bankDetailsEncrypted !== undefined &&
      input.bankDetailsEncrypted !== null &&
      !hasPermission(actor.role, "organizers:bank_view")
    ) {
      throw new AuthError(
        `Role ${actor.role} lacks required permission: organizers:bank_view`,
        403,
      );
    }

    const ipAddress = getClientIp(request);

    const created = await prisma.$transaction(async (tx) => {
      const org = await tx.organizer.create({
        data: {
          legalName: input.legalName,
          brandName: input.brandName,
          contactName: input.contactName,
          contactEmail: input.contactEmail,
          contactPhone: input.contactPhone,
          authorizationStatus: input.authorizationStatus,
          authorizationRef: input.authorizationRef ?? null,
          agreementSignedAt: input.agreementSignedAt
            ? new Date(input.agreementSignedAt)
            : null,
          commissionType: input.commissionType,
          commissionValue: input.commissionValue,
          kycStatus: input.kycStatus,
          permissionsChecklist: input.permissionsChecklist as Prisma.InputJsonValue,
          bankDetailsEncrypted:
            input.bankDetailsEncrypted === undefined ||
            input.bankDetailsEncrypted === null
              ? Prisma.JsonNull
              : (input.bankDetailsEncrypted as Prisma.InputJsonValue),
          isActive: input.isActive,
        },
      });

      await writeAuditLog(tx, {
        actorUserId: actor.id,
        entityType: "Organizer",
        entityId: org.id,
        action: "ORGANIZER_CREATED",
        afterJson: sanitizeOrganizerForAudit(org),
        ipAddress,
      });

      return org;
    });

    const redacted = redactOrganizerForRole(created, actor.role);
    return NextResponse.json(
      {
        ok: true,
        organizer: {
          ...redacted,
          agreementSignedAt: created.agreementSignedAt?.toISOString() ?? null,
          createdAt: created.createdAt.toISOString(),
          updatedAt: created.updatedAt.toISOString(),
        },
      },
      { status: 201 },
    );
  } catch (error) {
    return handleApiError(error, "api/admin/organizers");
  }
}
