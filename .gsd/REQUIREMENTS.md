# FunWindo.com — Traceable Requirements Matrix

## Customer Experience (Pages 1–5)
- **REQ-CUST-01**: Homepage (`/`) displays FunWindo logo, `"Luxury Is Finding You."`, hero copy (`"Celebrate New Year 2027 in Style!"`), primary/secondary CTAs, 4 data-driven categories, 6–10 featured events from DB, "Why book with FunWindo", trust/support FAQ, and full footer.
- **REQ-CUST-02**: Events listing (`/new-year-pune` and `/events`) supports filtering by locality (Pune, Hinjawadi, Wakad, Baner, Viman Nagar, Koregaon Park, etc.), event subcategory, ticket type, price range, date/time, and sorting (Recommended, price low-to-high, newest).
- **REQ-CUST-03**: Listing availability accurately distinguishes `Booking Open`, `Sold Out`, `Coming Soon`, and `Booking Closed` from live inventory and sale windows without fake urgency messaging.
- **REQ-CUST-04**: Event details page (`/events/[slug]`) displays approved poster, venue, locality, date/time, description, highlights/lineup, configurable ticket categories with inclusions & per-order limits, full address + map link, entry/safety rules, cancellation/refund policy, sticky mobile CTA, WhatsApp share button, click-to-WhatsApp support, and dynamic Open Graph/canonical SEO metadata.
- **REQ-CUST-05**: Checkout (`/checkout` and `/booking` alias) captures customer name, India 10-digit mobile (`[6-9]\d{9}`), valid email, and mandatory policy consent checkbox; displays read-only event/date, ticket selection summary, and transparent breakdown (subtotal, taxes/fees, discount, final payable).
- **REQ-CUST-06**: Confirmation page (`/booking-confirmation/[reference]`) enforces token/reference verification, shows `Booking Confirmed` strictly after verified payment, renders unique QR code per ticket, provides downloadable PDF ticket, shows email/WhatsApp delivery status + safe resend, and links refund policy & organizer support.

## Backend, Payments & Ticketing Integrity
- **REQ-PAY-01**: Server creates pending booking + `InventoryReservation` inside an atomic DB transaction locking `TicketType` rows so `soldCount + activeReserved + requested <= totalInventory`.
- **REQ-PAY-02**: Server recalculates subtotal, taxes, fees, and final payable amount from DB records; ignores client-submitted prices.
- **REQ-PAY-03**: Server creates gateway order using server-side secret credentials (`RazorpayPaymentAdapter` + `SandboxTestAdapter`), verifies payment HMAC-SHA256 signatures, and processes webhooks idempotently.
- **REQ-PAY-04**: Failed, cancelled, or timed-out checkouts release reserved inventory and allow clean retry without issuing tickets.
- **REQ-TKT-01**: Each confirmed ticket receives a unique code and cryptographically unpredictable HMAC-signed token (no PII in QR payload) with lifecycle status (`ISSUED`, `CHECKED_IN`, `CANCELLED`, `REFUNDED`, `VOID`).
- **REQ-TKT-02**: Downloadable PDF ticket generated server-side containing booking reference, event details, pass category, QR code, and entry instructions.
- **REQ-TKT-03**: Confirmation triggers Email & WhatsApp notification adapters and records `NotificationLog` status.

## Admin, Operations & Gate Validation
- **REQ-ADM-01**: RBAC authentication supporting `SUPER_ADMIN`, `EVENT_MANAGER`, `SUPPORT`, `FINANCE`, `GATE_STAFF` with least-privilege enforcement on UI and API routes.
- **REQ-ADM-02**: Dashboard showing total bookings, GMV, order counts by status, event-wise sales, and upcoming events.
- **REQ-ADM-03**: Category/subcategory CRUD + reorder + activate/deactivate + custom `attributeSchema` configuration without code deployment.
- **REQ-ADM-04**: Event/listing & ticket type CRUD (draft/publish/unpublish/close, poster upload/URL, venue/map, dynamic attributes, SEO/OG, ticket prices/inventory/sale window/min-max limits/inclusions).
- **REQ-ADM-05**: Organizer management with authorization status, KYC/safety permission status, commission rate settings, and role-restricted payout bank details.
- **REQ-ADM-06**: Booking search (by reference, mobile, email, event, payment ref), ticket resend, and audited ticket revoke/reissue.
- **REQ-ADM-07**: Payment & refund management (role-restricted refund recording/execution + status propagation to booking/tickets + inventory/reconciliation updates).
- **REQ-ADM-08**: Commission & reconciliation report per event & organizer (GMV, eligible bookings, commission, gateway charges, refunds, organizer payable) with CSV export.
- **REQ-ADM-09**: Authenticated QR gate check-in screen supporting camera scan, token entry, and manual booking reference lookup; enforces single-use check-in (first scan checks in; second scan rejects/flags with prior timestamp).
- **REQ-ADM-10**: Immutable `AuditLog` tracking price, inventory, refund, ticket revocation, and organizer/commission changes.

## Modular Appendix, Analytics & Quality
- **REQ-MOD-01**: Common `Listing` + `ListingOption` (`TicketType`) + `Booking` + `Payment` data model supporting `FIXED_TICKET`, `DATE_BASED_STAY`, `TIME_SLOT_ACTIVITY`, `PACKAGE_VOUCHER`, and `ENQUIRY_MANUAL` without schema redesign.
- **REQ-MOD-02**: Scalable routing supporting `/new-year-pune`, `/events/[slug]`, `/destinations/[city]`, and dynamic `/categories/[slug]` (hiding inactive/empty categories from public nav).
- **REQ-ANL-01**: Track all 13 funnel events (`page_view`, `event_list_view`, `event_view`, `ticket_select`, `checkout_start`, `customer_details_submit`, `payment_initiated`, `payment_success`, `payment_failed`, `booking_confirmed`, `ticket_download`, `whatsapp_click`, `share_click`) with UTM attribution and zero PII.
- **REQ-NFR-01**: Mobile responsiveness across 375px, 768px, and 1280px+ with zero horizontal overflow, accessible contrast, keyboard focus states, input validation, rate limiting, and full launch-gate E2E test suite passing.
