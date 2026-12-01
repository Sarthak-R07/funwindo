import { Suspense } from "react";
import type { Metadata } from "next";
import { CheckoutClient } from "@/components/checkout/CheckoutClient";
import { getSitePoliciesByKeys } from "@/lib/catalog-queries";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Book Passes | Checkout",
  description:
    "Complete your FunWindo New Year 2027 pass booking with transparent INR pricing and verified payment.",
  robots: {
    index: false,
    follow: false,
  },
};

function BookingFallback() {
  return (
    <div className="mx-auto max-w-5xl px-4 py-12 sm:px-6 lg:px-8">
      <div className="rounded-3xl border border-slate-200 bg-white p-8 text-center text-sm font-medium text-slate-600 shadow-sm">
        Loading FunWindo booking checkout…
      </div>
    </div>
  );
}

export default async function BookingAliasPage() {
  const policies = await getSitePoliciesByKeys(["TERMS", "PRIVACY", "REFUND"]);

  return (
    <Suspense fallback={<BookingFallback />}>
      <CheckoutClient policies={policies} />
    </Suspense>
  );
}
