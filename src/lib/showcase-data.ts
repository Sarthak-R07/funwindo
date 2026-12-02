import type {
  CatalogFacets,
  CategoryAttributeDefinition,
  PublicCategoryNavItem,
  PublicListingCardItem,
  PublicListingDetail,
  PublicOptionSummary,
  PublicSubcategoryItem,
} from "./catalog-types";

export const STATIC_SHOWCASE_BOOKING_KEY = "fw_static_showcase_bookings";

export interface ShowcaseFilterInput {
  city?: string | null;
  locality?: string | null;
  categorySlug?: string | null;
  subcategorySlug?: string | null;
  ticketType?: string | null;
  minPricePaise?: number | null;
  maxPricePaise?: number | null;
  date?: string | null;
  featured?: boolean;
  q?: string | null;
  sort?: string | null;
}

export const SHOWCASE_EVENT_ATTRIBUTE_SCHEMA: CategoryAttributeDefinition[] = [
  { key: "lineup", label: "Featured Artists / DJs", type: "text" },
  { key: "musicStyle", label: "Music Style", type: "text" },
  { key: "dressCode", label: "Dress Code", type: "text" },
  { key: "ageLimit", label: "Age Policy", type: "text" },
  { key: "poolsideAccess", label: "Poolside / Open-Air", type: "boolean" },
  { key: "inclusionsSummary", label: "Pass Inclusions", type: "text" },
];

export const SHOWCASE_EVENT_SUBCATEGORIES: PublicSubcategoryItem[] = [
  { id: "sub-dj", slug: "dj-nightclub", name: "DJ & Nightclub Parties", listingCount: 2 },
  { id: "sub-rooftop", slug: "rooftop", name: "Rooftop & Lounge Celebrations", listingCount: 2 },
  { id: "sub-resort", slug: "resort-farmhouse", name: "Resort & Farmhouse Parties", listingCount: 1 },
  { id: "sub-live", slug: "live-music", name: "Live Music & Gala Dinners", listingCount: 1 },
];

export const SHOWCASE_NAV_CATEGORIES: PublicCategoryNavItem[] = [
  {
    id: "cat-events",
    slug: "events",
    name: "Events & Celebrations",
    icon: "sparkles",
    defaultBookingType: "EVENT_TICKET",
    listingCount: 6,
  },
];

export const SHOWCASE_POLICIES: Record<
  string,
  { key: string; title: string; contentMarkdown: string; updatedAt: string }
> = {
  TERMS: {
    key: "TERMS",
    title: "Terms & Conditions",
    updatedAt: "2026-12-01T00:00:00.000Z",
    contentMarkdown: `# FunWindo.com Terms & Conditions

## 1. Platform Role
FunWindo.com operates as an authorized ticketing and event discovery platform connecting guests with verified Pune venue and event organizers.

## 2. Booking & Entry Rules
- All passes are valid strictly for the listed event, date, venue, and ticket category.
- A valid digital QR pass issued by FunWindo along with original government photo ID is mandatory for venue entry.
- Organizers reserve the right of admission in accordance with venue safety, dress code, and age regulations (typically 21+ where alcohol is served).

## 3. Pricing & Taxes
- Ticket prices, platform convenience fees, and applicable GST are displayed transparently prior to payment.
- Orders are confirmed only upon verified gateway payment confirmation.`,
  },
  PRIVACY: {
    key: "PRIVACY",
    title: "Privacy Policy",
    updatedAt: "2026-12-01T00:00:00.000Z",
    contentMarkdown: `# FunWindo.com Privacy Policy

## 1. Data We Collect
We collect only your name, 10-digit Indian mobile number, email address, and optional WhatsApp delivery opt-in required to issue and support your digital passes.

## 2. Payment & QR Security
- FunWindo never stores card numbers, CVV, or UPI PINs; payments run through compliant payment gateway checkout.
- Digital QR passes encode only a signed verification token and never expose personal information.`,
  },
  REFUND: {
    key: "REFUND",
    title: "Cancellation & Refund Policy",
    updatedAt: "2026-12-01T00:00:00.000Z",
    contentMarkdown: `# Cancellation & Refund Policy

## 1. Customer Cancellations
- Unless explicitly marked as refundable on the event listing, New Year's Eve passes are non-cancellable and non-transferable once confirmed.

## 2. Event Cancellation or Postponement
- If an authorized organizer cancels an event, eligible refunds are processed back to the original payment method within 5–7 business days.`,
  },
  SUPPORT: {
    key: "SUPPORT",
    title: "Customer Support & Gate Helpdesk",
    updatedAt: "2026-12-01T00:00:00.000Z",
    contentMarkdown: `# FunWindo Customer Support

Need help retrieving your QR pass, checking venue rules, or coordinating group tables?

- **Support Hours:** Daily 10:00 AM – 11:00 PM IST (Extended until 2:30 AM IST on 31 Dec – 1 Jan)
- **Email:** support@funwindo.com
- **WhatsApp Concierge:** +91 98220 00000
- **Headquarters:** Koregaon Park, Pune, Maharashtra`,
  },
  ABOUT: {
    key: "ABOUT",
    title: "About FunWindo.com",
    updatedAt: "2026-12-01T00:00:00.000Z",
    contentMarkdown: `# About FunWindo.com — Luxury Is Finding You.

FunWindo is Pune's curated celebration and experiences marketplace, engineered for effortless discovery, transparent checkout, and instant digital QR entry passes.

## Why Celebrate with FunWindo
- **Verified Venues & Organizers:** Every venue partner undergoes authorization and safety review before going live.
- **Instant Digital QR Passes:** Receive verified mobile passes immediately on screen, via PDF download, Email, and WhatsApp.
- **Zero Hidden Charges:** Itemized ticket pricing, convenience fee, and GST breakdown before you pay.`,
  },
};

