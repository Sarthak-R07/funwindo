import { NextResponse } from "next/server";
import { handleApiError } from "@/lib/api-helpers";
import { requirePermission } from "@/lib/auth";
import {
  buildCommissionReport,
  commissionReportToCsv,
} from "@/lib/finance-service";

export const dynamic = "force-dynamic";

function parseDateParam(raw: string | null): Date | undefined {
  if (!raw) {
    return undefined;
  }
  const d = new Date(raw);
  return Number.isNaN(d.getTime()) ? undefined : d;
}

export async function GET(request: Request) {
  try {
    await requirePermission("reports:commission", request);

    const url = new URL(request.url);
    const listingId = url.searchParams.get("listingId")?.trim() || undefined;
    const organizerId = url.searchParams.get("organizerId")?.trim() || undefined;
    const from = parseDateParam(url.searchParams.get("from"));
    const to = parseDateParam(url.searchParams.get("to"));
    const format = url.searchParams.get("format")?.trim().toLowerCase() ?? "json";

    const report = await buildCommissionReport({
      listingId,
      organizerId,
      from,
      to,
    });

    if (format === "csv") {
      const csv = commissionReportToCsv(report);
      return new NextResponse(csv, {
        status: 200,
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition":
            'attachment; filename="funwindo-commission-report.csv"',
          "Cache-Control": "no-store",
        },
      });
    }

    return NextResponse.json({
      ok: true,
      ...report,
    });
  } catch (error) {
    return handleApiError(error, "api/admin/reports/commission");
  }
}
