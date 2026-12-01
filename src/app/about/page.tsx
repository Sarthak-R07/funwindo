import type { Metadata } from "next";
import Link from "next/link";
import { Building2, QrCode, ShieldCheck, Sparkles } from "lucide-react";
import { PolicyMarkdown } from "@/components/common/PolicyMarkdown";
import { WhatsAppSupportButton } from "@/components/common/WhatsAppSupportButton";
import { getSitePolicyByKey } from "@/lib/catalog-queries";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "About FunWindo.com",
  description:
    "Learn about FunWindo.com — Luxury Is Finding You. Verified Pune New Year 2027 celebrations, transparent INR checkout, and encrypted digital QR ticketing.",
};

export default async function AboutPage() {
  const aboutPolicy = await getSitePolicyByKey("ABOUT");

  return (
    <div className="bg-[#F8FAFC] py-10 sm:py-14">
      <div className="mx-auto max-w-5xl px-4 sm:px-6 lg:px-8">
        <div className="overflow-hidden rounded-3xl bg-[#090F24] p-7 text-white shadow-xl sm:p-10">
          <p className="text-sm font-medium text-[#E2B74B]">
            Luxury Is Finding You.
          </p>
          <h1 className="mt-2 font-display text-3xl font-bold sm:text-4xl">
            {aboutPolicy?.title ?? "About FunWindo.com"}
          </h1>
          <p className="mt-3 max-w-2xl text-sm leading-relaxed text-slate-300 sm:text-base">
            Curated event discovery, verified venue partnerships, and
            cryptographically signed QR passes engineered for effortless
            celebrations in Pune and beyond.
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
            <Link
              href="/new-year-pune"
              className="inline-flex min-h-[44px] items-center justify-center rounded-xl bg-[#F97316] px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-[#EA580C]"
            >
              Explore Pune NYE 2027
            </Link>
            <Link
              href="/contact"
              className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-white/20 bg-white/10 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-white/20"
            >
              Contact &amp; Organizer Onboarding
            </Link>
          </div>
        </div>

        <div className="mt-8 grid gap-6 md:grid-cols-3">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <ShieldCheck className="h-6 w-6 text-[#1D4ED8]" aria-hidden="true" />
            <h2 className="mt-3 font-display text-lg font-semibold text-[#090F24]">
              Authorized Partners
            </h2>
            <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
              Only authorized venues and organizers with active compliance
              records can publish passes on FunWindo.
            </p>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <QrCode className="h-6 w-6 text-[#F97316]" aria-hidden="true" />
            <h2 className="mt-3 font-display text-lg font-semibold text-[#090F24]">
              Zero-PII QR Security
            </h2>
            <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
              Every digital pass carries an opaque HMAC-signed token verified by
              authenticated venue gate staff.
            </p>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <Sparkles className="h-6 w-6 text-[#E2B74B]" aria-hidden="true" />
            <h2 className="mt-3 font-display text-lg font-semibold text-[#090F24]">
              Built to Expand
            </h2>
            <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
              Launching with Pune NYE 2027 celebrations, architected to scale
              into curated stays, adventures, and experiences.
            </p>
          </div>
        </div>

        <article className="mt-8 rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-10">
          {aboutPolicy ? (
            <PolicyMarkdown markdown={aboutPolicy.contentMarkdown} />
          ) : (
            <p className="text-sm text-slate-600">
              About content can be configured in the Admin Console under Site
              Policies (`ABOUT`).
            </p>
          )}
        </article>

        <div className="mt-8 flex flex-col justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:flex-row sm:items-center">
          <div className="flex items-start gap-3">
            <Building2
              className="mt-0.5 h-6 w-6 shrink-0 text-[#1D4ED8]"
              aria-hidden="true"
            />
            <div>
              <h2 className="font-display text-lg font-semibold text-[#090F24]">
                Host Your Event or Venue on FunWindo
              </h2>
              <p className="mt-1 text-sm text-slate-600">
                Reach Pune celebration seekers with transparent commission
                reconciliation and fast QR gate check-in.
              </p>
            </div>
          </div>
          <WhatsAppSupportButton
            label="Partner via WhatsApp"
            message="Hi FunWindo Partnerships team, we would like to onboard our New Year 2027 venue/event."
            context="about_organizer_inquiry"
          />
        </div>
      </div>
    </div>
  );
}
