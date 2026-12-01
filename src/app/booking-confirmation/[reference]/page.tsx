import type { Metadata } from "next";
import { ConfirmationClient } from "@/components/booking/ConfirmationClient";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Booking Confirmation & Digital Passes",
  description:
    "View your verified FunWindo New Year 2027 digital QR passes, PDF download, and venue entry instructions.",
  robots: {
    index: false,
    follow: false,
  },
};

interface BookingConfirmationPageProps {
  params: Promise<{ reference: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export default async function BookingConfirmationPage({
  params,
  searchParams,
}: BookingConfirmationPageProps) {
  const [{ reference }, resolvedSearch] = await Promise.all([
    params,
    searchParams,
  ]);

  const rawToken = resolvedSearch.token;
  const initialToken = typeof rawToken === "string" ? rawToken : "";

  return (
    <ConfirmationClient reference={reference} initialToken={initialToken} />
  );
}
