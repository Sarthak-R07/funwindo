# FunWindo.com — Architecture & Design System

## 1. Visual Design System (Brief + Studio Direction)

### Brand & Campaign Palette
Per Page 4 of the brief (*"Use the supplied FunWindo logo and established brand colours: blue, orange and white. The New Year campaign can use a festive dark navy/purple background with gold accents"*):
- `--fw-navy`: `#090F24` (Midnight Navy — primary campaign dark canvas & header backdrop)
- `--fw-plum`: `#1A1038` (Festive Twilight Indigo/Purple — hero & featured showcase depth)
- `--fw-blue`: `#1D4ED8` (FunWindo Royal Blue — trust, navigation & interactive structure)
- `--fw-orange`: `#F97316` (FunWindo Sunset Orange — primary "Book Passes" & conversion CTAs)
- `--fw-gold`: `#E2B74B` (Champagne Gold — luxury framing, NYE 2027 accents, verified badges)
- `--fw-surface`: `#FFFFFF` & `#F8FAFC` (Crisp Ivory/Slate — high-legibility checkout, policy, ticket pass & admin surfaces)
- `--fw-ink`: `#0F172A` (Primary dark ink on light surfaces) & `#F8FAFC` (Primary light ink on campaign dark surfaces)

### Typography
- **Display Serif**: `Fraunces` (via `next/font/google`) — warm, bespoke luxury editorial authority for `"Luxury Is Finding You."` and event titles.
- **UI & Body Sans**: `Plus Jakarta Sans` (via `next/font/google`) — crisp geometric legibility on mobile viewports, using `tabular-nums` for `₹` ticket pricing, countdowns, and financial reports.

### Layout & Restraint Principles
- **Mobile-first ergonomics**: Minimum 44px touch targets, sticky bottom booking CTA bar on `/events/[slug]` mobile viewports, zero horizontal overflow at 375px.
- **Contrast-separated zones**: Campaign discovery (`/` and `/new-year-pune`) embraces festive Midnight Navy/Plum with Champagne Gold hairlines and Sunset Orange CTAs; transaction & operational screens (`/checkout`, `/booking-confirmation`, `/admin`) pivot to crisp bright surfaces for effortless scanning in low-light venues and fast mobile checkout.
- **No generic AI chrome**: Avoid decorative numbered badges on non-sequential content, avoid all-caps tracked-out eyebrows above every heading, avoid gratuitous hover animations or fake urgency text.

---

## 2. Database Architecture (PostgreSQL / Prisma)

Designed to satisfy both Phase 1 Pune NYE ticketing and Appendix Phases 2–6 (`Stays`, `Adventure`, `Experiences`, `/destinations/{city}`):

```
Category (id, slug, name, description, icon, bannerUrl, defaultBookingType, attributeSchema JSONB, isActive, isFeatured, sortOrder, seoTitle, seoDescription)
  └── Subcategory (id, categoryId, slug, name, isActive, sortOrder)

Organizer (id, legalName, brandName, contactName, contactEmail, contactPhone, authorizationStatus, authorizationRef, agreementSignedAt, commissionType, commissionValue, kycStatus, permissionsChecklist JSONB, bankDetailsEncrypted JSONB, isActive)

Listing (id, slug, title, subtitle, description, categoryId, subcategoryId, organizerId, bookingType, status [DRAFT|PUBLISHED|UNLISTED|CLOSED], isFeatured, isSample, city, locality, venueName, fullAddress, mapUrl, latitude, longitude, posterUrl, galleryUrls JSONB, startAt, endAt, highlights JSONB, rules JSONB, policies JSONB, categoryAttributes JSONB, seoTitle, seoDescription, ogImageUrl)
  └── ListingOption / TicketType (id, listingId, sku, name, description, inclusions JSONB, pricePaise, taxRateBps, feePaise, totalInventory, soldCount, saleStartAt, saleEndAt, minPerOrder, maxPerOrder, validityNote, metadata JSONB, isActive, sortOrder)

Booking (id, bookingReference, accessTokenHash, bookingType, listingId, organizerId, customerName, customerEmail, customerPhone, customerOptInWhatsApp, checkInDate, checkOutDate, slotTime, guestCount, subtotalPaise, feePaise, taxPaise, discountPaise, totalPaise, commissionRateBps, commissionPaise, gatewayFeeEstPaise, organizerPayablePaise, status [PENDING_PAYMENT|CONFIRMED|FAILED|EXPIRED|CANCELLED|REFUNDED], sourceCampaign JSONB, termsAcceptedAt, expiresAt, confirmedAt)
  ├── BookingItem (id, bookingId, optionId, optionNameSnapshot, unitPricePaise, quantity, lineTotalPaise)
  ├── InventoryReservation (id, bookingId, optionId, quantity, expiresAt, status [ACTIVE|COMMITTED|RELEASED|EXPIRED])
  ├── Payment (id, bookingId, gateway [RAZORPAY|SANDBOX], gatewayOrderId, gatewayPaymentId, gatewaySignature, amountPaise, currency, status [CREATED|AUTHORIZED|CAPTURED|FAILED|REFUNDED], failureReason, verifiedAt, rawMeta JSONB)
  ├── Ticket (id, ticketCode, bookingId, bookingItemId, optionId, signedToken, tokenNonce, entitlementCount, status [ISSUED|CHECKED_IN|CANCELLED|REFUNDED|VOID], checkedInAt, revokedAt, revokeReason)
  │     └── CheckIn (id, ticketId, staffUserId, result [SUCCESS|DUPLICATE_REJECTED|INVALID_REJECTED|MANUAL_LOOKUP], deviceInfo, notes, createdAt)
  └── Refund (id, bookingId, paymentId, gatewayRefundId, amountPaise, reason, status [PENDING|PROCESSED|FAILED], initiatedByUserId, processedAt)

WebhookEvent (id, gateway, eventId, eventType, payloadHash, processedAt, status, resultNote)
NotificationLog (id, bookingId, channel [EMAIL|WHATSAPP|SMS], recipient, templateKey, status [PENDING|SENT|FAILED|MANUAL_FALLBACK], providerRef, errorMessage, createdAt)
AnalyticsEvent (id, eventName, sessionId, listingId, optionId, bookingReference, utmSource, utmMedium, utmCampaign, payload JSONB, createdAt)
SitePolicy (key [TERMS|PRIVACY|REFUND|SUPPORT|ABOUT], title, contentMarkdown, updatedByUserId, updatedAt)
AdminUser (id, email, name, passwordHash, role [SUPER_ADMIN|EVENT_MANAGER|SUPPORT|FINANCE|GATE_STAFF], isActive, lastLoginAt)
AuditLog (id, actorUserId, entityType, entityId, action, beforeJson JSONB, afterJson JSONB, ipAddress, createdAt)
```

