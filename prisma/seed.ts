import {
  AdminRole,
  AuthorizationStatus,
  BookingType,
  CommissionType,
  ListingStatus,
} from "../src/generated/prisma/enums";
import { hashPassword } from "../src/lib/auth";
import { disconnectPrisma, prisma } from "../src/lib/prisma";

interface SeedAdminInput {
  email: string;
  name: string;
  role: AdminRole;
}

interface SeedCategoryInput {
  slug: string;
  name: string;
  description: string;
  icon: string;
  bannerUrl: string;
  defaultBookingType: BookingType;
  isActive: boolean;
  isFeatured: boolean;
  sortOrder: number;
  seoTitle: string;
  seoDescription: string;
  attributeSchema: Array<{
    key: string;
    label: string;
    type: "text" | "boolean" | "select" | "number";
    options?: string[];
  }>;
}

interface SeedOptionInput {
  sku: string;
  name: string;
  description: string;
  inclusions: string[];
  pricePaise: number;
  taxRateBps: number;
  feePaise: number;
  totalInventory: number;
  soldCount: number;
  saleStartAt: Date | null;
  saleEndAt: Date | null;
  minPerOrder: number;
  maxPerOrder: number;
  validityNote: string;
  sortOrder: number;
}

interface SeedListingInput {
  slug: string;
  title: string;
  subtitle: string;
  description: string;
  subcategorySlug: string;
  organizerId: string;
  isFeatured: boolean;
  locality: string;
  venueName: string;
  fullAddress: string;
  mapUrl: string;
  latitude: number;
  longitude: number;
  posterUrl: string;
  startAt: Date;
  endAt: Date;
  highlights: string[];
  rules: string[];
  policies: Record<string, string>;
  categoryAttributes: Record<string, string | boolean>;
  seoTitle: string;
  seoDescription: string;
  options: SeedOptionInput[];
}

try {
  process.loadEnvFile?.();
} catch {
  // .env is optional when SEED_ADMIN_PASSWORD is passed via environment
}

const rawAdminSeedPassword = process.env.SEED_ADMIN_PASSWORD?.trim();
if (!rawAdminSeedPassword || rawAdminSeedPassword.length < 8) {
  throw new Error(
    "SEED_ADMIN_PASSWORD must be set (minimum 8 characters) in .env or environment before running db:seed.",
  );
}
const ADMIN_SEED_PASSWORD: string = rawAdminSeedPassword;

const ADMIN_USERS: SeedAdminInput[] = [
  {
    email: "superadmin@funwindo.com",
    name: "Aarav Deshmukh (Super Admin)",
    role: AdminRole.SUPER_ADMIN,
  },
  {
    email: "events@funwindo.com",
    name: "Meera Kulkarni (Event Manager)",
    role: AdminRole.EVENT_MANAGER,
  },
  {
    email: "support@funwindo.com",
    name: "Rohan Joshi (Customer Support)",
    role: AdminRole.SUPPORT,
  },
  {
    email: "finance@funwindo.com",
    name: "Neha Gokhale (Finance Ops)",
    role: AdminRole.FINANCE,
  },
  {
    email: "gate@funwindo.com",
    name: "Vikram Patil (Gate Staff)",
    role: AdminRole.GATE_STAFF,
  },
];

const CATEGORIES: SeedCategoryInput[] = [
  {
    slug: "events",
    name: "Events & Celebrations",
    description:
      "Curated New Year 2027 club galas, rooftop countdowns, lakeside estates, and live concerts across Pune.",
    icon: "sparkles",
    bannerUrl: "/posters/kopa-nye-galaxia.svg",
    defaultBookingType: BookingType.EVENT_TICKET,
    isActive: true,
    isFeatured: true,
    sortOrder: 1,
    seoTitle: "New Year 2027 Events & Parties in Pune | FunWindo",
    seoDescription:
      "Discover verified Pune New Year 2027 parties, rooftops, resorts, and live music galas with instant digital QR passes.",
    attributeSchema: [
      { key: "lineup", label: "Artist / DJ Lineup", type: "text" },
      { key: "musicStyle", label: "Music Style", type: "text" },
      { key: "dressCode", label: "Dress Code", type: "text" },
      { key: "ageLimit", label: "Age Limit", type: "text" },
      { key: "poolsideAccess", label: "Poolside / Open-Air Access", type: "boolean" },
      { key: "inclusionsSummary", label: "Inclusions Summary", type: "text" },
    ],
  },
  {
    slug: "stays",
    name: "Boutique Stays & Villas",
    description:
      "Handpicked luxury farmhouses, villas, and festive staycations across Lonavala, Mulshi, and Mahabaleshwar (Phase 3 ready).",
    icon: "bed-double",
    bannerUrl: "/posters/mulshi-mist-estate.svg",
    defaultBookingType: BookingType.DATE_RANGE_STAY,
    isActive: false,
    isFeatured: false,
    sortOrder: 2,
    seoTitle: "Luxury Stays & Villas | FunWindo",
    seoDescription:
      "Curated date-based luxury stays and celebration villas launching soon on FunWindo.",
    attributeSchema: [
      { key: "checkInTime", label: "Check-in Time", type: "text" },
      { key: "checkOutTime", label: "Check-out Time", type: "text" },
      { key: "roomType", label: "Room / Villa Type", type: "text" },
      { key: "mealPlan", label: "Meal Plan", type: "select", options: ["Room Only", "Breakfast Included", "All Meals"] },
      { key: "maxGuests", label: "Maximum Guests", type: "number" },
    ],
  },
  {
    slug: "adventure",
    name: "Outdoor & Adventure",
    description:
      "Guided Sahyadri treks, kayaking slots, paragliding, and curated outdoor excursions (Phase 4 ready).",
    icon: "compass",
    bannerUrl: "/posters/hinjawadi-skyline-rooftop.svg",
    defaultBookingType: BookingType.TIMED_SLOT,
    isActive: false,
    isFeatured: false,
    sortOrder: 3,
    seoTitle: "Adventure & Timed Activities | FunWindo",
    seoDescription:
      "Timed-slot outdoor adventures and guided experiences launching soon on FunWindo.",
    attributeSchema: [
      { key: "difficulty", label: "Difficulty Level", type: "select", options: ["Beginner", "Moderate", "Challenging"] },
      { key: "slotDuration", label: "Slot Duration", type: "text" },
      { key: "waiverRequired", label: "Safety Waiver Required", type: "boolean" },
      { key: "ageMin", label: "Minimum Age", type: "number" },
    ],
  },
  {
    slug: "experiences",
    name: "Curated Experiences",
    description:
      "Private chef tables, vineyard tasting vouchers, and bespoke celebration packages (Phase 5 ready).",
    icon: "wine",
    bannerUrl: "/posters/viman-jazz-symphony.svg",
    defaultBookingType: BookingType.REQUEST_INQUIRY,
    isActive: false,
    isFeatured: false,
    sortOrder: 4,
    seoTitle: "Curated Experiences & Packages | FunWindo",
    seoDescription:
      "Bespoke dining vouchers and luxury group celebration packages launching soon on FunWindo.",
    attributeSchema: [
      { key: "duration", label: "Experience Duration", type: "text" },
      { key: "redemptionWindow", label: "Redemption Window", type: "text" },
      { key: "voucherValidity", label: "Voucher Validity", type: "text" },
    ],
  },
];

