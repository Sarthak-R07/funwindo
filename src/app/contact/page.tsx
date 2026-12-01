import type { Metadata } from "next";
import Link from "next/link";
import { Building2, Clock, Mail, MapPin, ShieldCheck } from "lucide-react";
import { PolicyMarkdown } from "@/components/common/PolicyMarkdown";
import { WhatsAppSupportButton } from "@/components/common/WhatsAppSupportButton";
import { getSitePolicyByKey } from "@/lib/catalog-queries";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Contact & Concierge Support",
  description:
    "Reach FunWindo customer support for pass retrieval, venue rules, payment help, or organizer onboarding inquiries in Pune.",
};

export default async function ContactPage() {
  const supportPolicy = await getSitePolicyByKey("SUPPORT");

  return (
    <div className="bg-[#F8FAFC] py-10 sm:py-14">
      <div className="mx-auto max-w-5xl px-4 sm:px-6 lg:px-8">
        <div className="overflow-hidden rounded-3xl bg-[#090F24] p-7 text-white shadow-xl sm:p-10">
          <p className="text-sm font-medium text-[#E2B74B]">
            Customer &amp; Organizer Helpdesk
          </p>
          <h1 className="mt-2 font-display text-3xl font-bold sm:text-4xl">
            {supportPolicy?.title ?? "Contact FunWindo Support"}
          </h1>
          <p className="mt-3 max-w-2xl text-sm leading-relaxed text-slate-300 sm:text-base">
            Get instant help with your digital QR passes, booking confirmations,
            event rules, or listing your upcoming celebration on FunWindo.
          </p>
        </div>

        <div className="mt-8 grid gap-6 lg:grid-cols-12">
          <div className="space-y-6 lg:col-span-7">
            <article className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
              {supportPolicy ? (
                <PolicyMarkdown markdown={supportPolicy.contentMarkdown} />
              ) : (
                <p className="text-sm text-slate-600">
                  Support details can be configured from the Admin Console under
                  Site Policies (`SUPPORT`).
                </p>
              )}
            </article>

            <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
              <div className="flex items-start gap-3">
                <Building2
                  className="mt-0.5 h-6 w-6 shrink-0 text-[#F97316]"
                  aria-hidden="true"
                />
                <div>
                  <h2 className="font-display text-xl font-semibold text-[#090F24]">
                    Organizer &amp; Venue Partnerships
                  </h2>
                  <p className="mt-2 text-sm leading-relaxed text-slate-600">
                    Hosting a New Year’s Eve celebration, rooftop party, or
                    curated stay in Pune? Our partner desk handles authorization
                    agreements, safety checklists, and ticket setup.
                  </p>
                  <div className="mt-4 flex flex-wrap gap-3">
                    <WhatsAppSupportButton
                      label="Organizer Onboarding Desk"
                      message="Hi FunWindo team, I want to onboard an organizer/venue for listing on FunWindo."
                      context="contact_organizer_onboarding"
                    />
                    <a
                      href="mailto:support@funwindo.com?subject=Organizer%20Partnership%20Inquiry"
                      className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-[#090F24] transition hover:bg-slate-50"
                    >
                      <Mail className="h-4 w-4" aria-hidden="true" />
                      <span>Email Partner Team</span>
                    </a>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <aside className="space-y-5 lg:col-span-5">
            <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
              <h2 className="font-display text-xl font-semibold text-[#090F24]">
                Direct Channels
              </h2>

              <div className="mt-5 space-y-4 text-sm">
                <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4">
                  <p className="font-semibold text-emerald-950">
                    WhatsApp Concierge (Fastest)
                  </p>
                  <p className="mt-1 text-xs text-emerald-900">
                    Share your Booking Reference (`FW-...`) for immediate pass
                    resend or venue guidance.
                  </p>
                  <div className="mt-3">
                    <WhatsAppSupportButton
                      label="Message on WhatsApp"
                      context="contact_card"
                    />
                  </div>
                </div>

                <div className="flex items-start gap-3 rounded-2xl border border-slate-200 bg-slate-50 p-4">
                  <Mail
                    className="mt-0.5 h-5 w-5 shrink-0 text-[#1D4ED8]"
                    aria-hidden="true"
                  />
                  <div>
                    <p className="font-semibold text-[#090F24]">Email Support</p>
                    <a
                      href="mailto:support@funwindo.com"
                      className="mt-0.5 block text-[#1D4ED8] hover:underline"
                    >
                      support@funwindo.com
                    </a>
                  </div>
                </div>

                <div className="flex items-start gap-3 rounded-2xl border border-slate-200 bg-slate-50 p-4">
                  <Clock
                    className="mt-0.5 h-5 w-5 shrink-0 text-[#F97316]"
                    aria-hidden="true"
                  />
                  <div>
                    <p className="font-semibold text-[#090F24]">
                      IST Support Window
                    </p>
                    <p className="mt-0.5 text-slate-600">
                      Daily 10:00 AM – 11:00 PM IST (Extended till 2:30 AM IST on
                      31 Dec – 1 Jan)
                    </p>
                  </div>
                </div>

                <div className="flex items-start gap-3 rounded-2xl border border-slate-200 bg-slate-50 p-4">
                  <MapPin
                    className="mt-0.5 h-5 w-5 shrink-0 text-[#090F24]"
                    aria-hidden="true"
                  />
                  <div>
                    <p className="font-semibold text-[#090F24]">Operations Hub</p>
                    <p className="mt-0.5 text-slate-600">
                      Koregaon Park, Pune, Maharashtra
                    </p>
                  </div>
                </div>
              </div>
            </div>

            <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
              <div className="flex items-center gap-2 text-[#090F24]">
                <ShieldCheck className="h-5 w-5 text-[#1D4ED8]" aria-hidden="true" />
                <h3 className="font-display text-lg font-semibold">
                  Policy Documents
                </h3>
              </div>
              <ul className="mt-4 space-y-2.5 text-sm">
                <li>
                  <Link
                    href="/policies/terms"
                    className="font-medium text-[#1D4ED8] hover:underline"
                  >
                    Terms &amp; Conditions
                  </Link>
                </li>
                <li>
                  <Link
                    href="/policies/privacy"
                    className="font-medium text-[#1D4ED8] hover:underline"
                  >
                    Privacy Policy
                  </Link>
                </li>
                <li>
                  <Link
                    href="/policies/refund"
                    className="font-medium text-[#1D4ED8] hover:underline"
                  >
                    Cancellation &amp; Refund Policy
                  </Link>
                </li>
              </ul>
            </div>
          </aside>
        </div>
      </div>
    </div>
  );
}