function makeOption(input: {
  id: string;
  sku: string;
  name: string;
  description: string;
  inclusions: string[];
  pricePaise: number;
  feePaise: number;
  totalInventory: number;
  soldCount: number;
  minPerOrder?: number;
  maxPerOrder?: number;
  validityNote: string;
  comingSoon?: boolean;
}): PublicOptionSummary {
  const remaining = Math.max(0, input.totalInventory - input.soldCount);
  const availabilityLabel = input.comingSoon
    ? "Coming Soon"
    : remaining === 0
      ? "Sold Out"
      : "Booking Open";
  const canPurchase = !input.comingSoon && remaining > 0;
  const maxPerOrder = input.maxPerOrder ?? 6;
  return {
    id: input.id,
    sku: input.sku,
    name: input.name,
    description: input.description,
    inclusions: input.inclusions,
    pricePaise: input.pricePaise,
    taxRateBps: 1800,
    feePaise: input.feePaise,
    minPerOrder: input.minPerOrder ?? 1,
    maxPerOrder,
    validityNote: input.validityNote,
    saleStartAt: input.comingSoon ? "2026-12-20T06:30:00.000Z" : "2026-11-24T18:30:00.000Z",
    saleEndAt: "2026-12-31T18:00:00.000Z",
    availability: {
      optionId: input.id,
      pricePaise: input.pricePaise,
      isActive: true,
      totalInventory: input.totalInventory,
      soldCount: input.soldCount,
      activeReservedCount: 0,
      remainingInventory: remaining,
      availabilityLabel,
      canPurchase,
      minPerOrder: input.minPerOrder ?? 1,
      maxPerOrder,
      effectiveMaxPerOrder: canPurchase ? Math.min(maxPerOrder, remaining) : 0,
    },
  };
}

