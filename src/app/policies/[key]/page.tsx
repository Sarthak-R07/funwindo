import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { FileText } from "lucide-react";
import { PolicyMarkdown } from "@/components/common/PolicyMarkdown";
import { WhatsAppSupportButton } from "@/components/common/WhatsAppSupportButton";
import {
  getAllSitePolicySummaries,
  getSitePolicyByKey,
} from "@/lib/catalog-queries";
import { formatIstDateTime } from "@/lib/catalog-types";

export const dynamic = "force-dynamic";

interface PolicyPageProps {
  params: Promise<{ key: string }>;
}

export async function generateMetadata({
  params,
}: PolicyPageProps): Promise<Metadata> {
  const { key } = await params;
  const policy = await getSitePolicyByKey(key);
  if (!policy) {
    return {
      title: "Policy Not Found",
    };
  }
  return {
    title: policy.title,
    description: `${policy.title} for FunWindo.com event discovery and digital QR ticketing.`,
  };
}

export default async function PolicyPage({ params }: PolicyPageProps) {
  const { key } = await params;
  const [policy, allPolicies] = await Promise.all([
    getSitePolicyByKey(key),
    getAllSitePolicySummaries(),
  ]);

  if (!policy) {
    notFound();
  }

  return (
    <div className="bg-[#F8FAFC] py-10 sm:py-14">
      <div className="mx-auto max-w-4xl px-4 sm:px-6 lg:px-8">
        <div className="mb-6 flex flex-wrap items-center gap-2">
          {allPolicies.map((item) => {
            const active = item.key === policy.key;
            const href =
              item.key === "ABOUT"
                ? "/about"
                : item.key === "SUPPORT"
                  ? "/contact"
                  : `/policies/${item.key.toLowerCase()}`;
            return (
              <Link
                key={item.key}
                href={href}
                className={`inline-flex min-h-[40px] items-center rounded-xl border px-3.5 py-1.5 text-xs font-semibold transition sm:text-sm ${
                  active
                    ? "border-[#090F24] bg-[#090F24] text-white"
                    : "border-slate-200 bg-white text-slate-700 hover:border-[#1D4ED8]/40 hover:text-[#1D4ED8]"
                }`}
              >
                {item.title}
              </Link>
            );
          })}
        </div>

        <article className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-10">
          <div className="border-b border-slate-200 pb-6">
            <div className="inline-flex items-center gap-2 rounded-full bg-blue-50 px-3 py-1 text-xs font-semibold text-[#1D4ED8]">
              <FileText className="h-3.5 w-3.5" aria-hidden="true" />
              <span>FunWindo Policy Document</span>
            </div>
            <h1 className="mt-3 font-display text-3xl font-bold text-[#090F24] sm:text-4xl">
              {policy.title}
            </h1>
            <p className="mt-2 text-xs text-slate-500">
              Last updated: {formatIstDateTime(policy.updatedAt)}
            </p>
          </div>

          <div className="mt-6">
            <PolicyMarkdown markdown={policy.contentMarkdown} />
          </div>
        </article>

        <div className="mt-8 flex flex-col justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:flex-row sm:items-center">
          <p className="text-sm text-slate-600">
            Have a question about a specific event or refund status?
          </p>
          <div className="flex flex-wrap gap-2.5">
            <WhatsAppSupportButton
              label="WhatsApp Support"
              context={`policy_${policy.key.toLowerCase()}`}
            />
            <Link
              href="/new-year-pune"
              className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-[#090F24] transition hover:bg-slate-50"
            >
              Browse Events
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
