# FunWindo.com — Phase 1 MVP & Modular Marketplace Specification

Status: FINALIZED
Version: 1.0.0
Updated: 2026-12-01
Project Directory: `D:\Agency\funwindo`
Source Brief: `FUNWINDO.COM — Website Content & Development Brief (Pages 1–20)`

---

## 1. Vision & Product Scope

**FunWindo.com** (*"Luxury Is Finding You."*) is a mobile-first, commission-based event discovery, ticket booking, payment verification, and digital QR ticketing marketplace.

- **Phase 1 Launch Focus**: Pune New Year 2027 celebrations (31 December 2026).
- **Primary Traffic Channels**: Paid Instagram ads/reels, Instagram bio links, influencer campaigns, WhatsApp broadcasts, and direct share links pointing primarily to dedicated event pages (`/events/{event-slug}`) and the Pune NYE listing (`/new-year-pune`).
- **Architectural Mandate (Appendix)**: Build Phase 1 fast and clean for fixed-date Pune NYE 2027 event ticketing, while anchoring the database, routing, and admin system on a **modular multi-category marketplace foundation** supporting future `Events`, `Stays`, `Adventure`, `Experiences`, and `/destinations/{city}` without database redesign or rebuilds.

### In Scope (Phase 1 MVP)
1. **Five Customer-Facing Page Types** (+ legal/support pages):
   - `/` — Homepage (Brand hero, 4 categories, 6–10 featured events, trust/value props, FAQ/support, footer)
   - `/new-year-pune` (plus `/events`, `/destinations/[city]`, and dynamic `/categories/[slug]` for admin-activated categories) — Filterable, sortable listing catalog with SEO/OG metadata
   - `/events/[slug]` — Individual event details landing page (campaign-optimized, configurable ticket categories, venue/map, rules, policies, sticky mobile CTA, WhatsApp/social share, UTM capture)
   - `/checkout` (and `/booking` alias) — 1–2 minute mobile-first checkout with server-side validation, atomic inventory reservation lock, Razorpay (plus pluggable sandbox test adapter) order creation, HMAC signature verification, and idempotent webhooks
   - `/booking-confirmation/[reference]` — Secure verified confirmation page with unique opaque signed QR tickets, PDF ticket download, email/WhatsApp delivery status & resend, organizer support & entry details
   - Support & Policy Pages: `/about`, `/contact`, `/policies/terms`, `/policies/privacy`, `/policies/refund` (content editable via Admin)
2. **Admin & Operations Console (`/admin`)**:
   - Role-based access control (`SUPER_ADMIN`, `EVENT_MANAGER`, `SUPPORT`, `FINANCE`, `GATE_STAFF`)
   - Overview dashboard (GMV, bookings by status, event-wise sales)
   - Category & subcategory manager (no-code category creation + dynamic attribute schemas)
   - Listing & event manager (draft/publish/unpublish/close, dynamic attributes, SEO/OG, booking types)
   - Ticket type & inventory manager (no hard-coded prices; sale windows; min/max per order; audit logs)
   - Organizer/provider manager (authorization tracking, KYC/safety permissions checklist, commission terms, restricted bank details)
   - Booking management (search, inspect, resend ticket, revoke/reissue ticket with audit trail)
   - Payment & refund console (gateway references, webhook logs, role-restricted refunds)
   - Commission & reconciliation reports (GMV, commission, gateway fees, refunds, organizer payable + CSV export)
   - Authenticated QR gate check-in scanner + manual token/booking-ref fallback + duplicate-scan rejection
   - Audit logs & configurable policy editor
3. **Brand Assets & Seed Data Strategy**:
   - Bespoke SVG FunWindo logo/wordmark reflecting brand colors (Blue, Sunset Orange, White) + New Year 2027 Midnight Navy/Purple & Gold accents
   - Database-seeded sample Pune NYE 2027 draft/demo events and sample organizers (never hard-coded in components; fully editable/unpublishable from Admin; clearly marked as illustrative sample listings until verified by organizers)

