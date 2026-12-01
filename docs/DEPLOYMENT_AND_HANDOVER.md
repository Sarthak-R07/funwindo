# FunWindo.com — Deployment, Integrations & Developer Handover Guide

This document covers all operational handover requirements from Sections 11–12 and Appendix Sections 6–9 of the FunWindo Website Content & Development Brief.

---

## 1. Environments & Production Deployment

### Recommended Production Hosting
- **Application Runtime:** Node.js 20/24+ container (AWS ECS / App Runner / EC2 behind ALB + HTTPS, or Vercel/managed Node host supporting long-lived Next.js Route Handlers).
- **Database:** Managed PostgreSQL 16+ (AWS RDS PostgreSQL, Neon, or Supabase Postgres) with automated daily snapshots and point-in-time recovery.
- **Note on `pglite://`:** `pglite://` is intended strictly for local development and automated test suites. **Production deployments MUST use a managed `postgresql://` connection string** so concurrent web workers share a multi-connection database pool (`@prisma/adapter-pg`).

### Required Production Environment Variables
```env
DATABASE_URL="postgresql://<user>:<password>@<host>:5432/<db>?sslmode=require"
AUTH_SECRET="<32+ byte random hex/base64 secret>"
QR_SIGNING_SECRET="<distinct 32+ byte random hex/base64 secret>"

PAYMENT_MODE="razorpay"
RAZORPAY_KEY_ID="rzp_live_..."
RAZORPAY_KEY_SECRET="..."
RAZORPAY_WEBHOOK_SECRET="..."

RESERVATION_TTL_MINUTES="15"

EMAIL_MODE="resend"        # or "smtp"
RESEND_API_KEY="re_..."
EMAIL_FROM="FunWindo <tickets@funwindo.com>"
# Or if EMAIL_MODE="smtp":
# SMTP_RELAY_URL="..."
# SMTP_RELAY_TOKEN="..."

WHATSAPP_MODE="meta"
WHATSAPP_ACCESS_TOKEN="..."
WHATSAPP_PHONE_NUMBER_ID="..."

NEXT_PUBLIC_SITE_URL="https://www.funwindo.com"
NEXT_PUBLIC_WHATSAPP_SUPPORT_NUMBER="91XXXXXXXXXX"
NEXT_PUBLIC_GA_MEASUREMENT_ID="G-XXXXXXXXXX"
NEXT_PUBLIC_META_PIXEL_ID="XXXXXXXXXXXXXXX"
```

### Production Build & Migration Commands
```bash
npm ci
npx prisma generate
npx prisma db push        # or prisma migrate deploy once migrations are baselined
npm run build
npm run start
```

---

## 2. Payment Gateway & Webhook Configuration (Razorpay)

1. Confirm marketplace/event-ticketing account approval and settlement/GST arrangement with Razorpay before enabling live traffic.
2. In Razorpay Dashboard (`Settings -> Webhooks`):
   - **Webhook URL:** `https://www.funwindo.com/api/webhooks/razorpay`
   - **Events to enable:** `payment.captured`, `order.paid`, `payment.failed`
   - **Secret:** Copy the exact secret into `RAZORPAY_WEBHOOK_SECRET`.
3. **Security Guarantees Implemented:**
   - Checkout never accepts client prices/totals (`createPendingOrder` recalculates everything in paise from DB).
   - `RAZORPAY_KEY_SECRET` and `RAZORPAY_WEBHOOK_SECRET` stay exclusively on the server.
   - `/api/payments/verify` and `/api/webhooks/razorpay` verify HMAC-SHA256 using `crypto.timingSafeEqual`.
   - Duplicate webhook deliveries are deduplicated via `WebhookEvent (gateway, eventId)` and locked `Payment` status checks.
   - `POST /api/payments/sandbox/complete` returns `403 SANDBOX_DISABLED` whenever `PAYMENT_MODE !== "sandbox"`.

---

## 3. Email & WhatsApp Integrations

- **Email (`src/lib/notifications/email.ts`):**
  - `resend`: Calls Resend REST API with `RESEND_API_KEY` and authenticated `EMAIL_FROM` domain.
  - `smtp`: Posts JSON dispatch payload to `SMTP_RELAY_URL` authenticated with `SMTP_RELAY_TOKEN`.
  - `sandbox`: Logs structured delivery reference for QA without sending live mail.
