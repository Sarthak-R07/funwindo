import { NextResponse } from "next/server";
import { handleApiError } from "@/lib/api-helpers";
import { isShowcasePreviewMode } from "@/lib/env";
import prisma from "@/lib/prisma";
import { SHOWCASE_POLICIES } from "@/lib/showcase-data";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const keyParam = url.searchParams.get("key")?.trim().toUpperCase();

    if (isShowcasePreviewMode()) {
      if (keyParam) {
        const policy = SHOWCASE_POLICIES[keyParam];
        if (!policy) {
          return NextResponse.json(
            { ok: false, code: "POLICY_NOT_FOUND", error: "Policy not found" },
            { status: 404 },
          );
        }
        return NextResponse.json({ ok: true, policy });
      }
      return NextResponse.json({
        ok: true,
        policies: Object.values(SHOWCASE_POLICIES),
      });
    }

    if (keyParam) {
      const policy = await prisma.sitePolicy.findUnique({
        where: { key: keyParam },
        select: {
          key: true,
          title: true,
          contentMarkdown: true,
          updatedAt: true,
        },
      });
      if (!policy) {
        return NextResponse.json(
          { ok: false, code: "POLICY_NOT_FOUND", error: "Policy not found" },
          { status: 404 },
        );
      }
      return NextResponse.json({
        ok: true,
        policy: {
          ...policy,
          updatedAt: policy.updatedAt.toISOString(),
        },
      });
    }

    const policies = await prisma.sitePolicy.findMany({
      orderBy: { key: "asc" },
      select: {
        key: true,
        title: true,
        contentMarkdown: true,
        updatedAt: true,
      },
    });

    return NextResponse.json({
      ok: true,
      policies: policies.map((p) => ({
        ...p,
        updatedAt: p.updatedAt.toISOString(),
      })),
    });
  } catch (error) {
    return handleApiError(error, "api/policies");
  }
}
