---
phase: 4
verified: 2026-12-01T22:07:30+05:30
status: passed
score: 14/14 checklist items verified
---

# FunWindo.com — Empirical Verification Report

## Automated Checks Summary

| Check | Command | Result | Scope |
|-------|---------|--------|-------|
| TypeScript Typecheck | `npx tsc --noEmit` | ✅ Passed (0 errors) | Full `src/` and `tests/` |
| Production Build | `npm run build` | ✅ Passed (0 errors, 0 warnings) | All Next.js App Router pages & 33 API routes |
| Unit, Integration & Launch Gate Suite | `npx vitest run` | ✅ 4 files, 24/24 tests passed | `domain.test.ts` (12), `booking-payment.test.ts` (7), `admin-checkin.test.ts` (4), `launch-gate-e2e.test.ts` (1 full lifecycle) |
| Headless Edge Browser QA | `node scripts/verify-browser-ui.mjs` | ✅ Passed (0 console/page/5xx errors, 0 horizontal overflow) | Desktop `1280x800` & Mobile `375x812` across storefront, interactive checkout -> QR -> PDF, admin login, dashboard, and gate check-in |

## Developer Acceptance Checklist (Page 14) Verification

| Test | Status | Empirical Evidence |
|------|--------|--------------------|
| Mobile responsiveness | ✓ VERIFIED | `scripts/verify-browser-ui.mjs` verified `scrollWidth <= innerWidth` at `375x812` across `/`, `/new-year-pune`, `/events/[slug]`, `/checkout`, `/booking-confirmation/[ref]` + visually inspected `home-mobile.png`. |
| Event management | ✓ VERIFIED | `launch-gate-e2e.test.ts` + `/admin/listings` UI create/publish/edit flows verified. |
| Inventory | ✓ VERIFIED | `booking-payment.test.ts` & `launch-gate-e2e.test.ts` verified atomic row-level lock (`FOR UPDATE`), `409 Conflict` on oversell, and reservation release. |
| Pricing | ✓ VERIFIED | `domain.test.ts` & `booking-payment.test.ts` verified server-side paise recalculation ignoring manipulated client prices. |
| Checkout validation | ✓ VERIFIED | `launch-gate-e2e.test.ts` verified invalid Indian mobile and unchecked terms rejected with `400`. |
| Payment success | ✓ VERIFIED | `booking-payment.test.ts` & `launch-gate-e2e.test.ts` verified tampered HMAC signature rejected (`401`) and valid HMAC confirms booking. |
| Payment failure | ✓ VERIFIED | `launch-gate-e2e.test.ts` verified `POST /api/payments/fail` releases reserved inventory and issues zero tickets. |
| Duplicate webhook | ✓ VERIFIED | `booking-payment.test.ts` & `launch-gate-e2e.test.ts` verified repeated webhook delivery returns `200` (`idempotent: true`) with zero duplicate tickets. |
| Ticket generation | ✓ VERIFIED | `admin-checkin.test.ts` & `verify-browser-ui.mjs` verified zero-PII signed QR codes and valid `%PDF-` ticket download (`200 application/pdf`). |
| QR check-in | ✓ VERIFIED | `admin-checkin.test.ts`, `launch-gate-e2e.test.ts` & `verify-browser-ui.mjs` verified first scan admits (`200`), second scan rejects (`409 ALREADY_CHECKED_IN`), and manual lookup fallback works. |
| Notifications | ✓ VERIFIED | `booking-payment.test.ts` & `admin-checkin.test.ts` verified Email/WhatsApp dispatch records in `NotificationLog` and rate-limited resend. |
| Refund | ✓ VERIFIED | `admin-checkin.test.ts` & `launch-gate-e2e.test.ts` verified `FINANCE` refund marks booking & tickets `REFUNDED`, blocks refunded gate scan (`422`), and rejects `GATE_STAFF` (`403`). |
| Reports | ✓ VERIFIED | `admin-checkin.test.ts` & `launch-gate-e2e.test.ts` verified commission reconciliation API & CSV download (`text/csv`). |
| Analytics | ✓ VERIFIED | `admin-checkin.test.ts` verified `POST /api/analytics` ingests funnel events and strips accidental PII. |

## Appendix Modular Architecture Verification (Page 19)

- **No-code category & attribute creation:** Verified in `launch-gate-e2e.test.ts` (`Stays` category with `DATE_RANGE_STAY` and dynamic `attributeSchema` created via Admin API) and `/admin/categories` UI.
- **Empty future category protection:** `/stays`, `/adventure`, `/experiences` return `404` while inactive/unpopulated and activate automatically from DB once enabled and populated with published listings.

## Visual Defects Caught & Fixed During Browser QA

1. Elevated `TrackingConsentBanner` above the sticky mobile `Book Now` bar (`bottom-24 lg:bottom-5`) on `/events/*` routes after Playwright detected pointer interception at `375x812`.
2. Fixed duplicate logo rendering on mobile in `SiteHeader.tsx` and non-wrapping `Book Passes` CTA button after inspecting `home-mobile.png`.
3. Removed duplicate heading and literal backticks in `/admin/checkin` after inspecting `admin-checkin.png`.