- **WhatsApp (`src/lib/notifications/whatsapp.ts`):**
  - `meta`: Calls Meta WhatsApp Cloud API (`graph.facebook.com/v21.0/{phoneNumberId}/messages`) with `WHATSAPP_ACCESS_TOKEN`.
  - `sandbox`: Records `MANUAL_FALLBACK` / `SENT` status and constructs safe `https://wa.me/...` links.
- All dispatch attempts are logged in `NotificationLog` and visible in `/admin/bookings` and `/booking-confirmation/[reference]`.

---

## 4. Database Backup, Restore & Rollback Drill

### Backup (Managed Postgres / Docker Postgres)
```bash
pg_dump "$DATABASE_URL" --format=custom --no-owner --file="funwindo_backup_$(date +%Y%m%d_%H%M).dump"
```

### Restore Verification (Staging)
```bash
pg_restore --clean --if-exists --no-owner --dbname="$STAGING_DATABASE_URL" funwindo_backup_YYYYMMDD_HHMM.dump
```

### Deployment Rollback
1. Keep previous Docker image tag / build artifact retained.
2. Avoid destructive schema column drops during live event nights; add columns nullable first.
3. Revert application container tag and verify `GET /api/health` returns `{ ok: true, database: "connected" }`.

---

## 5. Pre-Launch Organizer Onboarding & Compliance Checklist

Before publishing any live event (`Listing.status = PUBLISHED`):
1. Collect written authorization, legal/brand details, KYC documents, and venue/police/fire/sound/alcohol permissions in `/admin/organizers` (`authorizationStatus = AUTHORIZED`).
2. Note: Seeded sample events are flagged `isSample = true` and use illustrative prices. Unpublish or delete all sample listings before running paid ads.
3. Have legal/tax advisers review and update the configurable `TERMS`, `PRIVACY`, `REFUND`, `SUPPORT`, and `ABOUT` documents in `/admin/settings` (`/admin` -> `Policies & Settings`).
4. Execute the Page 14 Launch Gate checklist in staging with Razorpay Test Mode (`event setup -> ticket selection -> test payment -> verified webhook -> booking confirmation -> ticket PDF/QR -> gate check-in -> refund test -> commission report`).

---

## 6. Third-Party Services & Renewal Owners Template

| Service | Purpose | Renewal / Account Owner |
|---------|---------|-------------------------|
| Domain & DNS (`funwindo.com`) | Primary domain, TLS, email SPF/DKIM | FunWindo Ops / Management |
| Cloud Hosting & Managed PostgreSQL | App compute, backups, monitoring | DevOps / Engineering Lead |
| Razorpay | Payment checkout, refunds, webhooks | FunWindo Finance / Legal |
| Transactional Email (Resend / SMTP) | Ticket & receipt delivery | FunWindo Ops |
| WhatsApp Business Platform (Meta) | Transactional ticket links & support | FunWindo Ops / Marketing |
| Google Analytics 4 & Meta Pixel | Funnel & ad attribution (consent-gated) | FunWindo Marketing |

---

## 7. Appendix Phases 2–6: Expanding Beyond Pune NYE Without Code Changes

1. **Year-Round Events (Phase 2):** Add new subcategories (Concerts, Comedy, Festivals) under `events` in `/admin/categories`, and publish listings across cities (`/destinations/{city}`, `/events`).
2. **Stays / Adventure / Experiences (Phases 3–5):** Seeded inactive categories (`stays`, `adventure`, `experiences`) already contain starter `attributeSchema` fields (`checkInTime`, `roomType`, `difficulty`, `slotDuration`, `voucherValidity`). Toggle `isActive = true` in `/admin/categories`, customize attributes as needed, and publish listings — `/categories/{slug}` (and `/stays`, `/adventure`, `/experiences`) automatically activate once active and populated with published listings.
3. **Note on Future Booking Flows:** `Booking` already stores `bookingType`, `checkInDate`, `checkOutDate`, `slotTime`, and `guestCount` for future date-range stay and time-slot activity checkout extensions.
