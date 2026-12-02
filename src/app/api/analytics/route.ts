import { NextResponse } from "next/server";
import { z } from "zod";
import { Prisma } from "@/generated/prisma/client";
import {
  handleApiError,
  parseJsonBody,
  rateLimitExceededResponse,
} from "@/lib/api-helpers";
import { isShowcasePreviewMode } from "@/lib/env";
import prisma from "@/lib/prisma";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

export const ALLOWED_ANALYTICS_EVENTS = [
  "page_view",
  "event_list_view",
  "event_view",
  "ticket_select",
  "checkout_start",
  "customer_details_submit",
  "payment_initiated",
  "payment_success",
  "payment_failed",
  "booking_confirmed",
  "ticket_download",
  "whatsapp_click",
  "share_click",
] as const;

const analyticsEventSchema = z.object({
  eventName: z.enum(ALLOWED_ANALYTICS_EVENTS),
  sessionId: z.string().trim().min(1).max(120),
  listingId: z.string().trim().max(80).optional().nullable(),
  optionId: z.string().trim().max(80).optional().nullable(),
  bookingReference: z.string().trim().max(40).optional().nullable(),
  utmSource: z.string().trim().max(120).optional().nullable(),
  utmMedium: z.string().trim().max(120).optional().nullable(),
  utmCampaign: z.string().trim().max(120).optional().nullable(),
  payload: z.record(z.string(), z.unknown()).optional(),
});

const PII_KEY_PATTERN =
  /email|phone|mobile|name|customer|token|password|secret|address|pan|aadhaar/i;
const EMAIL_VALUE_REGEX = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i;
const PHONE_VALUE_REGEX = /(?:\+91[\s-]?)?[6-9]\d{9}/;

function stripPiiFromPayload(value: unknown, depth = 0): unknown {
  if (depth > 4 || value === null || value === undefined) {
    return undefined;
  }
  if (typeof value === "string") {
    if (EMAIL_VALUE_REGEX.test(value) || PHONE_VALUE_REGEX.test(value)) {
      return "[REDACTED]";
    }
    return value.slice(0, 300);
  }
  if (typeof value === "number" || typeof value === "boolean") {
    return value;
  }
  if (Array.isArray(value)) {
    return value.slice(0, 25).map((item) => stripPiiFromPayload(item, depth + 1) ?? null);
  }
  if (typeof value === "object") {
    const clean: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (PII_KEY_PATTERN.test(k)) {
        continue;
      }
      const sanitized = stripPiiFromPayload(v, depth + 1);
      if (sanitized !== undefined) {
        clean[k] = sanitized;
      }
    }
    return clean;
  }
  return undefined;
}

export async function POST(request: Request) {
  const ip = getClientIp(request);
  const rateLimit = checkRateLimit({
    key: `analytics_ingest:${ip}`,
    limit: 120,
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
    const data = analyticsEventSchema.parse(parsedJson.data);
    if (isShowcasePreviewMode()) {
      return NextResponse.json({ ok: true, mode: "showcase" }, { status: 201 });
    }

    let verifiedListingId: string | null = null;
    if (data.listingId) {
      const exists = await prisma.listing.findUnique({
        where: { id: data.listingId },
        select: { id: true },
      });
      if (exists) {
        verifiedListingId = exists.id;
      }
    }

    const cleanPayload =
      (stripPiiFromPayload(data.payload ?? {}) as Prisma.InputJsonValue) ?? {};

    const created = await prisma.analyticsEvent.create({
      data: {
        eventName: data.eventName,
        sessionId: data.sessionId,
        listingId: verifiedListingId,
        optionId: data.optionId || null,
        bookingReference: data.bookingReference || null,
        utmSource: data.utmSource || null,
        utmMedium: data.utmMedium || null,
        utmCampaign: data.utmCampaign || null,
        payload: cleanPayload,
      },
      select: {
        id: true,
        eventName: true,
        createdAt: true,
      },
    });

    return NextResponse.json(
      {
        ok: true,
        event: {
          ...created,
          createdAt: created.createdAt.toISOString(),
        },
      },
      { status: 201 },
    );
  } catch (error) {
    return handleApiError(error, "api/analytics");
  }
}