export const SHOWCASE_LISTINGS: PublicListingDetail[] = [
  {
    id: "lst-galaxia-kopa",
    slug: "galaxia-midnight-gala-koregaon-park",
    title: "Galaxia Midnight Gala 2027",
    subtitle: "Grand ballroom DJ showcase, midnight champagne toast & gourmet buffet",
    description:
      "Ring in 2027 at Koregaon Park's flagship grand ballroom featuring headline progressive & Bollywood sets, artisanal grazing tables, LED visual dome, and dedicated VIP table hospitality.",
    bookingType: "EVENT_TICKET",
    status: "PUBLISHED",
    isFeatured: true,
    isSample: false,
    city: "Pune",
    locality: "Koregaon Park",
    venueName: "The Grand Meridian Ballroom",
    fullAddress: "Lane 7, North Main Road, Koregaon Park, Pune 411001",
    mapUrl: "https://maps.google.com/?q=Koregaon+Park+Pune",
    latitude: 18.5362,
    longitude: 73.8939,
    posterUrl: "/posters/kopa-nye-galaxia.svg",
    galleryUrls: ["/posters/kopa-nye-galaxia.svg"],
    startAt: "2026-12-31T14:30:00.000Z",
    endAt: "2026-12-31T20:30:00.000Z",
    highlights: [
      "Dual-stage Bollywood & House headline DJs till 2:00 AM",
      "Curated global gala buffet & live dessert bar included in VIP/Table tiers",
      "Valet parking & fast-track FunWindo QR gate entry",
    ],
    rules: [
      "21+ age limit strictly enforced with original Government Photo ID.",
      "Smart festive / cocktail dress code required.",
      "Re-entry is not permitted once QR ticket has been scanned at the main gate.",
    ],
    policies: {
      cancellation: "Passes are non-refundable unless cancelled by organizer.",
      entry: "Gates open at 8:00 PM IST. Arrive before 10:30 PM to avoid peak queue.",
    },
    categoryAttributes: {
      lineup: "DJ Viren, Aria & Visuals by Lumina Crew",
      musicStyle: "Bollywood Commercial, Afro House & Techno",
      dressCode: "Midnight Cocktail / Smart Festive",
      ageLimit: "21+ Only",
      poolsideAccess: false,
      inclusionsSummary: "Entry pass + midnight countdown celebration; VIP includes buffet & dedicated bar",
    },
    seoTitle: "Galaxia Midnight Gala 2027 — Koregaon Park, Pune | FunWindo",
    seoDescription: "Book verified digital QR passes for Galaxia Midnight Gala 2027 in Koregaon Park, Pune.",
    ogImageUrl: "/posters/kopa-nye-galaxia.svg",
    category: {
      id: "cat-events",
      slug: "events",
      name: "Events & Celebrations",
      attributeSchema: SHOWCASE_EVENT_ATTRIBUTE_SCHEMA,
    },
    subcategory: { id: "sub-dj", slug: "dj-nightclub", name: "DJ & Nightclub Parties" },
    organizer: {
      id: "org-galaxia",
      brandName: "Galaxia Nightlife Collective",
      contactName: "Kabir Malhotra",
      contactEmail: "concierge@funwindo.com",
      contactPhone: "+919822000000",
      authorizationStatus: "AUTHORIZED",
    },
    availabilityLabel: "Booking Open",
    canPurchase: true,
    startingPricePaise: 249900,
    totalRemainingInventory: 277,
    createdAt: "2026-11-25T10:00:00.000Z",
    options: [
      makeOption({
        id: "opt-gal-early",
        sku: "GAL-EARLY-SINGLE",
        name: "Early Bird Single",
        description: "First-release general floor entry (1 guest)",
        inclusions: ["Main ballroom entry", "Midnight confetti countdown"],
        pricePaise: 199900,
        feePaise: 7900,
        totalInventory: 80,
        soldCount: 80,
        validityNote: "Valid 31 Dec 2026, 8:00 PM – 2:00 AM",
      }),
      makeOption({
        id: "opt-gal-single",
        sku: "GAL-SINGLE",
        name: "Single",
        description: "Standard single entry pass for main dance floor",
        inclusions: ["Main ballroom access", "Welcome beverage voucher"],
        pricePaise: 249900,
        feePaise: 9900,
        totalInventory: 150,
        soldCount: 62,
        validityNote: "Valid 31 Dec 2026, 8:00 PM – 2:00 AM",
      }),
      makeOption({
        id: "opt-gal-couple",
        sku: "GAL-COUPLE",
        name: "Couple",
        description: "Priority couple pass for 2 guests together",
        inclusions: ["Priority couple entry lane", "2 welcome drinks", "Gala buffet access"],
        pricePaise: 449900,
        feePaise: 14900,
        totalInventory: 120,
        soldCount: 44,
        maxPerOrder: 4,
        validityNote: "Admits 1 Couple (2 guests)",
      }),
      makeOption({
        id: "opt-gal-group4",
        sku: "GAL-GROUP-4",
        name: "Group of 4",
        description: "Value squad pass admitting 4 guests together",
        inclusions: ["4 general floor entries", "Dedicated squad check-in", "4 beverage tokens"],
        pricePaise: 849900,
        feePaise: 24900,
        totalInventory: 40,
        soldCount: 12,
        maxPerOrder: 3,
        validityNote: "Admits 4 guests arriving together",
      }),
      makeOption({
        id: "opt-gal-vip",
        sku: "GAL-VIP",
        name: "VIP",
        description: "Elevated VIP deck overlooking main stage with premium bar",
        inclusions: ["VIP elevated zone", "Unlimited gala buffet", "Dedicated bar & valet"],
        pricePaise: 599900,
        feePaise: 19900,
        totalInventory: 60,
        soldCount: 28,
        maxPerOrder: 4,
        validityNote: "Single VIP guest access",
      }),
      makeOption({
        id: "opt-gal-table",
        sku: "GAL-TABLE-6",
        name: "Table Package",
        description: "Reserved VIP lounge table for up to 6 guests with steward",
        inclusions: ["Reserved table for 6", "Curated starter platters & buffet", "Dedicated steward service"],
        pricePaise: 2499900,
        feePaise: 49900,
        totalInventory: 12,
        soldCount: 5,
        maxPerOrder: 2,
        validityNote: "Includes 6 VIP wristbands on single table QR",
      }),
    ],
  },
  {
    id: "lst-skyline-hinjawadi",
    slug: "skyline-starlight-rooftop-hinjawadi",
    title: "Skyline Starlight Rooftop 2027",
    subtitle: "18th-floor open-air panoramic countdown with fireworks & melodic house",
    description:
      "Celebrate beneath Pune's West skyline with 360-degree terrace views, heated lounge cabanas, craft cocktail stations, and a synchronized midnight fireworks display.",
    bookingType: "EVENT_TICKET",
    status: "PUBLISHED",
    isFeatured: true,
    isSample: false,
    city: "Pune",
    locality: "Hinjawadi",
    venueName: "Aurelia Sky Deck, Phase 1",
    fullAddress: "18th Floor, Meridian Business Tower, Hinjawadi Phase 1, Pune 411057",
    mapUrl: "https://maps.google.com/?q=Hinjawadi+Phase+1+Pune",
    latitude: 18.5913,
    longitude: 73.7389,
    posterUrl: "/posters/hinjawadi-skyline-rooftop.svg",
    galleryUrls: ["/posters/hinjawadi-skyline-rooftop.svg"],
    startAt: "2026-12-31T15:00:00.000Z",
    endAt: "2026-12-31T20:00:00.000Z",
    highlights: [
      "Panoramic 18th-floor terrace with synchronized midnight fireworks",
      "Curated Melodic House & Nu-Disco sets by Guest Headliners",
      "Heated cabanas and gourmet rooftop tapas counters",
    ],
    rules: [
      "21+ age limit; original Photo ID mandatory at elevator lobby check-in.",
      "Warm smart-casual attire recommended for open-air evening breeze.",
    ],
    policies: {
      cancellation: "Passes are non-refundable unless cancelled by organizer.",
      entry: "Gates open at 8:30 PM IST.",
    },
    categoryAttributes: {
      lineup: "Karan Sehgal & Mira (Live Sax)",
      musicStyle: "Melodic House, Nu-Disco & Commercial",
      dressCode: "Chic Evening / Winter Layers",
      ageLimit: "21+ Only",
      poolsideAccess: false,
      inclusionsSummary: "Open-air terrace entry & live midnight fireworks showcase",
    },
    seoTitle: "Skyline Starlight Rooftop 2027 — Hinjawadi, Pune | FunWindo",
    seoDescription: "18th-floor New Year 2027 rooftop party in Hinjawadi, Pune.",
    ogImageUrl: "/posters/hinjawadi-skyline-rooftop.svg",
    category: {
      id: "cat-events",
      slug: "events",
      name: "Events & Celebrations",
      attributeSchema: SHOWCASE_EVENT_ATTRIBUTE_SCHEMA,
    },
    subcategory: { id: "sub-rooftop", slug: "rooftop", name: "Rooftop & Lounge Celebrations" },
    organizer: {
      id: "org-skyline",
      brandName: "Skyline Rooftops Pune",
      contactName: "Ananya Rao",
      contactEmail: "concierge@funwindo.com",
      contactPhone: "+919822000000",
      authorizationStatus: "AUTHORIZED",
    },
    availabilityLabel: "Booking Open",
    canPurchase: true,
    startingPricePaise: 179900,
    totalRemainingInventory: 203,
    createdAt: "2026-11-26T10:00:00.000Z",
    options: [
      makeOption({
        id: "opt-sky-single",
        sku: "SKY-SINGLE",
        name: "Single",
        description: "Open-air rooftop terrace admission for 1 guest",
        inclusions: ["Terrace access", "Welcome drink"],
        pricePaise: 179900,
        feePaise: 7500,
        totalInventory: 180,
        soldCount: 70,
        validityNote: "Valid 31 Dec 2026, 8:30 PM – 1:30 AM",
      }),
      makeOption({
        id: "opt-sky-couple",
        sku: "SKY-COUPLE",
        name: "Couple",
        description: "Couple entry with priority terrace seating zone",
        inclusions: ["2 rooftop passes", "2 signature cocktails", "Appetizer platter"],
        pricePaise: 329900,
        feePaise: 12500,
        totalInventory: 100,
        soldCount: 38,
        maxPerOrder: 4,
        validityNote: "Admits 1 Couple (2 guests)",
      }),
      makeOption({
        id: "opt-sky-group4",
        sku: "SKY-GROUP-4",
        name: "Group of 4",
        description: "Group pass for 4 guests with express elevator lane",
        inclusions: ["4 rooftop entries", "Express check-in", "4 drink vouchers"],
        pricePaise: 629900,
        feePaise: 19900,
        totalInventory: 35,
        soldCount: 10,
        maxPerOrder: 3,
        validityNote: "Admits 4 guests together",
      }),
      makeOption({
        id: "opt-sky-table",
        sku: "SKY-CABANA-6",
        name: "Table Package",
        description: "Private heated terrace cabana for up to 6 guests",
        inclusions: ["Private rooftop cabana", "6 entries", "Dedicated dining platter"],
        pricePaise: 1599900,
        feePaise: 34900,
        totalInventory: 10,
        soldCount: 4,
        maxPerOrder: 2,
        validityNote: "Private cabana up to 6 guests",
      }),
    ],
  },
  {
    id: "lst-mist-mulshi",
    slug: "mist-valley-estate-ny-retreat-mulshi",
    title: "Mist Valley Estate NYE Retreat",
    subtitle: "Lakeside lawns, sunset acoustic bonfire, poolside party & starlit dinner",
    description:
      "Escape city traffic for a scenic lakeside farmhouse & resort celebration along Mulshi Road with sunset bonfire music, poolside DJ floor, and multi-cuisine dinner buffet.",
    bookingType: "EVENT_TICKET",
    status: "PUBLISHED",
    isFeatured: true,
    isSample: false,
    city: "Pune",
    locality: "Mulshi",
    venueName: "Mist Valley Lakeside Lawns",
    fullAddress: "Paud-Mulshi Lake Road, Near Mulshi Dam, Pune 412108",
    mapUrl: "https://maps.google.com/?q=Mulshi+Lake+Pune",
    latitude: 18.5011,
    longitude: 73.5125,
    posterUrl: "/posters/mulshi-mist-estate.svg",
    galleryUrls: ["/posters/mulshi-mist-estate.svg"],
    startAt: "2026-12-31T13:00:00.000Z",
    endAt: "2026-12-31T20:00:00.000Z",
    highlights: [
      "Golden-hour lakeside acoustic session & bonfire lounge",
      "Poolside dance floor with midnight countdown lighting",
      "Complimentary shuttle bay & ample estate parking",
    ],
    rules: [
      "All-age family-friendly dining lawn; 21+ wristband required for bar zone.",
      "Outside food, beverages, and fireworks are strictly prohibited.",
    ],
    policies: {
      cancellation: "Non-refundable within 72 hours of event start.",
      entry: "Check-in opens at 6:30 PM IST.",
    },
    categoryAttributes: {
      lineup: "The Acoustic Collective + DJ Zayn",
      musicStyle: "Acoustic Sunset, Indie & Commercial Dance",
      dressCode: "Resort Chic / Warm Outerwear",
      ageLimit: "All Ages (21+ Bar Access)",
      poolsideAccess: true,
      inclusionsSummary: "Lawn & poolside entry + live bonfire music & NYE dinner",
    },
    seoTitle: "Mist Valley Estate NYE Retreat — Mulshi, Pune | FunWindo",
    seoDescription: "Lakeside resort and farmhouse New Year 2027 party near Mulshi, Pune.",
    ogImageUrl: "/posters/mulshi-mist-estate.svg",
    category: {
      id: "cat-events",
      slug: "events",
      name: "Events & Celebrations",
      attributeSchema: SHOWCASE_EVENT_ATTRIBUTE_SCHEMA,
    },
    subcategory: { id: "sub-resort", slug: "resort-farmhouse", name: "Resort & Farmhouse Parties" },
    organizer: {
      id: "org-mist",
      brandName: "Mist Valley Estates",
      contactName: "Rhea Joshi",
      contactEmail: "concierge@funwindo.com",
      contactPhone: "+919822000000",
      authorizationStatus: "AUTHORIZED",
    },
    availabilityLabel: "Booking Open",
    canPurchase: true,
    startingPricePaise: 219900,
    totalRemainingInventory: 172,
    createdAt: "2026-11-27T10:00:00.000Z",
    options: [
      makeOption({
        id: "opt-mist-single",
        sku: "MIST-SINGLE",
        name: "Single",
        description: "Single estate lawn & poolside party admission with dinner",
        inclusions: ["Estate & poolside entry", "NYE Gala Dinner Buffet"],
        pricePaise: 219900,
        feePaise: 8500,
        totalInventory: 140,
        soldCount: 50,
        validityNote: "Valid 31 Dec 2026, 6:30 PM – 1:30 AM",
      }),
      makeOption({
        id: "opt-mist-couple",
        sku: "MIST-COUPLE",
        name: "Couple",
        description: "Couple lakeside celebration pass with bonfire seating",
        inclusions: ["2 estate entries", "Gala dinner buffet", "2 welcome drinks"],
        pricePaise: 399900,
        feePaise: 13500,
        totalInventory: 90,
        soldCount: 34,
        maxPerOrder: 4,
        validityNote: "Admits 1 Couple (2 guests)",
      }),
      makeOption({
        id: "opt-mist-group4",
        sku: "MIST-GROUP-4",
        name: "Group of 4",
        description: "Squad pass for 4 guests with reserved lawn seating",
        inclusions: ["4 estate entries", "Reserved lawn table", "Gala dinner buffet"],
        pricePaise: 749900,
        feePaise: 22500,
        totalInventory: 30,
        soldCount: 9,
        maxPerOrder: 3,
        validityNote: "Admits 4 guests together",
      }),
      makeOption({
        id: "opt-mist-vip",
        sku: "MIST-GAZEBO-VIP",
        name: "VIP",
        description: "Private lakeside VIP gazebo for up to 6 guests",
        inclusions: ["Private gazebo for 6", "Dedicated server", "Gala dinner & starters"],
        pricePaise: 1999900,
        feePaise: 39900,
        totalInventory: 8,
        soldCount: 3,
        maxPerOrder: 2,
        validityNote: "VIP Gazebo package",
      }),
    ],
  },
  {
    id: "lst-neon-baner",
    slug: "neon-vault-afterdark-baner",
    title: "Neon Vault Afterdark 2027",
    subtitle: "High-energy underground club night, laser light show & bassline showcase",
    description:
      "Baner's premier high-energy club experience featuring kinetic laser arrays, custom Funktion-grade sound, and back-to-back Afro, Tech-House, and Hip-Hop sets.",
    bookingType: "EVENT_TICKET",
    status: "PUBLISHED",
    isFeatured: true,
    isSample: false,
    city: "Pune",
    locality: "Baner",
    venueName: "Vault 27 Club & Lounge",
    fullAddress: "Level 2, High Street Plaza, Baner Road, Pune 411045",
    mapUrl: "https://maps.google.com/?q=Baner+High+Street+Pune",
    latitude: 18.559,
    longitude: 73.7868,
    posterUrl: "/posters/baner-neon-vault.svg",
    galleryUrls: ["/posters/baner-neon-vault.svg"],
    startAt: "2026-12-31T15:30:00.000Z",
    endAt: "2026-12-31T21:00:00.000Z",
    highlights: [
      "360-degree kinetic laser & LED light show",
      "Continuous club sets from 9:00 PM till 2:30 AM",
      "Dedicated VIP mezzanine booths with bottle service",
    ],
    rules: [
      "21+ strictly enforced with original Government Photo ID.",
      "Closed footwear mandatory for club floor safety.",
    ],
    policies: {
      cancellation: "Passes are non-refundable unless cancelled by organizer.",
      entry: "Doors open at 9:00 PM IST.",
    },
    categoryAttributes: {
      lineup: "DJ Kael, Nox & Resident Vault Crew",
      musicStyle: "Tech House, Hip-Hop & Commercial Club",
      dressCode: "Club Smart / Party Wear",
      ageLimit: "21+ Only",
      poolsideAccess: false,
      inclusionsSummary: "Club floor entry; VIP & Tables include mezzanine bar lounge",
    },
    seoTitle: "Neon Vault Afterdark 2027 — Baner, Pune | FunWindo",
    seoDescription: "New Year 2027 nightclub party on Baner High Street, Pune.",
    ogImageUrl: "/posters/baner-neon-vault.svg",
    category: {
      id: "cat-events",
      slug: "events",
      name: "Events & Celebrations",
      attributeSchema: SHOWCASE_EVENT_ATTRIBUTE_SCHEMA,
    },
    subcategory: { id: "sub-dj", slug: "dj-nightclub", name: "DJ & Nightclub Parties" },
    organizer: {
      id: "org-galaxia",
      brandName: "Galaxia Nightlife Collective",
      contactName: "Kabir Malhotra",
      contactEmail: "concierge@funwindo.com",
      contactPhone: "+919822000000",
      authorizationStatus: "AUTHORIZED",
    },
    availabilityLabel: "Booking Open",
    canPurchase: true,
    startingPricePaise: 149900,
    totalRemainingInventory: 219,
    createdAt: "2026-11-28T10:00:00.000Z",
    options: [
      makeOption({
        id: "opt-neon-single",
        sku: "NEON-SINGLE",
        name: "Single",
        description: "General club floor admission for 1 guest",
        inclusions: ["Club dance floor access", "1 beverage voucher"],
        pricePaise: 149900,
        feePaise: 6500,
        totalInventory: 220,
        soldCount: 95,
        validityNote: "Valid 31 Dec 2026, 9:00 PM – 2:30 AM",
      }),
      makeOption({
        id: "opt-neon-couple",
        sku: "NEON-COUPLE",
        name: "Couple",
        description: "Couple club pass with express lane entry",
        inclusions: ["2 club floor entries", "2 signature cocktails"],
        pricePaise: 279900,
        feePaise: 11000,
        totalInventory: 110,
        soldCount: 48,
        maxPerOrder: 4,
        validityNote: "Admits 1 Couple (2 guests)",
      }),
      makeOption({
        id: "opt-neon-vip",
        sku: "NEON-VIP",
        name: "VIP",
        description: "VIP mezzanine access with dedicated bar & lounge",
        inclusions: ["VIP mezzanine zone", "2 premium cocktails", "Priority entry"],
        pricePaise: 429900,
        feePaise: 15000,
        totalInventory: 45,
        soldCount: 19,
        maxPerOrder: 4,
        validityNote: "Single VIP guest access",
      }),
      makeOption({
        id: "opt-neon-table",
        sku: "NEON-TABLE-6",
        name: "Table Package",
        description: "Reserved VIP club booth for up to 6 guests",
        inclusions: ["Private VIP booth for 6", "Dedicated server", "Tapas & mixers platter"],
        pricePaise: 1749900,
        feePaise: 34900,
        totalInventory: 10,
        soldCount: 4,
        maxPerOrder: 2,
        validityNote: "Includes 6 VIP booth passes",
      }),
    ],
  },
  {
    id: "lst-aurum-viman",
    slug: "aurum-jazz-symphony-viman-nagar",
    title: "Aurum Jazz & Live Symphony Gala",
    subtitle: "7-piece live jazz ensemble, candlelit courtyards & 5-course NYE dining",
    description:
      "An intimate acoustic and symphonic New Year's Eve celebration in Viman Nagar featuring a 7-piece live brass & vocal ensemble, candlelit courtyard seating, and a curated 5-course gala dinner.",
    bookingType: "EVENT_TICKET",
    status: "PUBLISHED",
    isFeatured: true,
    isSample: false,
    city: "Pune",
    locality: "Viman Nagar",
    venueName: "The Aurum Courtyard Amphitheatre",
    fullAddress: "Symbiosis Road, Clover Park, Viman Nagar, Pune 411014",
    mapUrl: "https://maps.google.com/?q=Viman+Nagar+Pune",
    latitude: 18.5679,
    longitude: 73.9143,
    posterUrl: "/posters/viman-jazz-symphony.svg",
    galleryUrls: ["/posters/viman-jazz-symphony.svg"],
    startAt: "2026-12-31T14:00:00.000Z",
    endAt: "2026-12-31T19:30:00.000Z",
    highlights: [
      "Live 7-piece jazz, soul & symphony performance",
      "Seated 5-course curated New Year's Eve dinner",
      "Candlelit open courtyard ambiance",
    ],
    rules: [
      "Seated concert dining etiquette; doors open 7:30 PM IST.",
      "21+ recommended for wine & craft cocktail pairings.",
    ],
    policies: {
      cancellation: "100% refundable up to 7 days before event; non-refundable thereafter.",
      entry: "Table seating allocated by arrival window.",
    },
    categoryAttributes: {
      lineup: "The Deccan Jazz Quartet & Symphony Strings",
      musicStyle: "Live Jazz, Soul & Acoustic Lounge",
      dressCode: "Black Tie Optional / Evening Formal",
      ageLimit: "18+ (21+ Alcohol)",
      poolsideAccess: false,
      inclusionsSummary: "Reserved courtyard concert seating & 5-course gala dinner",
    },
    seoTitle: "Aurum Jazz & Live Symphony Gala — Viman Nagar, Pune | FunWindo",
    seoDescription: "Live music and 5-course NYE 2027 gala dinner in Viman Nagar, Pune.",
    ogImageUrl: "/posters/viman-jazz-symphony.svg",
    category: {
      id: "cat-events",
      slug: "events",
      name: "Events & Celebrations",
      attributeSchema: SHOWCASE_EVENT_ATTRIBUTE_SCHEMA,
    },
    subcategory: { id: "sub-live", slug: "live-music", name: "Live Music & Gala Dinners" },
    organizer: {
      id: "org-aurum",
      brandName: "Aurum Live Arts",
      contactName: "Devika Nair",
      contactEmail: "concierge@funwindo.com",
      contactPhone: "+919822000000",
      authorizationStatus: "AUTHORIZED",
    },
    availabilityLabel: "Coming Soon",
    canPurchase: false,
    startingPricePaise: 299900,
    totalRemainingInventory: 212,
    createdAt: "2026-11-29T10:00:00.000Z",
    options: [
      makeOption({
        id: "opt-aurum-single",
        sku: "AURUM-SINGLE",
        name: "Single",
        description: "Individual seated concert & 5-course gala dinner pass",
        inclusions: ["Courtyard concert seat", "5-course NYE dinner"],
        pricePaise: 299900,
        feePaise: 9900,
        totalInventory: 120,
        soldCount: 0,
        validityNote: "Tickets open shortly",
        comingSoon: true,
      }),
      makeOption({
        id: "opt-aurum-couple",
        sku: "AURUM-COUPLE",
        name: "Couple",
        description: "Candlelit table for two with wine pairing option",
        inclusions: ["Private table for 2", "5-course dinner", "2 celebratory toasts"],
        pricePaise: 549900,
        feePaise: 16900,
        totalInventory: 80,
        soldCount: 0,
        maxPerOrder: 2,
        validityNote: "Tickets open shortly",
        comingSoon: true,
      }),
    ],
  },
  {
    id: "lst-velvet-wakad",
    slug: "velvet-pulse-terrace-wakad",
    title: "Velvet Pulse Terrace Soirée",
    subtitle: "Intimate West Pune rooftop lounge, champagne arches & curated house beats",
    description:
      "A boutique rooftop gathering in Wakad featuring curated deep-house rhythms, signature mixology bars, and festive countdown lights.",
    bookingType: "EVENT_TICKET",
    status: "PUBLISHED",
    isFeatured: true,
    isSample: false,
    city: "Pune",
    locality: "Wakad",
    venueName: "Velvet Terrace Lounge, Wakad",
    fullAddress: "Rooftop Level, Sapphire Square, Wakad-Hinjawadi Link Road, Pune 411057",
    mapUrl: "https://maps.google.com/?q=Wakad+Pune",
    latitude: 18.5987,
    longitude: 73.7606,
    posterUrl: "/posters/wakad-velvet-pulse.svg",
    galleryUrls: ["/posters/wakad-velvet-pulse.svg"],
    startAt: "2026-12-31T14:30:00.000Z",
    endAt: "2026-12-31T19:30:00.000Z",
    highlights: [
      "Intimate capacity-capped rooftop soirée",
      "Deep house & commercial mashup sets",
      "Signature mixology & midnight toast",
    ],
    rules: ["21+ age policy enforced with original Government Photo ID."],
    policies: {
      cancellation: "Non-refundable unless cancelled by organizer.",
      entry: "Doors open at 8:00 PM IST.",
    },
    categoryAttributes: {
      lineup: "DJ Rihaan & Guest Percussionist",
      musicStyle: "Deep House & Commercial",
      dressCode: "Smart Festive",
      ageLimit: "21+ Only",
      poolsideAccess: false,
      inclusionsSummary: "Rooftop entry & midnight champagne toast",
    },
    seoTitle: "Velvet Pulse Terrace Soirée — Wakad, Pune | FunWindo",
    seoDescription: "Boutique NYE 2027 rooftop party in Wakad, Pune.",
    ogImageUrl: "/posters/wakad-velvet-pulse.svg",
    category: {
      id: "cat-events",
      slug: "events",
      name: "Events & Celebrations",
      attributeSchema: SHOWCASE_EVENT_ATTRIBUTE_SCHEMA,
    },
    subcategory: { id: "sub-rooftop", slug: "rooftop", name: "Rooftop & Lounge Celebrations" },
    organizer: {
      id: "org-skyline",
      brandName: "Skyline Rooftops Pune",
      contactName: "Ananya Rao",
      contactEmail: "concierge@funwindo.com",
      contactPhone: "+919822000000",
      authorizationStatus: "AUTHORIZED",
    },
    availabilityLabel: "Sold Out",
    canPurchase: false,
    startingPricePaise: 159900,
    totalRemainingInventory: 0,
    createdAt: "2026-11-24T10:00:00.000Z",
    options: [
      makeOption({
        id: "opt-vel-single",
        sku: "VEL-SINGLE",
        name: "Single",
        description: "Single rooftop admission",
        inclusions: ["Terrace entry", "Welcome drink"],
        pricePaise: 159900,
        feePaise: 6900,
        totalInventory: 120,
        soldCount: 120,
        validityNote: "Sold out",
      }),
      makeOption({
        id: "opt-vel-couple",
        sku: "VEL-COUPLE",
        name: "Couple",
        description: "Couple rooftop admission",
        inclusions: ["2 terrace entries", "2 welcome drinks"],
        pricePaise: 299900,
        feePaise: 11900,
        totalInventory: 60,
        soldCount: 60,
        validityNote: "Sold out",
      }),
    ],
  },
];

