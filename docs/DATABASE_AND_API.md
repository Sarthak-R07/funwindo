# FunWindo.com — Database Schema & API Reference

## 1. PostgreSQL Data Model (`prisma/schema.prisma`)

All monetary amounts are stored as **integer Paise** (`100 paise = ₹1`) to prevent floating-point rounding drift.

| Entity | Purpose | Key Fields |
|--------|---------|------------|
| `Category` | Configurable top-level verticals | `slug`, `name`, `defaultBookingType`, `attributeSchema` (JSONB), `isActive`, `isFeatured`, `sortOrder`, `seoTitle`, `seoDescription` |
| `Subcategory` | Category sub-types (e.g. DJ/Nightclub, Rooftop) | `categoryId`, `slug`, `name`, `isActive`, `sortOrder` |
| `Organizer` | Event/property/activity partners | `legalName`, `brandName`, `authorizationStatus`, `commissionType`, `commissionValue`, `kycStatus`, `permissionsChecklist`, `bankDetailsEncrypted` |
| `Listing` | Reusable product/event entity | `slug`, `title`, `categoryId`, `subcategoryId`, `organizerId`, `bookingType`, `status`, `isFeatured`, `isSample`, `city`, `locality`, `venueName`, `fullAddress`, `mapUrl`, `startAt`, `endAt`, `highlights`, `rules`, `policies`, `categoryAttributes`, `commissionOverrideBps`, `seoTitle`, `seoDescription`, `ogImageUrl` |
| `ListingOption` | Configurable ticket tiers / room / slot units | `listingId`, `sku`, `name`, `pricePaise`, `taxRateBps`, `feePaise`, `totalInventory`, `soldCount`, `saleStartAt`, `saleEndAt`, `minPerOrder`, `maxPerOrder`, `inclusions`, `metadata` (`entitlementCount`) |
| `Booking` | Customer order & commission snapshot | `bookingReference`, `accessTokenHash`, `bookingType`, `listingId`, `organizerId`, `customerName`, `customerEmail`, `customerPhone`, `subtotalPaise`, `feePaise`, `taxPaise`, `discountPaise`, `totalPaise`, `commissionRateBps`, `commissionPaise`, `gatewayFeeEstPaise`, `organizerPayablePaise`, `status`, `sourceCampaign`, `expiresAt`, `confirmedAt` |
| `BookingItem` | Line items per booking | `bookingId`, `optionId`, `optionNameSnapshot`, `unitPricePaise`, `unitFeePaise`, `unitTaxPaise`, `quantity`, `lineTotalPaise` |
| `InventoryReservation` | Atomic checkout hold locking | `bookingId`, `optionId`, `quantity`, `expiresAt`, `status` (`ACTIVE`, `COMMITTED`, `RELEASED`, `EXPIRED`) |
| `Payment` | Gateway transaction records (separate from Booking) | `bookingId`, `gateway`, `gatewayOrderId`, `gatewayPaymentId`, `gatewaySignature`, `amountPaise`, `status` (`CREATED`, `AUTHORIZED`, `CAPTURED`, `FAILED`, `REFUNDED`), `verifiedAt` |
| `Ticket` | Individual admission passes / entitlements | `ticketCode`, `bookingId`, `bookingItemId`, `optionId`, `signedToken`, `tokenNonce`, `entitlementCount`, `status` (`ISSUED`, `CHECKED_IN`, `CANCELLED`, `REFUNDED`, `VOID`), `checkedInAt`, `revokedAt`, `revokeReason` |
| `CheckIn` | Gate scan & manual lookup history | `ticketId`, `scannedTokenOrRef`, `staffUserId`, `result` (`SUCCESS`, `DUPLICATE_REJECTED`, `INVALID_REJECTED`, `MANUAL_LOOKUP`), `deviceInfo`, `notes` |
| `Refund` | Refund ledger linked to booking & payment | `bookingId`, `paymentId`, `gatewayRefundId`, `amountPaise`, `reason`, `status`, `initiatedByUserId`, `processedAt` |
| `WebhookEvent` | Idempotent webhook deduplication | `gateway`, `eventId`, `eventType`, `payloadHash`, `status`, `resultNote` |
| `NotificationLog` | Email/WhatsApp delivery audit | `bookingId`, `channel`, `recipient`, `templateKey`, `status`, `providerRef`, `errorMessage` |
| `AnalyticsEvent` | Non-PII funnel & UTM telemetry | `eventName`, `sessionId`, `listingId`, `optionId`, `bookingReference`, `utmSource`, `utmMedium`, `utmCampaign`, `payload` |
| `SitePolicy` | Admin-editable legal & support markdown | `key` (`TERMS`, `PRIVACY`, `REFUND`, `SUPPORT`, `ABOUT`), `title`, `contentMarkdown`, `updatedByUserId` |
| `AdminUser` | RBAC staff accounts | `email`, `name`, `passwordHash`, `role` (`SUPER_ADMIN`, `EVENT_MANAGER`, `SUPPORT`, `FINANCE`, `GATE_STAFF`), `isActive` |
| `AuditLog` | Immutable admin mutation log | `actorUserId`, `entityType`, `entityId`, `action`, `beforeJson`, `afterJson`, `ipAddress` |

