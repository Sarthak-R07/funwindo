# FunWindo.com — Event Discovery, Ticketing & Modular Marketplace Platform

**Tagline:** *Luxury Is Finding You.*  
**Phase 1 Launch Focus:** Pune New Year 2027 Celebrations (31 December 2026)  
**Architecture:** Modular multi-category marketplace foundation (Events active in Phase 1; Stays, Adventure & Experiences configurable from Admin without code deployment).

---

## Key Capabilities

- **5 Customer-Facing Page Types** (plus legal/support & scalable category/city routes):
  - `/` — Homepage (Hero, 4 dynamic categories, featured events, trust/FAQ, footer)
  - `/new-year-pune` (plus `/events`, `/destinations/[city]`, `/categories/[slug]`) — Filterable & sortable listing catalog with accurate `Booking Open` / `Sold Out` / `Coming Soon` / `Booking Closed` status and SEO/Open Graph metadata
  - `/events/[slug]` — Campaign landing page for Instagram & WhatsApp traffic (dynamic Open Graph poster/title/date, UTM capture, configurable ticket tiers, venue/map, rules, policies, WhatsApp share/support, sticky mobile CTA)
  - `/checkout` (and `/booking` alias) — 1–2 minute mobile-first checkout with server-side price recalculation, atomic `SELECT ... FOR UPDATE` inventory reservation locks, Razorpay checkout + Sandbox test adapter, HMAC verification, and idempotent webhooks
  - `/booking-confirmation/[reference]?token=...` — Access-token-protected confirmation & digital pass wallet with zero-PII signed QR codes, downloadable PDF passes, delivery logs, resend, and organizer support
- **RBAC Admin & Gate Operations Console (`/admin`)**:
  - 5 least-privilege roles (`SUPER_ADMIN`, `EVENT_MANAGER`, `SUPPORT`, `FINANCE`, `GATE_STAFF`)
  - Dashboard KPIs & funnel telemetry, No-Code Category & Attribute Schema builder, Event/Listing & Ticket Tier editor, Organizer compliance/commission manager, Booking search + resend + ticket revoke/reissue, Refunds, Commission & Reconciliation CSV export, Mobile QR Gate Check-In Scanner + manual booking reference fallback, Policy editor, Users & Audit Logs.

---

## Quick Start (Local Development)

### 1. Install Dependencies
```powershell
Set-Location D:\Agency\funwindo
npm install
```

### 2. Environment Setup
Copy `.env.example` to `.env` if needed. For zero-daemon local PostgreSQL via embedded `@electric-sql/pglite`, use:
```env
DATABASE_URL="pglite://./prisma/pglite-data"
PAYMENT_MODE="sandbox"
EMAIL_MODE="sandbox"
WHATSAPP_MODE="sandbox"
```
To run against Docker PostgreSQL 16 instead:
```powershell
docker compose up -d
```
Then set `POSTGRES_PASSWORD` and `DATABASE_URL="postgresql://funwindo:<your-postgres-password>@localhost:5432/funwindo"` in `.env`.

### 3. Generate Prisma Client, Sync Schema & Seed
Set `SEED_ADMIN_PASSWORD` in `.env` (minimum 8 characters), then run:
```powershell
npm run db:generate
npm run db:sync
npm run db:seed
```
*(For standard TCP PostgreSQL, run `npx prisma db push` instead of `npm run db:sync`.)*

### 4. Run Development or Production Server
```powershell
npm run dev
# or production build:
npm run build
npm run start
```

---

## Seeded Staff Accounts

Seeded by `prisma/seed.ts` using `SEED_ADMIN_PASSWORD` from your `.env` (**never commit `.env` or demo passwords; rotate/disable unused accounts before production**):

| Role | Email | Default Route |
|------|-------|---------------|
| `SUPER_ADMIN` | `superadmin@funwindo.com` | `/admin` |
| `EVENT_MANAGER` | `events@funwindo.com` | `/admin` |
| `SUPPORT` | `support@funwindo.com` | `/admin` |
| `FINANCE` | `finance@funwindo.com` | `/admin` |
| `GATE_STAFF` | `gate@funwindo.com` | `/admin/checkin` |

---

## Verification Scripts

- `npm run typecheck` — `tsc --noEmit`
- `npm test` — Runs all 4 Vitest suites (`domain`, `booking-payment`, `admin-checkin`, `launch-gate-e2e`)
- `npm run build` — Production Next.js build
- `node scripts/verify-browser-ui.mjs` — Headless Microsoft Edge E2E check across desktop (`1280x800`) and mobile (`375x812`) viewports against a temporary seeded production server

---

## Documentation Index

- [Deployment, Integrations & Handover Guide](docs/DEPLOYMENT_AND_HANDOVER.md)
- [Database Schema & API Reference](docs/DATABASE_AND_API.md)
- [Specification](.gsd/SPEC.md) · [Architecture](.gsd/ARCHITECTURE.md) · [Verification Report](.gsd/VERIFICATION.md)
