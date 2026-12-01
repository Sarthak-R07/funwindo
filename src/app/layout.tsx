import type { Metadata, Viewport } from "next";
import { Fraunces, Plus_Jakarta_Sans } from "next/font/google";
import { SiteChrome } from "@/components/layout/SiteChrome";
import { getPublicNavigationCategories } from "@/lib/catalog-queries";
import "./globals.css";

const fraunces = Fraunces({
  subsets: ["latin"],
  weight: ["500", "600", "700"],
  variable: "--font-display",
  display: "swap",
});

const plusJakartaSans = Plus_Jakarta_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-sans",
  display: "swap",
});

function resolveSiteUrl(): URL {
  const raw = process.env.NEXT_PUBLIC_SITE_URL || "https://funwindo.com";
  try {
    return new URL(raw);
  } catch {
    return new URL("https://funwindo.com");
  }
}

export const metadata: Metadata = {
  metadataBase: resolveSiteUrl(),
  title: {
    default: "FunWindo.com | Luxury Is Finding You.",
    template: "%s | FunWindo.com",
  },
  description:
    "Discover curated Pune New Year 2027 celebrations, verified venues, instant QR passes, and seamless mobile-first booking. Luxury Is Finding You.",
  icons: {
    icon: "/logo-funwindo.svg",
  },
  openGraph: {
    type: "website",
    locale: "en_IN",
    siteName: "FunWindo.com",
    title: "FunWindo.com | Luxury Is Finding You.",
    description:
      "Curated New Year 2027 celebrations in Pune and beyond, backed by verified organizers and encrypted QR passes.",
    images: [
      {
        url: "/logo-funwindo.svg",
        width: 320,
        height: 96,
        alt: "FunWindo.com — Luxury Is Finding You.",
      },
    ],
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#090F24",
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const categories = await getPublicNavigationCategories();

  return (
    <html
      lang="en"
      className={`${fraunces.variable} ${plusJakartaSans.variable}`}
    >
      <body className="min-h-screen bg-[var(--fw-surface)] font-sans text-[var(--fw-ink)] antialiased">
        <SiteChrome categories={categories}>{children}</SiteChrome>
      </body>
    </html>
  );
}