Note on money precision: All monetary values are stored in **integer Paise** (`1 INR = 100 paise`) to prevent floating-point rounding drift across GST, convenience fees, commissions, and Razorpay orders (which also operate in paise).

---

## 3. Secure Payment & Inventory Reservation State Machine

1. **Checkout Request (`POST /api/checkout/orders`)**:
   - Validates Zod schema (name, Indian 10-digit mobile, email, `termsAccepted === true`, items array `[{ optionId, quantity }]`).
   - Inside `prisma.$transaction`:
     - Marks any expired `InventoryReservation` rows (`status = 'ACTIVE' AND expiresAt < NOW()`) as `EXPIRED` and marks their pending bookings `EXPIRED`.
     - Locks target `ListingOption` rows via `SELECT ... FOR UPDATE`.
     - Checks `Listing.status === 'PUBLISHED'`, option `isActive`, sale window (`saleStartAt <= now <= saleEndAt`), `minPerOrder <= qty <= maxPerOrder`.
     - Computes `available = totalInventory - soldCount - activeReservedSum`. Rejects `409 Conflict` if insufficient.
     - Computes exact `subtotalPaise`, `feePaise`, `taxPaise`, `totalPaise`, plus `commissionPaise` snapshot from `Organizer` / `Category` / `Listing` override.
     - Inserts `Booking (PENDING_PAYMENT)`, `BookingItem[]`, `InventoryReservation (ACTIVE, +15m)`, and `Payment (CREATED)`.
   - Outside lock (or compensating cleanup on failure): calls `PaymentProvider.createOrder({ amountPaise, receipt: bookingReference, notes })` to get `gatewayOrderId` and updates `Payment`.

2. **Verification (`POST /api/payments/verify`) & Idempotent Webhook (`POST /api/webhooks/razorpay`)**:
   - Verifies HMAC-SHA256 signature (`crypto.timingSafeEqual`).
   - Records `WebhookEvent` / acquires row lock on `Payment` & `Booking`.
   - If `Booking.status === 'CONFIRMED'` already, returns `{ ok: true, idempotent: true }` immediately without touching inventory or issuing duplicate tickets.
   - If `PENDING_PAYMENT` (or `EXPIRED` recovery if paid before release): marks `Payment.status = 'CAPTURED'`, increments `ListingOption.soldCount`, marks `InventoryReservation = 'COMMITTED'`, marks `Booking.status = 'CONFIRMED'`, generates `Ticket[]` with HMAC-SHA256 signed opaque tokens, and dispatches Email + WhatsApp confirmation.

3. **Failure / Cancellation / Expiry (`POST /api/payments/fail` + lazy/cron sweep)**:
   - Marks `Payment.status = 'FAILED'`, `Booking.status = 'FAILED'`, `InventoryReservation.status = 'RELEASED'` immediately freeing inventory for other buyers.

---

## 4. QR Token & Gate Validation Design

- **QR Payload**: Compact signed token `FW1.<ticketId>.<nonce>.<hmac16>` (or full verification link containing only the opaque signed token — zero customer name, phone, or email in QR!).
- **Verification**:
  - Gate staff logs into `/admin/checkin` (`GATE_STAFF` or higher).
  - Scanner submits `token` (or `ticketCode` or `bookingReference` lookup) to `POST /api/admin/checkin`.
  - Server verifies HMAC signature (if token format), loads `Ticket` inside a transaction (`SELECT ... FOR UPDATE`), checks `Booking.status === 'CONFIRMED'` and `Ticket.status`:
    - `ISSUED`: sets `Ticket.status = 'CHECKED_IN'`, `checkedInAt = NOW()`, inserts `CheckIn (SUCCESS)`, returns `200` green pass payload.
    - `CHECKED_IN`: inserts `CheckIn (DUPLICATE_REJECTED)`, returns `409` warning with original `checkedInAt` & staff name.
    - `CANCELLED` / `REFUNDED` / `VOID`: inserts `CheckIn (INVALID_REJECTED)`, returns `422` rejected alert.