const EVENT_SUBCATEGORIES = [
  { slug: "dj-nightclub", name: "DJ & Nightclub Parties", sortOrder: 1 },
  { slug: "rooftop", name: "Rooftop & Lounge Celebrations", sortOrder: 2 },
  { slug: "resort-farmhouse", name: "Resort & Farmhouse Parties", sortOrder: 3 },
  { slug: "live-music", name: "Live Music & Gala Dinners", sortOrder: 4 },
];

const SITE_POLICIES = [
  {
    key: "TERMS",
    title: "Terms & Conditions",
    contentMarkdown: `# FunWindo.com Terms & Conditions

> **Notice:** Starter template awaiting final legal & GST adviser review before commercial go-live.

## 1. Platform Role
FunWindo.com operates as an authorized ticketing and event discovery marketplace connecting customers with verified venue and event organizers.

## 2. Booking & Entry Rules
- All passes are valid strictly for the listed event, date, venue, and ticket category.
- A valid digital QR pass issued by FunWindo along with original government photo ID is mandatory for venue entry.
- Organizers reserve the right of admission in accordance with venue safety, dress code, and age regulations (typically 21+ where alcohol is served).

## 3. Pricing & Taxes
- Ticket prices, platform convenience fees, and applicable GST are displayed transparently prior to payment.
- Orders are confirmed only upon verified gateway payment confirmation.`,
  },
  {
    key: "PRIVACY",
    title: "Privacy Policy",
    contentMarkdown: `# FunWindo.com Privacy Policy

> **Notice:** Starter template awaiting final DPDP / legal adviser sign-off prior to production launch.

## 1. Data We Collect
We collect only the customer name, 10-digit Indian mobile number, email address, and optional WhatsApp delivery opt-in required to issue, verify, and support your digital tickets.

## 2. Payment & QR Security
- FunWindo never stores card numbers, CVV, or UPI PINs; payments run exclusively through PCI-DSS compliant payment gateway checkout.
- Digital QR codes contain only an opaque cryptographically signed ticket token and contain zero personal information (no name, phone, or email).`,
  },
  {
    key: "REFUND",
    title: "Cancellation & Refund Policy",
    contentMarkdown: `# Cancellation & Refund Policy

> **Notice:** Individual event pages also display organizer-specific refund terms; awaiting final legal review.

## 1. Customer Cancellations
- Unless explicitly marked as refundable on the event listing, New Year's Eve passes are generally non-cancellable and non-transferable once confirmed.

## 2. Event Cancellation or Postponement
- If an authorized organizer cancels an event, eligible refunds are processed back to the original payment method within 5–7 business days via our payment gateway.
- Duplicate or failed-checkout charges (if any) are automatically reconciled and reversed by the gateway/bank.`,
  },
  {
    key: "SUPPORT",
    title: "Customer Support & Gate Helpdesk",
    contentMarkdown: `# FunWindo Customer Support

Need help retrieving your QR pass, checking venue rules, or reporting a payment issue?

- **Support Hours:** Daily 10:00 AM – 11:00 PM IST (Extended until 2:30 AM IST on 31 Dec – 1 Jan)
- **Email:** support@funwindo.com
- **WhatsApp Concierge:** +91 98220 00000
- **Headquarters:** Koregaon Park, Pune, Maharashtra`,
  },
  {
    key: "ABOUT",
    title: "About FunWindo.com",
    contentMarkdown: `# About FunWindo.com — Luxury Is Finding You.

FunWindo is Pune's curated celebration and experiences marketplace, engineered for effortless discovery, transparent checkout, and instant cryptographic QR entry passes.

## Why Celebrate with FunWindo
- **Verified Venues & Organizers:** Every partner undergoes authorization and venue safety checklist review before going live.
- **Instant Digital QR Passes:** Receive verified mobile passes via confirmation page, PDF download, Email, and WhatsApp.
- **Zero Hidden Charges:** Itemized ticket pricing, convenience fee, and GST breakdown before you pay.`,
  },
];

const SAMPLE_ORGANIZERS = [
  {
    id: "org-sample-galaxia",
    legalName: "Galaxia Hospitality Pvt. Ltd. (Sample Organizer)",
    brandName: "Galaxia Nightlife Collective",
    contactName: "Kabir Malhotra",
    contactEmail: "partners.galaxia@example.com",
    contactPhone: "+919822100101",
    authorizationStatus: AuthorizationStatus.AUTHORIZED,
    authorizationRef: "FW-AUTH-2027-001",
    agreementSignedAt: new Date("2026-11-15T11:00:00+05:30"),
    commissionType: CommissionType.PERCENTAGE,
    commissionValue: 1500, // 15.00%
    kycStatus: "SAMPLE_VERIFIED",
    permissionsChecklist: {
      sampleRecord: true,
      fireSafetyNoc: true,
      policeSoundPermit: true,
      exciseEventPermit: true,
      medicalFirstAidStandby: true,
    },
    bankDetailsEncrypted: {
      note: "Sample masked payout details for finance preview",
      accountHolder: "Galaxia Hospitality Pvt. Ltd.",
      bankName: "HDFC Bank",
      accountMasked: "XXXXXX4821",
      ifsc: "HDFC0000104",
    },
  },
  {
    id: "org-sample-skyline",
    legalName: "Skyline Horizon Venues LLP (Sample Organizer)",
    brandName: "Skyline Rooftops Pune",
    contactName: "Ananya Rao",
    contactEmail: "partners.skyline@example.com",
    contactPhone: "+919822100102",
    authorizationStatus: AuthorizationStatus.AUTHORIZED,
    authorizationRef: "FW-AUTH-2027-002",
    agreementSignedAt: new Date("2026-11-18T14:30:00+05:30"),
    commissionType: CommissionType.PERCENTAGE,
    commissionValue: 1400, // 14.00%
    kycStatus: "SAMPLE_VERIFIED",
    permissionsChecklist: {
      sampleRecord: true,
      fireSafetyNoc: true,
      policeSoundPermit: true,
      exciseEventPermit: true,
      rooftopCapacityAudit: true,
    },
    bankDetailsEncrypted: {
      note: "Sample masked payout details for finance preview",
      accountHolder: "Skyline Horizon Venues LLP",
      bankName: "ICICI Bank",
      accountMasked: "XXXXXX9134",
      ifsc: "ICIC0000321",
    },
  },
  {
    id: "org-sample-mulshi",
    legalName: "Sahyadri Mist Retreats Pvt. Ltd. (Sample Organizer)",
    brandName: "Mist Valley Estates",
    contactName: "Siddharth Bhosale",
    contactEmail: "partners.mistvalley@example.com",
    contactPhone: "+919822100103",
    authorizationStatus: AuthorizationStatus.AUTHORIZED,
    authorizationRef: "FW-AUTH-2027-003",
    agreementSignedAt: new Date("2026-11-20T16:00:00+05:30"),
    commissionType: CommissionType.PERCENTAGE,
    commissionValue: 1200, // 12.00%
    kycStatus: "SAMPLE_VERIFIED",
    permissionsChecklist: {
      sampleRecord: true,
      fireSafetyNoc: true,
      policeSoundPermit: true,
      poolsideLifeguard: true,
    },
    bankDetailsEncrypted: {
      note: "Sample masked payout details for finance preview",
      accountHolder: "Sahyadri Mist Retreats Pvt. Ltd.",
      bankName: "Axis Bank",
      accountMasked: "XXXXXX7720",
      ifsc: "UTIB0000112",
    },
  },
  {
    id: "org-sample-aurum",
    legalName: "Aurum Live & Cultural Arts (Sample Organizer)",
    brandName: "Aurum Symphony & Lounges",
    contactName: "Devika Sen",
    contactEmail: "partners.aurum@example.com",
    contactPhone: "+919822100104",
    authorizationStatus: AuthorizationStatus.AUTHORIZED,
    authorizationRef: "FW-AUTH-2027-004",
    agreementSignedAt: new Date("2026-11-22T12:15:00+05:30"),
    commissionType: CommissionType.PERCENTAGE,
    commissionValue: 1300, // 13.00%
    kycStatus: "SAMPLE_VERIFIED",
    permissionsChecklist: {
      sampleRecord: true,
      fireSafetyNoc: true,
      policeSoundPermit: true,
      exciseEventPermit: true,
    },
    bankDetailsEncrypted: {
      note: "Sample masked payout details for finance preview",
      accountHolder: "Aurum Live & Cultural Arts",
      bankName: "Kotak Mahindra Bank",
      accountMasked: "XXXXXX3309",
      ifsc: "KKBK0000722",
    },
  },
];