export function filterShowcaseListings(filters: ShowcaseFilterInput = {}) {
  const city = filters.city?.trim().toLowerCase() || null;
  const locality = filters.locality?.trim().toLowerCase() || null;
  const categorySlug = filters.categorySlug?.trim().toLowerCase() || null;
  const subcategorySlug = filters.subcategorySlug?.trim().toLowerCase() || null;
  const ticketType = filters.ticketType?.trim().toLowerCase() || null;
  const q = filters.q?.trim().toLowerCase() || null;
  const sort = filters.sort?.trim() || "recommended";

  let items = SHOWCASE_LISTINGS.filter((item) => {
    if (city && item.city.toLowerCase() !== city) return false;
    if (locality && (item.locality ?? "").toLowerCase() !== locality) return false;
    if (categorySlug && item.category.slug.toLowerCase() !== categorySlug) return false;
    if (subcategorySlug && (item.subcategory?.slug ?? "").toLowerCase() !== subcategorySlug) {
      return false;
    }
    if (filters.featured && !item.isFeatured) return false;
    if (q) {
      const hay = `${item.title} ${item.subtitle ?? ""} ${item.venueName} ${item.locality ?? ""} ${item.description}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    if (ticketType) {
      const matchesTier = item.options.some((opt) =>
        opt.name.toLowerCase().includes(ticketType),
      );
      if (!matchesTier) return false;
    }
    if (filters.minPricePaise != null) {
      if (item.startingPricePaise === null || item.startingPricePaise < filters.minPricePaise) {
        return false;
      }
    }
    if (filters.maxPricePaise != null) {
      if (item.startingPricePaise === null || item.startingPricePaise > filters.maxPricePaise) {
        return false;
      }
    }
    if (filters.date && /^\d{4}-\d{2}-\d{2}$/.test(filters.date)) {
      if (!item.startAt) return false;
      const istDate = new Date(new Date(item.startAt).getTime() + 330 * 60 * 1000)
        .toISOString()
        .slice(0, 10);
      if (istDate !== filters.date) return false;
    }
    return true;
  });

  items = [...items].sort((a, b) => {
    if (sort === "price_asc") {
      return (a.startingPricePaise ?? Number.MAX_SAFE_INTEGER) - (b.startingPricePaise ?? Number.MAX_SAFE_INTEGER);
    }
    if (sort === "price_desc") {
      return (b.startingPricePaise ?? 0) - (a.startingPricePaise ?? 0);
    }
    if (sort === "newest") {
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    }
    if (a.canPurchase !== b.canPurchase) return a.canPurchase ? -1 : 1;
    return (a.startingPricePaise ?? Number.MAX_SAFE_INTEGER) - (b.startingPricePaise ?? Number.MAX_SAFE_INTEGER);
  });

  const facets: CatalogFacets = {
    cities: Array.from(new Set(SHOWCASE_LISTINGS.map((l) => l.city))).sort(),
    localities: Array.from(
      new Set(SHOWCASE_LISTINGS.map((l) => l.locality).filter((x): x is string => Boolean(x))),
    ).sort(),
    ticketTypes: Array.from(
      new Set(SHOWCASE_LISTINGS.flatMap((l) => l.options.map((o) => o.name))),
    ),
  };

  return {
    listings: items as PublicListingCardItem[],
    categories: [
      {
        id: "cat-events",
        slug: "events",
        name: "Events & Celebrations",
        description: "Pune New Year 2027 celebrations and live music showcases.",
        icon: "sparkles",
        bannerUrl: "/posters/kopa-nye-galaxia.svg",
        defaultBookingType: "EVENT_TICKET",
        seoTitle: "Pune New Year 2027 Events | FunWindo",
        seoDescription: "Discover Pune New Year 2027 parties and live music events.",
        subcategories: SHOWCASE_EVENT_SUBCATEGORIES,
      },
    ],
    facets,
    hasSampleListings: false,
  };
}