---

## 2. Public & Checkout API Endpoints

| Method & Path | Purpose | Auth / Protection |
|---------------|---------|-------------------|
| `GET /api/health` | DB connectivity & safe runtime mode status | Public |
| `GET /api/listings` | Filterable/sortable published listings & active categories | Public |
| `GET /api/listings/[slug]` | Event detail with real-time option availability | Public |
| `GET /api/policies` | Public policy markdown documents | Public |
| `POST /api/analytics` | Ingests 13 funnel events (strips PII automatically) | Rate-limited |
| `POST /api/checkout/orders` | Locks `ListingOption` rows (`FOR UPDATE`), reserves inventory, creates gateway order | Rate-limited, Zod, Server totals |
| `POST /api/payments/verify` | Verifies Razorpay/Sandbox HMAC signature & confirms booking | Rate-limited, HMAC `timingSafeEqual` |
| `POST /api/payments/sandbox/complete` | Simulates capture/failure (strictly disabled when `PAYMENT_MODE !== "sandbox"`) | `accessToken` + Sandbox mode guard |
| `POST /api/payments/fail` | Releases reserved inventory on modal dismiss/failure | Public by `gatewayOrderId` |
| `POST /api/webhooks/razorpay` | Idempotent gateway webhook handler (`payment.captured`, `order.paid`, `payment.failed`) | Webhook HMAC + `WebhookEvent` unique key |
| `GET /api/bookings/[reference]` | Confirmed booking details + QR data URLs | Requires valid `?token=` (`accessTokenHash`) |
| `GET /api/bookings/[reference]/pdf` | Streams multi-pass `application/pdf` E-Ticket | Requires valid `?token=` + `CONFIRMED` |
| `POST /api/bookings/[reference]/resend` | Resends Email/WhatsApp ticket confirmation | Rate-limited + valid `?token=` |

---

## 3. Admin RBAC API Endpoints

All routes under `/api/admin/*` (except `/login` and `/logout`) require a valid signed `httpOnly` `fw_admin_session` cookie and enforce permissions from `ROLE_PERMISSIONS` in `src/lib/auth.ts`:

| Endpoint | Methods | Required Permission |
|----------|---------|---------------------|
| `/api/admin/auth/login` | `POST` | Public (rate-limited, `scrypt` password check) |
| `/api/admin/auth/logout` | `POST` | Public |
| `/api/admin/auth/me` | `GET` | Authenticated Admin session |
| `/api/admin/dashboard` | `GET` | `dashboard:view` |
| `/api/admin/categories` & `[id]` | `GET`, `POST`, `PATCH`, `DELETE` | `categories:manage` |
| `/api/admin/listings` & `[id]` | `GET`, `POST`, `PATCH`, `DELETE` | `listings:manage` (`GET` also allows `dashboard:view`) |
| `/api/admin/options` & `[id]` | `GET`, `POST`, `PATCH`, `DELETE` | `tickets:manage` |
| `/api/admin/organizers` & `[id]` | `GET`, `POST`, `PATCH` | `organizers:view` / `organizers:manage` (`bankDetailsEncrypted` requires `organizers:bank_view`) |
| `/api/admin/bookings` | `GET`, `POST` (resend) | `bookings:view` / `bookings:resend` |
| `/api/admin/tickets/[id]` | `PATCH` (revoke/reissue) | `tickets:revoke_reissue` |
| `/api/admin/refunds` | `GET`, `POST` | `payments:view` / `refunds:execute` |
| `/api/admin/reports/commission` | `GET` (`?format=csv` supported) | `reports:commission` |
| `/api/admin/checkin` | `GET` (`?ref=`), `POST` (scan) | `checkin:scan` |
| `/api/admin/policies` | `GET`, `PATCH` | `policies:manage` |
| `/api/admin/users` | `GET`, `POST`, `PATCH` | `users:manage` (`SUPER_ADMIN`) |
| `/api/admin/audit-logs` | `GET` | `audit:view` |
