import Link from "next/link";
import {
  Building2,
  CalendarDays,
  ChevronDown,
  Disc3,
  FileCheck2,
  Headset,
  Info,
  MapPin,
  Mic2,
  QrCode,
  ShieldCheck,
  Sparkles,
  Ticket,
  Trees,
} from "lucide-react";
import { FunWindoLogo } from "@/components/brand/FunWindoLogo";
import { WhatsAppSupportButton } from "@/components/common/WhatsAppSupportButton";
import { EventCard } from "@/components/events/EventCard";
import { getHomepageData } from "@/lib/catalog-queries";

export const dynamic = "force-dynamic";

const WHY_BOOK_PILLARS = [
  {
    title: "Easy Online Booking",
    description:
      "Compare pass tiers, pick quantities, and check out on mobile in under two minutes without confusing steps.",
    icon: Ticket,
  },
  {
    title: "Verified Payment",
    description:
      "Every order is priced in INR from live inventory and confirmed only after cryptographic payment verification.",
    icon: ShieldCheck,
  },
  {
    title: "Clear Event Details",
    description:
      "Review venue addresses, timings, inclusions, age policies, and entry rules upfront before paying.",
    icon: FileCheck2,
  },
  {
    title: "Instant QR Tickets",
    description:
      "Receive unique signed QR passes immediately on screen, via downloadable PDF, Email, and WhatsApp.",
    icon: QrCode,
  },
  {
    title: "Dedicated Support",
    description:
      "Reach our Pune celebration concierge on WhatsApp or email before and throughout New Year’s Eve.",
    icon: Headset,
  },
] as const;

const HOMEPAGE_FAQS = [
  {
    question: "How do I receive my passes after completing payment?",
    answer:
      "Immediately after verified payment, your confirmation page displays unique scannable QR tickets for every pass along with a downloadable multi-page PDF. Delivery notifications are also dispatched via email and WhatsApp when opted in.",
  },
  {
    question: "Are convenience fees and GST shown before I pay?",
    answer:
      "Yes. On every event page and during checkout, FunWindo calculates ticket base price, platform convenience fee, and applicable GST transparently in INR before initiating payment.",
  },
  {
    question: "Do FunWindo QR tickets expose my personal details?",
    answer:
      "No. Each QR pass encodes only a signed opaque verification token. Your name, mobile number, and email are never embedded inside the QR payload and can only be checked at the venue by authenticated gate staff.",
  },
  {
    question: "How does FunWindo verify venues and organizers?",
    answer:
      "Organizers onboarded onto FunWindo must hold an active ticketing authorization agreement and venue safety/permit checklist review before listings can be published.",
  },
  {
    question: "What happens if an event is cancelled or I need pass help?",
    answer:
      "Event-specific cancellation rules appear on each listing and in our Cancellation & Refund Policy. If an authorized event is cancelled by the organizer, eligible refunds are processed back to the original payment method.",
  },
] as const;

function getSubcategoryIcon(slug: string) {
  switch (slug) {
    case "dj-nightclub":
      return Disc3;
    case "rooftop":
      return Building2;
    case "resort-farmhouse":
      return Trees;
    case "live-music":
      return Mic2;
    default:
      return Sparkles;
  }
}

