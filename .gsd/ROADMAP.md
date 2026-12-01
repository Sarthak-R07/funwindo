# FunWindo.com — Implementation Roadmap

## Phase 1: Foundation, Database Schema & Core Domain Logic
**Goal:** Scaffold Next.js App Router TypeScript workspace in `D:\Agency\funwindo`, configure Tailwind design system & brand assets, implement the modular PostgreSQL/Prisma schema (supporting both Docker Postgres and local PGlite driver fallback for zero-friction local runs), seed admin roles, categories, policies, and illustrative sample Pune NYE events, and establish pure core domain services (pricing, QR signing, RBAC auth, Razorpay/Sandbox adapter).
- **Plans:**
  - `01-01`: Project scaffold, brand SVG assets, Tailwind v4 tokens, Prisma PostgreSQL schema & PGlite/PG dual connector
  - `01-02`: Core libraries (Auth/RBAC, Pricing & Commission calculator, HMAC QR token signer, Payment provider abstraction) + seed script & unit tests

## Phase 2: Booking Engine, Payments, Ticketing PDF & Admin APIs
**Goal:** Implement atomic checkout order creation with row-level inventory reservation locks, Razorpay + Sandbox payment verification, idempotent webhooks, failure/timeout inventory release, PDF ticket generation, Email/WhatsApp notification pipeline, analytics tracking API, and full RBAC-protected Admin REST APIs (categories, listings, ticket options, organizers, bookings, refunds, QR check-in, commission reports + CSV export).
- **Plans:**
  - `02-01`: Checkout, inventory reservation lock, Razorpay/Sandbox verification, idempotent webhook, failure release & unit/API integration tests
  - `02-02`: Ticket PDF generator, QR check-in engine, notifications, analytics endpoint & Admin RBAC API suite

## Phase 3: Customer-Facing Pages (5 Core Pages + Legal/Support)
**Goal:** Build the distinctive, mobile-first FunWindo storefront covering all 5 required customer page types plus dynamic category/destination routes, SEO/Open Graph metadata, UTM attribution, WhatsApp sharing, checkout UI, and verified confirmation & digital QR ticket wallet page.
- **Plans:**
  - `03-01`: Shared layout/navigation/footer, Homepage (`/`), Events Listing (`/new-year-pune`, `/events`, `/destinations/[city]`, `/categories/[slug]`), and Policy/Support pages
  - `03-02`: Campaign-optimized Event Details (`/events/[slug]`), mobile-friendly Checkout (`/checkout`, `/booking`), and Confirmation & Digital Ticket (`/booking-confirmation/[reference]`)

## Phase 4: Admin Panel, Gate Scanner & End-to-End Launch Gate Verification
**Goal:** Build the complete `/admin` dashboard, category/listing/ticket/organizer/booking/payment/refund/commission/user/policy modules, mobile QR gate scanner with manual fallback, and run full launch-gate empirical verification (unit tests, integration lifecycle test, production build, and live headless browser screenshots & responsive checks).
- **Plans:**
  - `04-01`: Admin login & layout, Dashboard, Category & Listing/Ticket builders, Organizer & Policy/User/Audit UI
  - `04-02`: Admin Bookings/Payments/Refunds/Commission CSV UI + Gate QR Check-in Scanner (`/admin/checkin`)
  - `04-03`: Comprehensive Launch Gate E2E verification, browser screenshots, README/handover documentation & final audit