const SALE_OPEN_NOW = new Date("2026-11-25T00:00:00+05:30");
const SALE_END_NYE = new Date("2026-12-31T23:30:00+05:30");
const SALE_COMING_SOON = new Date("2026-12-20T12:00:00+05:30");

const SAMPLE_EVENTS: SeedListingInput[] = [
  {
    slug: "galaxia-midnight-gala-koregaon-park",
    title: "Galaxia Midnight Gala 2027",
    subtitle: "Grand ballroom DJ showcase, midnight champagne toast & gourmet buffet",
    description:
      "Illustrative sample listing for Pune NYE 2027 preview (editable/unpublishable in Admin). Ring in 2027 at Koregaon Park's flagship grand ballroom featuring headline progressive & Bollywood sets, artisanal grazing tables, LED visual dome, and dedicated VIP table hospitality.",
    subcategorySlug: "dj-nightclub",
    organizerId: "org-sample-galaxia",
    isFeatured: true,
    locality: "Koregaon Park",
    venueName: "The Grand Meridian Ballroom (Sample Venue)",
    fullAddress: "Lane 7, North Main Road, Koregaon Park, Pune 411001",
    mapUrl: "https://maps.google.com/?q=Koregaon+Park+Pune",
    latitude: 18.5362,
    longitude: 73.8939,
    posterUrl: "/posters/kopa-nye-galaxia.svg",
    startAt: new Date("2026-12-31T20:00:00+05:30"),
    endAt: new Date("2027-01-01T02:00:00+05:30"),
    highlights: [
      "Illustrative sample Pune NYE 2027 event (admin-editable)",
      "Dual-stage Bollywood & House headline DJs till 2:00 AM",
      "Curated global gala buffet & live dessert bar included in VIP/Table tiers",
      "Valet parking & fast-track FunWindo QR gate entry",
    ],
    rules: [
      "21+ age limit strictly enforced with original Government Photo ID.",
      "Smart festive / cocktail dress code required (no flip-flops or shorts).",
      "Re-entry is not permitted once QR ticket has been scanned at the main gate.",
    ],
    policies: {
      cancellation: "Sample listing: Passes are non-refundable unless cancelled by organizer.",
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
    seoDescription:
      "Book verified digital QR passes for Galaxia Midnight Gala 2027 in Koregaon Park, Pune.",
    options: [
      {
        sku: "GAL-EARLY-SINGLE",
        name: "Early Bird Single",
        description: "First-release general floor entry (1 guest)",
        inclusions: ["Main ballroom entry", "Midnight confetti countdown"],
        pricePaise: 199900,
        taxRateBps: 1800,
        feePaise: 7900,
        totalInventory: 80,
        soldCount: 80, // Sold-out tier for empirical verification
        saleStartAt: SALE_OPEN_NOW,
        saleEndAt: SALE_END_NYE,
        minPerOrder: 1,
        maxPerOrder: 6,
        validityNote: "Valid 31 Dec 2026, 8:00 PM – 2:00 AM",
        sortOrder: 1,
      },
      {
        sku: "GAL-SINGLE",
        name: "Single",
        description: "Standard single entry pass for main dance floor",
        inclusions: ["Main ballroom access", "Welcome mocktail / beverage voucher"],
        pricePaise: 249900,
        taxRateBps: 1800,
        feePaise: 9900,
        totalInventory: 150,
        soldCount: 62,
        saleStartAt: SALE_OPEN_NOW,
        saleEndAt: SALE_END_NYE,
        minPerOrder: 1,
        maxPerOrder: 6,
        validityNote: "Valid 31 Dec 2026, 8:00 PM – 2:00 AM",
        sortOrder: 2,
      },
      {
        sku: "GAL-COUPLE",
        name: "Couple",
        description: "Priority couple pass for 2 guests together",
        inclusions: ["Priority couple entry lane", "2 welcome drinks", "Gala buffet access"],
        pricePaise: 449900,
        taxRateBps: 1800,
        feePaise: 14900,
        totalInventory: 120,
        soldCount: 44,
        saleStartAt: SALE_OPEN_NOW,
        saleEndAt: SALE_END_NYE,
        minPerOrder: 1,
        maxPerOrder: 4,
        validityNote: "Admits 1 Couple (2 guests)",
        sortOrder: 3,
      },
      {
        sku: "GAL-GROUP-4",
        name: "Group of 4",
        description: "Value squad pass admitting 4 guests together",
        inclusions: ["4 general floor entries", "Dedicated squad check-in", "4 beverage tokens"],
        pricePaise: 849900,
        taxRateBps: 1800,
        feePaise: 24900,
        totalInventory: 40,
        soldCount: 12,
        saleStartAt: SALE_OPEN_NOW,
        saleEndAt: SALE_END_NYE,
        minPerOrder: 1,
        maxPerOrder: 3,
        validityNote: "Admits 4 guests arriving together",
        sortOrder: 4,
      },
      {
        sku: "GAL-VIP",
        name: "VIP",
        description: "Elevated VIP deck overlooking main stage with premium bar",
        inclusions: ["VIP elevated zone", "Unlimited gala buffet", "Dedicated bar & valet"],
        pricePaise: 599900,
        taxRateBps: 1800,
        feePaise: 19900,
        totalInventory: 60,
        soldCount: 28,
        saleStartAt: SALE_OPEN_NOW,
        saleEndAt: SALE_END_NYE,
        minPerOrder: 1,
        maxPerOrder: 4,
        validityNote: "Single VIP guest access",
        sortOrder: 5,
      },
      {
        sku: "GAL-TABLE-6",
        name: "Table Package",
        description: "Reserved VIP lounge table for up to 6 guests with dedicated steward",
        inclusions: ["Reserved table for 6", "Curated starter platters & buffet", "Dedicated steward service"],
        pricePaise: 2499900,
        taxRateBps: 1800,
        feePaise: 49900,
        totalInventory: 12,
        soldCount: 5,
        saleStartAt: SALE_OPEN_NOW,
        saleEndAt: SALE_END_NYE,
        minPerOrder: 1,
        maxPerOrder: 2,
        validityNote: "Includes 6 VIP wristbands on single table QR",
        sortOrder: 6,
      },
    ],
  },
  {
    slug: "skyline-starlight-rooftop-hinjawadi",
    title: "Skyline Starlight Rooftop 2027",
    subtitle: "18th-floor open-air panoramic countdown with fireworks & melodic house",
    description:
      "Illustrative sample listing for Pune NYE 2027 preview (editable/unpublishable in Admin). Celebrate beneath Pune's West IT corridor sky with 360-degree terrace views, heated lounge cabanas, craft cocktail stations, and an open-air midnight fireworks display.",
    subcategorySlug: "rooftop",
    organizerId: "org-sample-skyline",
    isFeatured: true,
    locality: "Hinjawadi",
    venueName: "Aurelia Sky Deck, Phase 1 (Sample Venue)",
    fullAddress: "18th Floor, Meridian Business Tower, Hinjawadi Phase 1, Pune 411057",
    mapUrl: "https://maps.google.com/?q=Hinjawadi+Phase+1+Pune",
    latitude: 18.5913,
    longitude: 73.7389,
    posterUrl: "/posters/hinjawadi-skyline-rooftop.svg",
    startAt: new Date("2026-12-31T20:30:00+05:30"),
    endAt: new Date("2027-01-01T01:30:00+05:30"),
    highlights: [
      "Illustrative sample Pune NYE 2027 rooftop event",
      "Panoramic 18th-floor terrace with synchronized midnight fireworks",
      "Melodic Techno & Commercial Pop dual deck",
      "Heated cabana seating & live grill counters",
    ],
    rules: [
      "Minimum age 21+ with valid physical ID.",
      "Outside beverages, sharp objects, or drones strictly prohibited.",
      "Open-air rooftop venue; smart warm layers recommended.",
    ],
    policies: {
      cancellation: "Sample listing: Passes are non-cancellable once issued.",
      entry: "Fast-track QR check-in at Ground Lobby Desk before elevator access.",
    },
    categoryAttributes: {
      lineup: "DJ Kayaan & Live Percussionist Zoya",
      musicStyle: "Melodic House, Indie Dance & Bollywood",
      dressCode: "Evening Chic",
      ageLimit: "21+ Only",
      poolsideAccess: false,
      inclusionsSummary: "Open-air terrace entry, live grill counters on Couple/VIP passes",
    },
    seoTitle: "Skyline Starlight Rooftop 2027 — Hinjawadi, Pune | FunWindo",
    seoDescription:
      "Book digital passes for Skyline Starlight Rooftop NYE 2027 party in Hinjawadi, Pune.",
    options: [
      {
        sku: "SKY-SINGLE",
        name: "Single",
        description: "Open-air terrace general entry (1 guest)",
        inclusions: ["Sky deck floor access", "Midnight fireworks view"],
        pricePaise: 179900,
        taxRateBps: 1800,
        feePaise: 7500,
        totalInventory: 180,
        soldCount: 70,
        saleStartAt: SALE_OPEN_NOW,
        saleEndAt: SALE_END_NYE,
        minPerOrder: 1,
        maxPerOrder: 6,
        validityNote: "Valid 31 Dec 2026, 8:30 PM – 1:30 AM",
        sortOrder: 1,
      },
      {
        sku: "SKY-COUPLE",
        name: "Couple",
        description: "Couple sky deck access with buffet starters",
        inclusions: ["Admits 2 guests", "Live grill & buffet dinner", "2 welcome beverages"],
        pricePaise: 329900,
        taxRateBps: 1800,
        feePaise: 12500,
        totalInventory: 100,
        soldCount: 38,
        saleStartAt: SALE_OPEN_NOW,
        saleEndAt: SALE_END_NYE,
        minPerOrder: 1,
        maxPerOrder: 4,
        validityNote: "Admits 1 Couple (2 guests)",
        sortOrder: 2,
      },
      {
        sku: "SKY-GROUP-4",
        name: "Group of 4",
        description: "Squad bundle for 4 guests on the sky deck",
        inclusions: ["4 terrace passes", "Priority lift lane", "Shared appetizer platter"],
        pricePaise: 629900,
        taxRateBps: 1800,
        feePaise: 19900,
        totalInventory: 35,
        soldCount: 10,
        saleStartAt: SALE_OPEN_NOW,
        saleEndAt: SALE_END_NYE,
        minPerOrder: 1,
        maxPerOrder: 3,
        validityNote: "Admits 4 guests together",
        sortOrder: 3,
      },
      {
        sku: "SKY-CABANA-VIP",
        name: "Table Package",
        description: "Private heated Sky Cabana for 4 guests with table service",
        inclusions: ["Reserved heated cabana (4 pax)", "Full buffet & curated platter", "Priority valet"],
        pricePaise: 1599900,
        taxRateBps: 1800,
        feePaise: 34900,
        totalInventory: 10,
        soldCount: 4,
        saleStartAt: SALE_OPEN_NOW,
        saleEndAt: SALE_END_NYE,
        minPerOrder: 1,
        maxPerOrder: 2,
        validityNote: "Reserved cabana for up to 4 guests",
        sortOrder: 4,
      },
    ],
  },
  {
    slug: "mist-valley-estate-ny-retreat-mulshi",
    title: "Mist Valley Estate NYE Retreat",
    subtitle: "Lakeside lawns, sunset acoustic bonfire, poolside party & starlit dinner",
    description:
      "Illustrative sample listing for Pune NYE 2027 preview (editable/unpublishable in Admin). Escape city traffic for an open-lawn celebration overlooking Mulshi Lake featuring live acoustic sets at twilight, poolside DJ after 9 PM, bonfire lounges, and a lavish outdoor barbecue.",
    subcategorySlug: "resort-farmhouse",
    organizerId: "org-sample-mulshi",
    isFeatured: true,
    locality: "Mulshi",
    venueName: "Mist Valley Lakeside Lawns (Sample Estate)",
    fullAddress: "Paud-Mulshi Lake Road, Near Mulshi Dam, Pune 412108",
    mapUrl: "https://maps.google.com/?q=Mulshi+Lake+Pune",
    latitude: 18.5011,
    longitude: 73.5138,
    posterUrl: "/posters/mulshi-mist-estate.svg",
    startAt: new Date("2026-12-31T18:30:00+05:30"),
    endAt: new Date("2027-01-01T01:30:00+05:30"),
    highlights: [
      "Illustrative sample Mulshi resort & farmhouse celebration",
      "Twilight lakeside acoustic band + midnight DJ stage",
      "Poolside bonfire lounges & live charcoal barbecue",
      "Family-friendly dining lawns with dedicated kids zone",
    ],
    rules: [
      "Valid QR pass mandatory at estate entry gate.",
      "Poolside deck access is restricted from swimming after 9:00 PM for safety.",
      "Dedicated designated-driver lounge & ample estate parking available.",
    ],
    policies: {
      cancellation: "Sample listing: Passes non-refundable; transferable via Support up to 48h prior.",
      entry: "Sunset gates open 6:30 PM IST.",
    },
    categoryAttributes: {
      lineup: "The Sahyadri Acoustic Trio + DJ Kabir",
      musicStyle: "Acoustic Indie, Sunset Chill & Commercial Dance",
      dressCode: "Winter Resort Casual (Warm Jackets Recommended)",
      ageLimit: "All Ages (21+ Bar Wristbands)",
      poolsideAccess: true,
      inclusionsSummary: "Lawn entry, live barbecue & bonfire access; VIP includes poolside gazebo",
    },
    seoTitle: "Mist Valley Estate NYE Retreat — Mulshi, Pune | FunWindo",
    seoDescription:
      "Celebrate New Year 2027 lakeside in Mulshi with bonfires, live music, and digital QR passes on FunWindo.",
    options: [
      {
        sku: "MUL-SINGLE",
        name: "Single",
        description: "Single lakeside lawn entry with gala dinner buffet",
        inclusions: ["Estate & bonfire lawn entry", "Gala barbecue dinner"],
        pricePaise: 219900,
        taxRateBps: 1800,
        feePaise: 8500,
        totalInventory: 140,
        soldCount: 50,
        saleStartAt: SALE_OPEN_NOW,
        saleEndAt: SALE_END_NYE,
        minPerOrder: 1,
        maxPerOrder: 6,
        validityNote: "Valid 31 Dec 2026, 6:30 PM – 1:30 AM",
        sortOrder: 1,
      },
      {
        sku: "MUL-COUPLE",
        name: "Couple",
        description: "Couple estate pass with lakeside buffet & bonfire seating",
        inclusions: ["Admits 2 guests", "Barbecue & gala buffet", "Floating lantern release kit"],
        pricePaise: 399900,
        taxRateBps: 1800,
        feePaise: 13500,
        totalInventory: 90,
        soldCount: 34,
        saleStartAt: SALE_OPEN_NOW,
        saleEndAt: SALE_END_NYE,
        minPerOrder: 1,
        maxPerOrder: 4,
        validityNote: "Admits 1 Couple (2 guests)",
        sortOrder: 2,
      },
      {
        sku: "MUL-GROUP-4",
        name: "Group of 4",
        description: "Group pass for 4 guests including bonfire table",
        inclusions: ["4 estate passes", "Full buffet dinner", "2 lantern kits"],
        pricePaise: 749900,
        taxRateBps: 1800,
        feePaise: 22500,
        totalInventory: 30,
        soldCount: 9,
        saleStartAt: SALE_OPEN_NOW,
        saleEndAt: SALE_END_NYE,
        minPerOrder: 1,
        maxPerOrder: 3,
        validityNote: "Admits 4 guests",
        sortOrder: 3,
      },
      {
        sku: "MUL-GAZEBO-VIP",
        name: "VIP",
        description: "Private Poolside Gazebo Table for up to 6 guests",
        inclusions: ["Private poolside gazebo (6 pax)", "Dedicated server", "Gala dinner & desserts"],
        pricePaise: 1999900,
        taxRateBps: 1800,
        feePaise: 39900,
        totalInventory: 8,
        soldCount: 3,
        saleStartAt: SALE_OPEN_NOW,
        saleEndAt: SALE_END_NYE,
        minPerOrder: 1,
        maxPerOrder: 2,
        validityNote: "Private gazebo for 6 guests",
        sortOrder: 4,
      },
    ],
  },
  {
    slug: "neon-vault-afterdark-baner",
    title: "Neon Vault Afterdark 2027",
    subtitle: "High-energy underground club night, laser light show & bassline showcase",
    description:
      "Illustrative sample listing for Pune NYE 2027 preview (editable/unpublishable in Admin). Baner High Street's premier club sanctuary turns up the voltage with synchronized 3D laser arrays, custom Funktion-One sound tuning, and non-stop hip-hop, EDM, and techno until 2:30 AM.",
    subcategorySlug: "dj-nightclub",
    organizerId: "org-sample-galaxia",
    isFeatured: true,
    locality: "Baner",
    venueName: "Vault 27 Club & Lounge (Sample Venue)",
    fullAddress: "Level 2, High Street Plaza, Baner Road, Pune 411045",
    mapUrl: "https://maps.google.com/?q=Baner+High+Street+Pune",
    latitude: 18.559,
    longitude: 73.7868,
    posterUrl: "/posters/baner-neon-vault.svg",
    startAt: new Date("2026-12-31T21:00:00+05:30"),
    endAt: new Date("2027-01-01T02:30:00+05:30"),
    highlights: [
      "Illustrative sample Baner nightclub NYE event",
      "Synchronized 3D laser ceiling & CO2 midnight drop",
      "Back-to-back Hip-Hop, Commercial EDM & Afro-Tech sets",
      "Dedicated VIP backstage & neon booth zones",
    ],
    rules: [
      "Strictly 21+ entry; physical photo ID verification at door.",
      "Club smart footwear required (no open sandals or slippers).",
      "Zero tolerance for prohibited substances or disorderly conduct.",
    ],
    policies: {
      cancellation: "Sample listing: Passes non-refundable.",
      entry: "Doors open 9:00 PM IST.",
    },
    categoryAttributes: {
      lineup: "DJ Rhea, MC Blaze & Synth Collective",
      musicStyle: "Hip-Hop, Commercial EDM & Techno",
      dressCode: "Club Chic / Neon Accents",
      ageLimit: "21+ Only",
      poolsideAccess: false,
      inclusionsSummary: "Club floor entry + cover credit on Couple/VIP passes",
    },
    seoTitle: "Neon Vault Afterdark 2027 — Baner, Pune | FunWindo",
    seoDescription:
      "Get instant QR tickets for Neon Vault Afterdark NYE 2027 club party in Baner, Pune.",
    options: [
      {
        sku: "BAN-SINGLE",
        name: "Single",
        description: "Single club floor entry pass",
        inclusions: ["Main dance floor access", "1 welcome beverage token"],
        pricePaise: 149900,
        taxRateBps: 1800,
        feePaise: 6500,
        totalInventory: 220,
        soldCount: 95,
        saleStartAt: SALE_OPEN_NOW,
        saleEndAt: SALE_END_NYE,
        minPerOrder: 1,
        maxPerOrder: 6,
        validityNote: "Valid 31 Dec 2026, 9:00 PM – 2:30 AM",
        sortOrder: 1,
      },
      {
        sku: "BAN-COUPLE",
        name: "Couple",
        description: "Couple club floor pass with fast-lane entry",
        inclusions: ["Admits 2 guests", "Fast-lane door check-in", "2 welcome tokens"],
        pricePaise: 279900,
        taxRateBps: 1800,
        feePaise: 11000,
        totalInventory: 110,
        soldCount: 48,
        saleStartAt: SALE_OPEN_NOW,
        saleEndAt: SALE_END_NYE,
        minPerOrder: 1,
        maxPerOrder: 4,
        validityNote: "Admits 1 Couple (2 guests)",
        sortOrder: 2,
      },
      {
        sku: "BAN-VIP",
        name: "VIP",
        description: "VIP Backstage & Elevated Bar Zone access",
        inclusions: ["VIP backstage deck", "Gourmet bar bites", "Dedicated VIP bar"],
        pricePaise: 429900,
        taxRateBps: 1800,
        feePaise: 15000,
        totalInventory: 45,
        soldCount: 19,
        saleStartAt: SALE_OPEN_NOW,
        saleEndAt: SALE_END_NYE,
        minPerOrder: 1,
        maxPerOrder: 4,
        validityNote: "Single VIP guest access",
        sortOrder: 3,
      },
      {
        sku: "BAN-BOOTH-5",
        name: "Table Package",
        description: "Private Neon VIP Booth for 5 guests",
        inclusions: ["Reserved booth (5 pax)", "Starter platters", "Dedicated host"],
        pricePaise: 1749900,
        taxRateBps: 1800,
        feePaise: 34900,
        totalInventory: 10,
        soldCount: 4,
        saleStartAt: SALE_OPEN_NOW,
        saleEndAt: SALE_END_NYE,
        minPerOrder: 1,
        maxPerOrder: 2,
        validityNote: "Admits 5 VIP booth guests",
        sortOrder: 4,
      },
    ],
  },
  {
    slug: "aurum-jazz-symphony-viman-nagar",
    title: "Aurum Jazz & Live Symphony Gala",
    subtitle: "7-piece live jazz ensemble, candlelit courtyards & 5-course NYE dining",
    description:
      "Illustrative sample listing for Pune NYE 2027 preview (Coming Soon tier state). An intimate black-tie inspired evening in Viman Nagar celebrating timeless jazz standards, contemporary Indian fusion, and a curated five-course sit-down feast before the midnight chimes.",
    subcategorySlug: "live-music",
    organizerId: "org-sample-aurum",
    isFeatured: true,
    locality: "Viman Nagar",
    venueName: "The Aurum Courtyard Amphitheatre (Sample Venue)",
    fullAddress: "Symbiosis Road, Clover Park, Viman Nagar, Pune 411014",
    mapUrl: "https://maps.google.com/?q=Viman+Nagar+Pune",
    latitude: 18.5679,
    longitude: 73.9143,
    posterUrl: "/posters/viman-jazz-symphony.svg",
    startAt: new Date("2026-12-31T19:30:00+05:30"),
    endAt: new Date("2027-01-01T01:00:00+05:30"),
    highlights: [
      "Illustrative sample live music & gala dinner (Coming Soon sale window)",
      "7-piece live jazz & fusion symphony under candlelit courtyard arches",
      "Curated 5-course sit-down NYE tasting menu included",
      "Acoustically balanced seating for relaxed conversation & celebration",
    ],
    rules: [
      "Ticket sales open 20 Dec 2026 at 12:00 PM IST.",
      "Formal / cocktail attire encouraged.",
      "Seated concert dining; doors open 7:30 PM IST.",
    ],
    policies: {
      cancellation: "Sample listing: Full refund eligible up to 72 hours before event start.",
      entry: "Reserved courtyard seating assigned by tier.",
    },
    categoryAttributes: {
      lineup: "The Deccan Brass & Strings Collective",
      musicStyle: "Live Jazz, Acoustic Soul & Fusion Symphony",
      dressCode: "Black-Tie Optional / Evening Formal",
      ageLimit: "18+ (21+ Beverage Service)",
      poolsideAccess: false,
      inclusionsSummary: "Seated amphitheatre access + 5-course gala tasting dinner",
    },
    seoTitle: "Aurum Jazz & Live Symphony Gala — Viman Nagar, Pune | FunWindo",
    seoDescription:
      "Coming soon: Reserve candlelit New Year 2027 live music & gala dinner passes in Viman Nagar, Pune.",
    options: [
      {
        sku: "VIM-SINGLE",
        name: "Single",
        description: "Single amphitheatre seat & 5-course gala dinner",
        inclusions: ["Seated courtyard access", "5-course gourmet dinner"],
        pricePaise: 299900,
        taxRateBps: 1800,
        feePaise: 9900,
        totalInventory: 120,
        soldCount: 0,
        saleStartAt: SALE_COMING_SOON, // Future sale start -> Coming Soon!
        saleEndAt: SALE_END_NYE,
        minPerOrder: 1,
        maxPerOrder: 6,
        validityNote: "Sales open 20 Dec 2026, 12:00 PM IST",
        sortOrder: 1,
      },
      {
        sku: "VIM-COUPLE",
        name: "Couple",
        description: "Reserved candlelit table for 2 with 5-course dinner",
        inclusions: ["Private table for 2", "5-course chef tasting menu", "2 sparkling toasts"],
        pricePaise: 549900,
        taxRateBps: 1800,
        feePaise: 16900,
        totalInventory: 80,
        soldCount: 0,
        saleStartAt: SALE_COMING_SOON,
        saleEndAt: SALE_END_NYE,
        minPerOrder: 1,
        maxPerOrder: 4,
        validityNote: "Sales open 20 Dec 2026, 12:00 PM IST",
        sortOrder: 2,
      },
      {
        sku: "VIM-VIP-TABLE",
        name: "Table Package",
        description: "VIP Front-Row Acoustic Table for 4 guests",
        inclusions: ["Front-row stage table (4 pax)", "Chef tasting menu", "Valet & host service"],
        pricePaise: 1499900,
        taxRateBps: 1800,
        feePaise: 34900,
        totalInventory: 12,
        soldCount: 0,
        saleStartAt: SALE_COMING_SOON,
        saleEndAt: SALE_END_NYE,
        minPerOrder: 1,
        maxPerOrder: 2,
        validityNote: "Sales open 20 Dec 2026, 12:00 PM IST",
        sortOrder: 3,
      },
    ],
  },
  {
    slug: "velvet-pulse-terrace-wakad",
    title: "Velvet Pulse Terrace Soirée",
    subtitle: "Intimate West Pune rooftop lounge, champagne arches & curated house beats",
    description:
      "Illustrative sample listing for Pune NYE 2027 preview (Sold Out state verification). Set atop Wakad's boutique terrace lounge, Velvet Pulse pairs warm velvet banquettes, craft mixology, and sunset-to-midnight house rhythms. All sample passes are currently allocated to demonstrate Sold Out inventory handling.",
    subcategorySlug: "rooftop",
    organizerId: "org-sample-skyline",
    isFeatured: true,
    locality: "Wakad",
    venueName: "Velvet Terrace Lounge, Wakad (Sample Venue)",
    fullAddress: "Rooftop Level, Sapphire Square, Wakad-Hinjawadi Link Road, Pune 411057",
    mapUrl: "https://maps.google.com/?q=Wakad+Pune",
    latitude: 18.5987,
    longitude: 73.7604,
    posterUrl: "/posters/wakad-velvet-pulse.svg",
    startAt: new Date("2026-12-31T20:00:00+05:30"),
    endAt: new Date("2027-01-01T01:30:00+05:30"),
    highlights: [
      "Illustrative sample Wakad rooftop event (Sold Out state)",
      "Curated sunset-to-midnight deep house & nu-disco",
      "Boutique capacity terrace lounge",
      "Admin-editable inventory to reopen tiers anytime",
    ],
    rules: [
      "21+ age limit enforced with physical photo ID.",
      "Boutique capacity limit strictly observed.",
    ],
    policies: {
      cancellation: "Sample listing: No on-spot gate tickets available once Sold Out.",
      entry: "Pre-booked QR pass holders admitted from 8:00 PM IST.",
    },
    categoryAttributes: {
      lineup: "DJ Tara & Saxophonist Arjun",
      musicStyle: "Deep House, Nu-Disco & Commercial",
      dressCode: "Smart Lounge Attire",
      ageLimit: "21+ Only",
      poolsideAccess: false,
      inclusionsSummary: "Boutique rooftop entry & welcome beverage",
    },
    seoTitle: "Velvet Pulse Terrace Soirée — Wakad, Pune | FunWindo",
    seoDescription:
      "Velvet Pulse Terrace Soirée NYE 2027 rooftop experience in Wakad, Pune.",
    options: [
      {
        sku: "WAK-SINGLE",
        name: "Single",
        description: "Single boutique terrace lounge pass",
        inclusions: ["Terrace floor entry", "1 welcome beverage"],
        pricePaise: 159900,
        taxRateBps: 1800,
        feePaise: 6900,
        totalInventory: 120,
        soldCount: 120, // Fully sold out
        saleStartAt: SALE_OPEN_NOW,
        saleEndAt: SALE_END_NYE,
        minPerOrder: 1,
        maxPerOrder: 4,
        validityNote: "Valid 31 Dec 2026, 8:00 PM – 1:30 AM",
        sortOrder: 1,
      },
      {
        sku: "WAK-COUPLE",
        name: "Couple",
        description: "Couple terrace lounge pass",
        inclusions: ["Admits 2 guests", "2 welcome drinks", "Midnight toast"],
        pricePaise: 299900,
        taxRateBps: 1800,
        feePaise: 11900,
        totalInventory: 60,
        soldCount: 60, // Fully sold out
        saleStartAt: SALE_OPEN_NOW,
        saleEndAt: SALE_END_NYE,
        minPerOrder: 1,
        maxPerOrder: 2,
        validityNote: "Admits 1 Couple (2 guests)",
        sortOrder: 2,
      },
      {
        sku: "WAK-GROUP-4",
        name: "Group of 4",
        description: "Group of 4 velvet lounge pass",
        inclusions: ["4 terrace entries", "Reserved high-top table"],
        pricePaise: 579900,
        taxRateBps: 1800,
        feePaise: 19900,
        totalInventory: 20,
        soldCount: 20, // Fully sold out
        saleStartAt: SALE_OPEN_NOW,
        saleEndAt: SALE_END_NYE,
        minPerOrder: 1,
        maxPerOrder: 2,
        validityNote: "Admits 4 guests",
        sortOrder: 3,
      },
    ],
  },
];

export async function seedDatabase(): Promise<void> {
  // 1. Seed 5 RBAC admin users (one per role)
  const adminByRole = new Map<AdminRole, string>();
  const passwordHash = hashPassword(ADMIN_SEED_PASSWORD);

  for (const admin of ADMIN_USERS) {
    const record = await prisma.adminUser.upsert({
      where: { email: admin.email },
      create: {
        email: admin.email,
        name: admin.name,
        role: admin.role,
        passwordHash,
        isActive: true,
      },
      update: {
        name: admin.name,
        role: admin.role,
        passwordHash,
        isActive: true,
      },
    });
    adminByRole.set(admin.role, record.id);
  }

  const superAdminId = adminByRole.get(AdminRole.SUPER_ADMIN) ?? null;

  // 2. Seed 4 marketplace categories (Events active; Stays/Adventure/Experiences roadmap-ready)
  const categoryIdBySlug = new Map<string, string>();
  for (const cat of CATEGORIES) {
    const record = await prisma.category.upsert({
      where: { slug: cat.slug },
      create: {
        slug: cat.slug,
        name: cat.name,
        description: cat.description,
        icon: cat.icon,
        bannerUrl: cat.bannerUrl,
        defaultBookingType: cat.defaultBookingType,
        attributeSchema: cat.attributeSchema,
        isActive: cat.isActive,
        isFeatured: cat.isFeatured,
        sortOrder: cat.sortOrder,
        seoTitle: cat.seoTitle,
        seoDescription: cat.seoDescription,
      },
      update: {
        name: cat.name,
        description: cat.description,
        icon: cat.icon,
        bannerUrl: cat.bannerUrl,
        defaultBookingType: cat.defaultBookingType,
        attributeSchema: cat.attributeSchema,
        isActive: cat.isActive,
        isFeatured: cat.isFeatured,
        sortOrder: cat.sortOrder,
        seoTitle: cat.seoTitle,
        seoDescription: cat.seoDescription,
      },
    });
    categoryIdBySlug.set(cat.slug, record.id);
  }

  const eventsCategoryId = categoryIdBySlug.get("events");
  if (!eventsCategoryId) {
    throw new Error("Failed to resolve seeded 'events' category ID");
  }

  // 3. Seed 4 Event Subcategories
  const subcategoryIdBySlug = new Map<string, string>();
  for (const sub of EVENT_SUBCATEGORIES) {
    const record = await prisma.subcategory.upsert({
      where: {
        categoryId_slug: {
          categoryId: eventsCategoryId,
          slug: sub.slug,
        },
      },
      create: {
        categoryId: eventsCategoryId,
        slug: sub.slug,
        name: sub.name,
        isActive: true,
        sortOrder: sub.sortOrder,
      },
      update: {
        name: sub.name,
        isActive: true,
        sortOrder: sub.sortOrder,
      },
    });
    subcategoryIdBySlug.set(sub.slug, record.id);
  }

  // 4. Seed Configurable Site Policies
  for (const policy of SITE_POLICIES) {
    await prisma.sitePolicy.upsert({
      where: { key: policy.key },
      create: {
        key: policy.key,
        title: policy.title,
        contentMarkdown: policy.contentMarkdown,
        updatedByUserId: superAdminId,
      },
      update: {
        title: policy.title,
        contentMarkdown: policy.contentMarkdown,
        updatedByUserId: superAdminId,
      },
    });
  }

  // 5. Seed 4 Sample Pune Organizers
  for (const org of SAMPLE_ORGANIZERS) {
    await prisma.organizer.upsert({
      where: { id: org.id },
      create: {
        id: org.id,
        legalName: org.legalName,
        brandName: org.brandName,
        contactName: org.contactName,
        contactEmail: org.contactEmail,
        contactPhone: org.contactPhone,
        authorizationStatus: org.authorizationStatus,
        authorizationRef: org.authorizationRef,
        agreementSignedAt: org.agreementSignedAt,
        commissionType: org.commissionType,
        commissionValue: org.commissionValue,
        kycStatus: org.kycStatus,
        permissionsChecklist: org.permissionsChecklist,
        bankDetailsEncrypted: org.bankDetailsEncrypted,
        isActive: true,
      },
      update: {
        legalName: org.legalName,
        brandName: org.brandName,
        contactName: org.contactName,
        contactEmail: org.contactEmail,
        contactPhone: org.contactPhone,
        authorizationStatus: org.authorizationStatus,
        authorizationRef: org.authorizationRef,
        agreementSignedAt: org.agreementSignedAt,
        commissionType: org.commissionType,
        commissionValue: org.commissionValue,
        kycStatus: org.kycStatus,
        permissionsChecklist: org.permissionsChecklist,
        bankDetailsEncrypted: org.bankDetailsEncrypted,
        isActive: true,
      },
    });
  }

  // 6. Seed 6 Illustrative Sample Pune NYE 2027 Events & Configurable Ticket Tiers
  let totalTiers = 0;
  for (const event of SAMPLE_EVENTS) {
    const subcategoryId = subcategoryIdBySlug.get(event.subcategorySlug) ?? null;

    const listing = await prisma.listing.upsert({
      where: { slug: event.slug },
      create: {
        slug: event.slug,
        title: event.title,
        subtitle: event.subtitle,
        description: event.description,
        categoryId: eventsCategoryId,
        subcategoryId,
        organizerId: event.organizerId,
        bookingType: BookingType.EVENT_TICKET,
        status: ListingStatus.PUBLISHED,
        isFeatured: event.isFeatured,
        isSample: true,
        city: "Pune",
        locality: event.locality,
        venueName: event.venueName,
        fullAddress: event.fullAddress,
        mapUrl: event.mapUrl,
        latitude: event.latitude,
        longitude: event.longitude,
        posterUrl: event.posterUrl,
        galleryUrls: [event.posterUrl],
        startAt: event.startAt,
        endAt: event.endAt,
        highlights: event.highlights,
        rules: event.rules,
        policies: event.policies,
        categoryAttributes: event.categoryAttributes,
        seoTitle: event.seoTitle,
        seoDescription: event.seoDescription,
        ogImageUrl: event.posterUrl,
      },
      update: {
        title: event.title,
        subtitle: event.subtitle,
        description: event.description,
        categoryId: eventsCategoryId,
        subcategoryId,
        organizerId: event.organizerId,
        bookingType: BookingType.EVENT_TICKET,
        status: ListingStatus.PUBLISHED,
        isFeatured: event.isFeatured,
        isSample: true,
        city: "Pune",
        locality: event.locality,
        venueName: event.venueName,
        fullAddress: event.fullAddress,
        mapUrl: event.mapUrl,
        latitude: event.latitude,
        longitude: event.longitude,
        posterUrl: event.posterUrl,
        galleryUrls: [event.posterUrl],
        startAt: event.startAt,
        endAt: event.endAt,
        highlights: event.highlights,
        rules: event.rules,
        policies: event.policies,
        categoryAttributes: event.categoryAttributes,
        seoTitle: event.seoTitle,
        seoDescription: event.seoDescription,
        ogImageUrl: event.posterUrl,
      },
    });

    for (const opt of event.options) {
      await prisma.listingOption.upsert({
        where: {
          listingId_sku: {
            listingId: listing.id,
            sku: opt.sku,
          },
        },
        create: {
          listingId: listing.id,
          sku: opt.sku,
          name: opt.name,
          description: opt.description,
          inclusions: opt.inclusions,
          pricePaise: opt.pricePaise,
          taxRateBps: opt.taxRateBps,
          feePaise: opt.feePaise,
          totalInventory: opt.totalInventory,
          soldCount: opt.soldCount,
          saleStartAt: opt.saleStartAt,
          saleEndAt: opt.saleEndAt,
          minPerOrder: opt.minPerOrder,
          maxPerOrder: opt.maxPerOrder,
          validityNote: opt.validityNote,
          metadata: { isSample: true },
          isActive: true,
          sortOrder: opt.sortOrder,
        },
        update: {
          name: opt.name,
          description: opt.description,
          inclusions: opt.inclusions,
          pricePaise: opt.pricePaise,
          taxRateBps: opt.taxRateBps,
          feePaise: opt.feePaise,
          totalInventory: opt.totalInventory,
          saleStartAt: opt.saleStartAt,
          saleEndAt: opt.saleEndAt,
          minPerOrder: opt.minPerOrder,
          maxPerOrder: opt.maxPerOrder,
          validityNote: opt.validityNote,
          metadata: { isSample: true },
          isActive: true,
          sortOrder: opt.sortOrder,
        },
      });
      totalTiers += 1;
    }
  }

  console.log(
    `[funwindo/seed] Seeded ${ADMIN_USERS.length} admin users (using SEED_ADMIN_PASSWORD from env), ${CATEGORIES.length} categories, ${EVENT_SUBCATEGORIES.length} subcategories, ${SITE_POLICIES.length} site policies, ${SAMPLE_ORGANIZERS.length} sample organizers, ${SAMPLE_EVENTS.length} sample Pune NYE 2027 events, and ${totalTiers} ticket tiers.`,
  );
}

async function main() {
  try {
    await seedDatabase();
  } finally {
    await prisma.$disconnect();
    await disconnectPrisma();
  }
}

main().catch((error) => {
  console.error("[funwindo/seed] Seed failed:", error);
  process.exit(1);
});