export default async function HomePage() {
  const data = await getHomepageData();

  return (
    <div>
      {/* Festive Midnight Navy & Plum Hero */}
      <section className="fw-campaign-backdrop relative overflow-hidden border-b border-white/10 text-white">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-24 -top-24 h-96 w-96 rounded-full bg-[#1D4ED8]/20 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-24 left-1/4 h-80 w-80 rounded-full bg-[#F97316]/12 blur-3xl"
        />

        <div className="relative mx-auto max-w-7xl px-4 py-12 sm:px-6 sm:py-16 lg:grid lg:grid-cols-12 lg:items-center lg:gap-10 lg:px-8 lg:py-20">
          <div className="lg:col-span-7">
            <div className="inline-flex items-center gap-2.5 rounded-full border border-[#E2B74B]/35 bg-[#1A1038]/85 px-3.5 py-1.5 text-xs font-medium text-[#E2B74B] backdrop-blur-sm sm:text-sm">
              <FunWindoLogo variant="light" iconOnly size="sm" />
              <span>Luxury Is Finding You.</span>
            </div>

            <h1 className="mt-5 font-display text-4xl font-bold leading-[1.08] tracking-tight text-white sm:text-5xl lg:text-[3.35rem]">
              Celebrate New Year 2027 in Style!
            </h1>

            <p className="mt-5 max-w-2xl text-base leading-relaxed text-slate-200 sm:text-lg">
              Discover Pune’s DJ nights, rooftop celebrations, resort parties
              and live music events. Find your perfect celebration and book your
              passes online.
            </p>

            <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:items-center">
              <Link
                href="/new-year-pune"
                className="inline-flex min-h-[48px] items-center justify-center rounded-xl bg-[#F97316] px-6 py-3 text-base font-semibold text-white shadow-lg shadow-orange-950/30 transition hover:bg-[#EA580C]"
              >
                Explore New Year Events
              </Link>
              <a
                href="#featured-events"
                className="inline-flex min-h-[48px] items-center justify-center rounded-xl border border-white/25 bg-white/10 px-6 py-3 text-base font-semibold text-white backdrop-blur-sm transition hover:bg-white/18"
              >
                Book Your Pass
              </a>
            </div>

            <div className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-2.5 border-t border-white/10 pt-6 text-xs font-medium text-slate-300 sm:text-sm">
              <span className="inline-flex items-center gap-2">
                <CalendarDays
                  className="h-4 w-4 text-[#E2B74B]"
                  aria-hidden="true"
                />
                <span>31 December 2026 · Pune</span>
              </span>
              <span className="inline-flex items-center gap-2">
                <Sparkles
                  className="h-4 w-4 text-[#F97316]"
                  aria-hidden="true"
                />
                <span>
                  {data.totalPublishedEvents} Curated{" "}
                  {data.totalPublishedEvents === 1 ? "Event" : "Events"}
                </span>
              </span>
              <span className="inline-flex items-center gap-2">
                <QrCode
                  className="h-4 w-4 text-[#93C5FD]"
                  aria-hidden="true"
                />
                <span>Instant Signed QR Passes</span>
              </span>
            </div>
          </div>

          <div className="mt-10 lg:col-span-5 lg:mt-0">
            <div className="relative overflow-hidden rounded-3xl border border-[#E2B74B]/30 bg-gradient-to-br from-[#1A1038]/95 via-[#090F24]/95 to-[#101B44]/95 p-6 shadow-2xl">
              <div className="flex items-center justify-between gap-3 border-b border-white/10 pb-4">
                <div>
                  <p className="text-xs font-medium text-[#E2B74B]">
                    Pune Flagship Edition
                  </p>
                  <p className="mt-0.5 font-display text-xl font-semibold text-white">
                    New Year’s Eve 2027
                  </p>
                </div>
                <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-[#E2B74B]/40 bg-[#090F24]">
                  <svg
                    viewBox="0 0 36 36"
                    className="h-7 w-7"
                    fill="none"
                    aria-hidden="true"
                  >
                    <path
                      d="M8 28V16C8 10.477 12.477 6 18 6C23.523 6 28 10.477 28 16V28H8Z"
                      fill="#1D4ED8"
                      stroke="#E2B74B"
                      strokeWidth="1.5"
                    />
                    <path
                      d="M11 27V21.5C11 17.634 14.134 14.5 18 14.5C21.866 14.5 25 17.634 25 21.5V27H11Z"
                      fill="#F97316"
                    />
                    <path
                      d="M18 9L18.75 10.75L20.5 11.5L18.75 12.25L18 14L17.25 12.25L15.5 11.5L17.25 10.75L18 9Z"
                      fill="#FFFFFF"
                    />
                  </svg>
                </div>
              </div>

              <div className="mt-5 space-y-3 text-sm text-slate-200">
                <p className="leading-relaxed text-slate-300">
                  Browse verified Pune venues across top neighbourhoods and
                  reserve passes with real-time inventory locking.
                </p>

                {data.localities.length > 0 && (
                  <div>
                    <p className="mb-2 text-xs font-medium text-slate-400">
                      Active Pune Neighbourhoods
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {data.localities.map((locality) => (
                        <Link
                          key={locality}
                          href={`/new-year-pune?locality=${encodeURIComponent(locality)}`}
                          className="inline-flex min-h-[36px] items-center gap-1.5 rounded-full border border-white/15 bg-white/5 px-3 py-1 text-xs font-medium text-slate-100 transition hover:border-[#E2B74B]/60 hover:bg-white/12"
                        >
                          <MapPin
                            className="h-3 w-3 text-[#F97316]"
                            aria-hidden="true"
                          />
                          <span>{locality}</span>
                        </Link>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              <div className="mt-6 flex items-center justify-between gap-3 rounded-2xl border border-white/10 bg-white/5 px-4 py-3 text-xs">
                <span className="text-slate-300">
                  Passes backed by encrypted QR validation
                </span>
                <Link
                  href="/new-year-pune"
                  className="shrink-0 font-semibold text-[#E2B74B] underline decoration-[#E2B74B]/50 underline-offset-2 hover:text-white"
                >
                  Browse All
                </Link>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Four Categories (DB-driven Event Subcategories) */}
      <section className="border-b border-slate-200 bg-[#F8FAFC] py-12 sm:py-16">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <h2 className="font-display text-2xl font-bold text-[#090F24] sm:text-3xl">
                Celebration Styles in Pune
              </h2>
              <p className="mt-1.5 text-sm text-slate-600 sm:text-base">
                Pick the setting that matches your New Year’s Eve plan.
              </p>
            </div>
            <Link
              href="/new-year-pune"
              className="inline-flex min-h-[40px] items-center text-sm font-semibold text-[#1D4ED8] hover:underline"
            >
              View full Pune catalog
            </Link>
          </div>

          <div className="mt-7 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {data.categories.map((category) => {
              const Icon = getSubcategoryIcon(category.slug);
              const count = category.listingCount ?? 0;
              return (
                <Link
                  key={category.id}
                  href={`/new-year-pune?subcategory=${encodeURIComponent(category.slug)}`}
                  className="group flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition hover:-translate-y-0.5 hover:border-[#1D4ED8]/40 hover:shadow-md"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#090F24] text-[#E2B74B] transition group-hover:bg-[#1D4ED8] group-hover:text-white">
                      <Icon className="h-5 w-5" aria-hidden="true" />
                    </div>
                    <span className="fw-tabular rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-700">
                      {count} {count === 1 ? "Event" : "Events"}
                    </span>
                  </div>
                  <div className="mt-4">
                    <h3 className="font-display text-lg font-semibold text-[#090F24] group-hover:text-[#1D4ED8]">
                      {category.name}
                    </h3>
                    <p className="mt-1 text-xs font-medium text-slate-500">
                      Filter Pune NYE 2027 listings
                    </p>
                  </div>
                </Link>
              );
            })}
          </div>
        </div>
      </section>

      {/* Featured Events Grid */}
      <section id="featured-events" className="bg-white py-14 sm:py-18">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <h2 className="font-display text-2xl font-bold text-[#090F24] sm:text-3xl">
                Featured New Year 2027 Celebrations
              </h2>
              <p className="mt-1.5 text-sm text-slate-600 sm:text-base">
                Live pass availability, verified venues, and starting INR prices
                across Pune.
              </p>
            </div>
            <Link
              href="/new-year-pune"
              className="inline-flex min-h-[44px] shrink-0 items-center justify-center rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-[#090F24] transition hover:border-[#1D4ED8] hover:text-[#1D4ED8]"
            >
              Filter All Events
            </Link>
          </div>

          {false && data.hasSampleListings && (
            <div className="mt-6 flex items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50/75 p-4 text-xs leading-relaxed text-amber-950 sm:text-sm">
              <Info
                className="mt-0.5 h-4 w-4 shrink-0 text-amber-700"
                aria-hidden="true"
              />
              <p>
                <strong>Illustrative Sample Catalog:</strong> Listings marked{" "}
                <em>Sample Preview Listing</em> are pre-seeded Pune New Year
                2027 demonstrations. Organizers, prices, inventory, and status
                can be edited or unpublished from the Admin Console.
              </p>
            </div>
          )}

          {data.featuredEvents.length > 0 ? (
            <div className="mt-8 grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
              {data.featuredEvents.map((listing, idx) => (
                <EventCard
                  key={listing.id}
                  listing={listing}
                  priority={idx < 3}
                />
              ))}
            </div>
          ) : (
            <div className="mt-8 rounded-2xl border border-slate-200 bg-[#F8FAFC] p-8 text-center">
              <h3 className="font-display text-xl font-semibold text-[#090F24]">
                Events are being curated
              </h3>
              <p className="mt-2 text-sm text-slate-600">
                Verified New Year 2027 celebrations will appear here once
                published by our team.
              </p>
              <div className="mt-5">
                <WhatsAppSupportButton label="Inquire on WhatsApp" />
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Why Book with FunWindo (5 Pillars) */}
      <section className="border-y border-slate-200 bg-[#F8FAFC] py-14 sm:py-16">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="max-w-2xl">
            <h2 className="font-display text-2xl font-bold text-[#090F24] sm:text-3xl">
              Why Book with FunWindo
            </h2>
            <p className="mt-2 text-sm text-slate-600 sm:text-base">
              Engineered for transparent pricing, reliable inventory locking,
              and rapid gate check-in on celebration night.
            </p>
          </div>

          <div className="mt-8 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-5">
            {WHY_BOOK_PILLARS.map((pillar) => {
              const Icon = pillar.icon;
              return (
                <div
                  key={pillar.title}
                  className="flex flex-col rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
                >
                  <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-blue-50 text-[#1D4ED8]">
                    <Icon className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <h3 className="mt-4 font-display text-lg font-semibold text-[#090F24]">
                    {pillar.title}
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-slate-600">
                    {pillar.description}
                  </p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Trust, Organizer Authorization & FAQ */}
      <section className="bg-white py-14 sm:py-18">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="grid gap-10 lg:grid-cols-12">
            <div className="lg:col-span-5">
              <div className="rounded-3xl bg-[#090F24] p-6 text-white shadow-xl sm:p-8">
                <div className="inline-flex items-center gap-2 rounded-full border border-[#E2B74B]/35 bg-[#1A1038] px-3 py-1 text-xs font-medium text-[#E2B74B]">
                  <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Trust &amp; Organizer Verification</span>
                </div>

                <h2 className="mt-4 font-display text-2xl font-bold text-white sm:text-3xl">
                  Built on Verified Venue Partnerships
                </h2>
                <p className="mt-3 text-sm leading-relaxed text-slate-300">
                  Every organizer listed on FunWindo undergoes authorization
                  agreement verification and safety compliance checks before
                  passes go on sale.
                </p>

                <div className="mt-6 space-y-3 border-t border-white/10 pt-5 text-sm text-slate-200">
                  <p>
                    Need pass retrieval help or venue entry guidance? Our Pune
                    concierge desk responds via WhatsApp and email.
                  </p>
                  <div className="flex flex-wrap gap-3 pt-1">
                    <WhatsAppSupportButton
                      label="WhatsApp Concierge"
                      context="homepage_trust_section"
                    />
                    <Link
                      href="/contact"
                      className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-white/20 bg-white/10 px-4 py-2 text-sm font-semibold text-white transition hover:bg-white/20"
                    >
                      Contact Support
                    </Link>
                  </div>
                </div>

                <div className="mt-6 flex flex-wrap gap-x-4 gap-y-2 border-t border-white/10 pt-5 text-xs text-slate-300">
                  <Link
                    href="/policies/terms"
                    className="underline decoration-slate-500 underline-offset-2 hover:text-white"
                  >
                    Terms &amp; Conditions
                  </Link>
                  <Link
                    href="/policies/privacy"
                    className="underline decoration-slate-500 underline-offset-2 hover:text-white"
                  >
                    Privacy Policy
                  </Link>
                  <Link
                    href="/policies/refund"
                    className="underline decoration-slate-500 underline-offset-2 hover:text-white"
                  >
                    Refund Policy
                  </Link>
                </div>
              </div>
            </div>

            <div className="lg:col-span-7">
              <h2 className="font-display text-2xl font-bold text-[#090F24] sm:text-3xl">
                Frequently Asked Questions
              </h2>
              <p className="mt-2 text-sm text-slate-600 sm:text-base">
                Everything you need to know before booking your New Year 2027
                passes.
              </p>

              <div className="mt-6 space-y-3">
                {HOMEPAGE_FAQS.map((faq) => (
                  <details
                    key={faq.question}
                    className="group rounded-2xl border border-slate-200 bg-[#F8FAFC] p-4 transition open:border-[#1D4ED8]/30 open:bg-white open:shadow-sm sm:p-5"
                  >
                    <summary className="flex cursor-pointer list-none items-center justify-between gap-3 text-left font-display text-base font-semibold text-[#090F24] sm:text-lg [&::-webkit-details-marker]:hidden">
                      <span>{faq.question}</span>
                      <ChevronDown
                        className="h-5 w-5 shrink-0 text-slate-500 transition-transform duration-200 group-open:rotate-180 group-open:text-[#1D4ED8]"
                        aria-hidden="true"
                      />
                    </summary>
                    <p className="mt-3 border-t border-slate-200/80 pt-3 text-sm leading-relaxed text-slate-600">
                      {faq.answer}
                    </p>
                  </details>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