### Explicitly Out of Scope (Phase 1)
- Native iOS/Android mobile apps
- Loyalty program, subscriptions, or ML recommendation engines
- Airline/hotel GDS inventory sync or complex room-allocation matrices
- Automated gateway split settlement payouts (prepared via commission ledger; automated payouts deferred pending provider/tax sign-off)
- Self-service organizer login portal (Phase 2/3)

---

## 2. Technology Stack

| Layer | Selection | Notes |
|-------|-----------|-------|
| Framework | **Next.js 15/16 (App Router, TypeScript)** | SSR/ISR for SEO & Open Graph on landing/event pages; Route Handlers for API |
| Styling | **Tailwind CSS v4 + custom design tokens** | Mobile-first responsive UI with zero horizontal overflow |
| Database | **PostgreSQL + Prisma ORM** | Standard `postgresql` schema; Docker `postgres:16` config + embedded PGlite adapter option for local zero-daemon runs/CI |
| Payment Gateway | **Razorpay** (`PaymentProvider` adapter) | Server-side order creation, HMAC-SHA256 verification, idempotent webhooks, plus compliant Sandbox Test Adapter when keys are unconfigured |
| QR & PDF | **`qrcode` + `pdfkit` (or `pdf-lib`)** | Cryptographically signed opaque QR payloads (zero PII) + downloadable PDF passes |
| Auth & Security | **Signed `httpOnly` JWT/HMAC session (`jose`) + Node `crypto.scrypt`** | RBAC enforcement on all `/admin` and `/api/admin` routes; rate limiting; Zod input validation |
| Notifications | **Nodemailer / Resend + WhatsApp Business API adapter** | Replaceable provider interfaces with database `NotificationLog` & manual/sandbox fallback |
| Analytics | **GA4 + Meta Pixel (consent-gated) + internal `AnalyticsEvent` store** | Tracks all 13 funnel events with UTM attribution and zero PII exposure |
| Testing | **Vitest + Playwright / Edge verification** | Unit tests (pricing, signature, QR, inventory lock), API integration tests, and live E2E acceptance suite |

---

## 3. Non-Negotiable Security & Business Rules

1. **Zero Hard-Coded Event Data or Prices**: Every event, category, ticket tier, price, fee, tax rule, policy, and commission rate is read from PostgreSQL and editable via Admin.
2. **Never Trust Client Totals**: Checkout server-side logic fetches `TicketType` prices, fees, and taxes from DB inside a database transaction (`SELECT ... FOR UPDATE`), verifies availability, and calculates payable totals on the server.
3. **Atomic Inventory Locking**: Pending checkout orders reserve inventory for a configurable TTL (`RESERVATION_TTL_MINUTES`, default 15 min) so simultaneous buyers cannot oversell. Expired/failed reservations release automatically.
4. **Verified Payment Only**: Bookings transition to `CONFIRMED` and issue QR tickets **only** after server-side Razorpay signature verification or verified idempotent webhook processing. Browser redirects never confirm payment.
5. **No Card/CVV/UPI PIN Storage**: All payment entry runs exclusively inside gateway checkout/SDK (or test simulator modal); FunWindo stores only gateway order/payment IDs and status.
6. **Zero PII in QR Codes & Confirmation URLs**: QR payloads carry only an opaque signed token (`ticketId + randomNonce + HMAC`). Staff check-in requires authenticated `GATE_STAFF` (or admin) session.
7. **Idempotent Webhooks**: Duplicate webhook deliveries check existing `WebhookEvent` / `Payment` status inside a transaction and return `200` without duplicating bookings, tickets, or inventory decrements.
8. **Audit Trail**: All admin price edits, inventory edits, ticket revocations/reissues, refunds, and commission/organizer updates write immutable `AuditLog` entries.
