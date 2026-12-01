import crypto from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  AdminRole,
  AuthorizationStatus,
  BookingType,
  CommissionType,
  ListingStatus,
} from "@/generated/prisma/enums";
import { POST as adminLoginPost } from "@/app/api/admin/auth/login/route";
import { POST as adminCategoriesPost } from "@/app/api/admin/categories/route";
import {
  GET as adminCheckInGet,
  POST as adminCheckInPost,
} from "@/app/api/admin/checkin/route";
import { POST as adminListingsPost } from "@/app/api/admin/listings/route";
import { POST as adminOptionsPost } from "@/app/api/admin/options/route";
import { POST as adminOrganizersPost } from "@/app/api/admin/organizers/route";
import { POST as adminRefundsPost } from "@/app/api/admin/refunds/route";
import { GET as adminCommissionReportGet } from "@/app/api/admin/reports/commission/route";
import { GET as bookingPdfGet } from "@/app/api/bookings/[reference]/pdf/route";
import { GET as bookingConfirmGet } from "@/app/api/bookings/[reference]/route";
import { POST as checkoutOrdersPost } from "@/app/api/checkout/orders/route";
import { GET as publicListingDetailGet } from "@/app/api/listings/[slug]/route";
import { GET as publicListingsGet } from "@/app/api/listings/route";
import { POST as paymentsFailPost } from "@/app/api/payments/fail/route";
import { POST as paymentsSandboxCompletePost } from "@/app/api/payments/sandbox/complete/route";
import { POST as paymentsVerifyPost } from "@/app/api/payments/verify/route";
import { POST as razorpayWebhookPost } from "@/app/api/webhooks/razorpay/route";
import { ADMIN_SESSION_COOKIE, hashPassword } from "@/lib/auth";
import { SandboxTestAdapter } from "@/lib/payments";
import {
  disconnectPrisma,
  getPgliteInstance,
  getPrismaClient,
} from "@/lib/prisma";
import { resetRateLimiter } from "@/lib/rate-limit";
import {
  generatePrismaSchemaSql,
  syncPgliteDatabase,
} from "../scripts/db-sync-pglite.mjs";

let prisma: ReturnType<typeof getPrismaClient>;
let sandbox: SandboxTestAdapter;

function extractCookieValue(setCookieHeader: string | null, name: string): string {
  if (!setCookieHeader) {
    throw new Error(`Missing Set-Cookie header for ${name}`);
  }
  const match = setCookieHeader.match(new RegExp(`${name}=([^;]+)`));
  if (!match?.[1]) {
    throw new Error(`Cookie ${name} not found in Set-Cookie header`);
  }
  return `${name}=${match[1]}`;
}

async function loginRole(email: string, password: string): Promise<string> {
  const res = await adminLoginPost(
    new Request("http://localhost:3000/api/admin/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password }),
    }),
  );
  expect(res.status).toBe(200);
  return extractCookieValue(res.headers.get("set-cookie"), ADMIN_SESSION_COOKIE);
}

describe("Page 14 Launch Gate & Appendix End-to-End Lifecycle", () => {
  const adminPassword = "LaunchGate@2027";

  beforeAll(async () => {
    process.env.DATABASE_URL = "pglite://memory://";
    process.env.PAYMENT_MODE = "sandbox";
    process.env.AUTH_SECRET = "launch-gate-test-auth-secret-32-chars";
    process.env.QR_SIGNING_SECRET = "launch-gate-test-qr-secret-32-chars";
    process.env.RESERVATION_TTL_MINUTES = "15";

    await disconnectPrisma();
    prisma = getPrismaClient();
    const pglite = getPgliteInstance();
    if (!pglite) {
      throw new Error("Expected isolated memory PGlite instance");
    }

    const schemaSql = generatePrismaSchemaSql("prisma/schema.prisma");
    await syncPgliteDatabase(pglite, schemaSql);
    sandbox = new SandboxTestAdapter();

    // Seed RBAC staff accounts for launch gate roles
    const roles: Array<[AdminRole, string, string]> = [
      [AdminRole.SUPER_ADMIN, "super@funwindo.test", "Super Admin"],
      [AdminRole.EVENT_MANAGER, "events@funwindo.test", "Event Manager"],
      [AdminRole.FINANCE, "finance@funwindo.test", "Finance Lead"],
      [AdminRole.GATE_STAFF, "gate@funwindo.test", "Gate Staff"],
    ];

    for (const [role, email, name] of roles) {
      await prisma.adminUser.create({
        data: {
          email,
          name,
          role,
          passwordHash: hashPassword(adminPassword),
          isActive: true,
        },
      });
    }
  });

  afterAll(async () => {
    resetRateLimiter();
    await disconnectPrisma();
  });

  it("executes full launch gate: category/event setup -> checkout -> fail release -> sandbox payment -> idempotent webhook -> QR/PDF -> gate check-in -> duplicate rejection -> refund -> commission CSV", async () => {
    resetRateLimiter();

    // 1. Admin & Staff Login
    const superCookie = await loginRole("super@funwindo.test", adminPassword);
    const managerCookie = await loginRole("events@funwindo.test", adminPassword);
    const financeCookie = await loginRole("finance@funwindo.test", adminPassword);
    const gateCookie = await loginRole("gate@funwindo.test", adminPassword);

    // 2. Appendix Check: Create Events + Future Stays Category via Admin API (no code deploy)
    const staysCatRes = await adminCategoriesPost(
      new Request("http://localhost:3000/api/admin/categories", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          cookie: superCookie,
        },
        body: JSON.stringify({
          slug: "stays-launch-test",
          name: "Luxury Stays",
          defaultBookingType: BookingType.DATE_RANGE_STAY,
          isActive: true,
          attributeSchema: [
            { key: "checkInTime", label: "Check-in Time", type: "text" },
            { key: "roomType", label: "Room Category", type: "text" },
          ],
        }),
      }),
    );
    expect(staysCatRes.status).toBe(201);

    const eventsCatRes = await adminCategoriesPost(
      new Request("http://localhost:3000/api/admin/categories", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          cookie: superCookie,
        },
        body: JSON.stringify({
          slug: "events",
          name: "Events",
          defaultBookingType: BookingType.EVENT_TICKET,
          isActive: true,
          isFeatured: true,
          subcategories: [
            { slug: "rooftop", name: "Rooftop Celebrations", isActive: true },
          ],
        }),
      }),
    );
    expect(eventsCatRes.status).toBe(201);
    const eventsCatJson = await eventsCatRes.json();
    const eventsCategoryId = eventsCatJson.category.id as string;
    const rooftopSubId = eventsCatJson.category.subcategories[0].id as string;

    // 3. Create Authorized Organizer, Published Event, and Configurable Ticket Tiers
    const orgRes = await adminOrganizersPost(
      new Request("http://localhost:3000/api/admin/organizers", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          cookie: managerCookie,
        },
        body: JSON.stringify({
          legalName: "Skyline Hospitality Pune LLP",
          brandName: "Skyline Rooftop Collective",
          contactName: "Vikram Deshmukh",
          contactEmail: "vikram@skyline.example.com",
          contactPhone: "9822098220",
          authorizationStatus: AuthorizationStatus.AUTHORIZED,
          authorizationRef: "AUTH-NYE-2027-01",
          commissionType: CommissionType.PERCENTAGE,
          commissionValue: 1500, // 15%
          kycStatus: "VERIFIED",
        }),
      }),
    );
    expect(orgRes.status).toBe(201);
    const organizerId = (await orgRes.json()).organizer.id as string;

    const listingRes = await adminListingsPost(
      new Request("http://localhost:3000/api/admin/listings", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          cookie: managerCookie,
        },
        body: JSON.stringify({
          slug: "baner-skydeck-nye-2027",
          title: "Baner SkyDeck NYE 2027",
          subtitle: "Open-air rooftop countdown above Baner Hills",
          description: "Celebrate New Year 2027 with curated DJ sets and gourmet dining.",
          categoryId: eventsCategoryId,
          subcategoryId: rooftopSubId,
          organizerId,
          bookingType: BookingType.EVENT_TICKET,
          status: ListingStatus.PUBLISHED,
          isFeatured: true,
          city: "Pune",
          locality: "Baner",
          venueName: "SkyDeck Terrace",
          fullAddress: "Rooftop Level 14, High Street, Baner, Pune 411045",
          startAt: "2026-12-31T14:30:00.000Z",
          endAt: "2026-12-31T20:00:00.000Z",
          highlights: ["Rooftop infinity deck", "Live percussion + house DJ"],
          rules: ["21+ valid government ID required"],
        }),
      }),
    );
    expect(listingRes.status).toBe(201);
    const listingId = (await listingRes.json()).listing.id as string;

    const opt1Res = await adminOptionsPost(
      new Request("http://localhost:3000/api/admin/options", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          cookie: managerCookie,
        },
        body: JSON.stringify({
          listingId,
          sku: "SKY-SINGLE-01",
          name: "Single Pass",
          pricePaise: 99900,
          taxRateBps: 1800,
          feePaise: 5000,
          totalInventory: 4,
          minPerOrder: 1,
          maxPerOrder: 10,
          metadata: { entitlementCount: 1 },
        }),
      }),
    );
    expect(opt1Res.status).toBe(201);
    const singleOptionId = (await opt1Res.json()).option.id as string;

    const opt2Res = await adminOptionsPost(
      new Request("http://localhost:3000/api/admin/options", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          cookie: managerCookie,
        },
        body: JSON.stringify({
          listingId,
          sku: "SKY-COUPLE-01",
          name: "VIP Couple Pass",
          pricePaise: 299900,
          taxRateBps: 1800,
          feePaise: 10000,
          totalInventory: 2,
          minPerOrder: 1,
          maxPerOrder: 4,
          metadata: { entitlementCount: 2 },
        }),
      }),
    );
    expect(opt2Res.status).toBe(201);
    const coupleOptionId = (await opt2Res.json()).option.id as string;

    // 4. Public Discovery Verification
    const listRes = await publicListingsGet(
      new Request("http://localhost:3000/api/listings?city=Pune&locality=Baner"),
    );
    expect(listRes.status).toBe(200);
    const listJson = await listRes.json();
    expect(listJson.listings).toHaveLength(1);
    expect(listJson.listings[0].startingPricePaise).toBe(99900);
    expect(listJson.listings[0].availabilityLabel).toBe("Booking Open");

    // 5. Checkout Validation + Anti-Oversell
    const invalidRes = await checkoutOrdersPost(
      new Request("http://localhost:3000/api/checkout/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          listingId,
          items: [{ optionId: singleOptionId, quantity: 1 }],
          customerName: "Aarav Patil",
          customerPhone: "12345", // invalid India mobile
          customerEmail: "aarav@example.com",
          termsAccepted: false,
        }),
      }),
    );
    expect(invalidRes.status).toBe(400);

    const oversellRes = await checkoutOrdersPost(
      new Request("http://localhost:3000/api/checkout/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          listingId,
          items: [{ optionId: singleOptionId, quantity: 5 }],
          customerName: "Aarav Patil",
          customerPhone: "9822012345",
          customerEmail: "aarav@example.com",
          termsAccepted: true,
        }),
      }),
    );
    expect(oversellRes.status).toBe(409);

    // 6. Pending order -> Failure releases reserved inventory
    const orderFailTargetRes = await checkoutOrdersPost(
      new Request("http://localhost:3000/api/checkout/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          listingId,
          items: [{ optionId: singleOptionId, quantity: 2 }],
          customerName: "Aarav Patil",
          customerPhone: "9822012345",
          customerEmail: "aarav@example.com",
          termsAccepted: true,
        }),
      }),
    );
    expect(orderFailTargetRes.status).toBe(201);
    const failedOrder = await orderFailTargetRes.json();

    const failRes = await paymentsFailPost(
      new Request("http://localhost:3000/api/payments/fail", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          gatewayOrderId: failedOrder.gatewayOrderId,
          reason: "Customer dismissed checkout modal",
        }),
      }),
    );
    expect(failRes.status).toBe(200);

    const afterFailDetail = await (
      await publicListingDetailGet(
        new Request("http://localhost:3000/api/listings/baner-skydeck-nye-2027"),
        { params: Promise.resolve({ slug: "baner-skydeck-nye-2027" }) },
      )
    ).json();
    expect(afterFailDetail.listing.options[0].availability.remainingInventory).toBe(4);

    // 7. Create Checkout Order #2 (1 Single + 1 Couple) & Verify Tampered Signature Rejected
    const order2Res = await checkoutOrdersPost(
      new Request("http://localhost:3000/api/checkout/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          listingId,
          items: [
            { optionId: singleOptionId, quantity: 1 },
            { optionId: coupleOptionId, quantity: 1 },
          ],
          customerName: "Meera Kulkarni",
          customerPhone: "9822099887",
          customerEmail: "meera@example.com",
          customerOptInWhatsApp: true,
          termsAccepted: true,
          sourceCampaign: {
            utmSource: "instagram",
            utmMedium: "paid_social",
            utmCampaign: "nye_pune_2027",
          },
        }),
      }),
    );
    expect(order2Res.status).toBe(201);
    const order2 = await order2Res.json();

    const tamperedVerifyRes = await paymentsVerifyPost(
      new Request("http://localhost:3000/api/payments/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          gatewayOrderId: order2.gatewayOrderId,
          gatewayPaymentId: "pay_sbx_fake1234",
          gatewaySignature: "0".repeat(64),
        }),
      }),
    );
    expect(tamperedVerifyRes.status).toBe(401);

    // Complete payment cleanly via Sandbox completion route
    const sandboxCompleteRes = await paymentsSandboxCompletePost(
      new Request("http://localhost:3000/api/payments/sandbox/complete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          gatewayOrderId: order2.gatewayOrderId,
          accessToken: order2.accessToken,
          simulateAction: "CAPTURE",
        }),
      }),
    );
    expect(sandboxCompleteRes.status).toBe(200);
    const completed = await sandboxCompleteRes.json();
    expect(completed.ok).toBe(true);
    expect(completed.ticketsCount).toBe(2);

    // 8. Idempotent Webhook Replay
    const webhookBody = JSON.stringify({
      id: `evt_${crypto.randomBytes(6).toString("hex")}`,
      event: "payment.captured",
      payload: {
        payment: {
          entity: {
            id: `pay_wh_${crypto.randomBytes(4).toString("hex")}`,
            order_id: order2.gatewayOrderId,
            amount: order2.amountPaise,
          },
        },
      },
    });
    const webhookSig = sandbox.signSimulatedWebhook(webhookBody);

    const whRes1 = await razorpayWebhookPost(
      new Request("http://localhost:3000/api/webhooks/razorpay", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-razorpay-signature": webhookSig,
          "x-razorpay-event-id": "evt_launch_gate_idempotent_1",
        },
        body: webhookBody,
      }),
    );
    expect(whRes1.status).toBe(200);
    const whJson1 = await whRes1.json();
    expect(whJson1.resultNote).toContain("Idempotent capture");

    const whRes2 = await razorpayWebhookPost(
      new Request("http://localhost:3000/api/webhooks/razorpay", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-razorpay-signature": webhookSig,
          "x-razorpay-event-id": "evt_launch_gate_idempotent_1",
        },
        body: webhookBody,
      }),
    );
    expect(whRes2.status).toBe(200);
    const whJson2 = await whRes2.json();
    expect(whJson2.idempotent).toBe(true);

    // 9. Confirmation Privacy, QR Codes & PDF Download
    const forbiddenConfirm = await bookingConfirmGet(
      new Request(
        `http://localhost:3000/api/bookings/${order2.bookingReference}`,
      ),
      { params: Promise.resolve({ reference: order2.bookingReference }) },
    );
    expect(forbiddenConfirm.status).toBe(403);

    const confirmRes = await bookingConfirmGet(
      new Request(
        `http://localhost:3000/api/bookings/${order2.bookingReference}?token=${order2.accessToken}`,
      ),
      { params: Promise.resolve({ reference: order2.bookingReference }) },
    );
    expect(confirmRes.status).toBe(200);
    const confirmJson = await confirmRes.json();
    expect(confirmJson.booking.status).toBe("CONFIRMED");
    expect(confirmJson.booking.tickets).toHaveLength(2);
    expect(confirmJson.booking.tickets[0].qrDataUrl).toContain("data:image/png;base64,");

    const pdfRes = await bookingPdfGet(
      new Request(
        `http://localhost:3000/api/bookings/${order2.bookingReference}/pdf?token=${order2.accessToken}`,
      ),
      { params: Promise.resolve({ reference: order2.bookingReference }) },
    );
    expect(pdfRes.status).toBe(200);
    expect(pdfRes.headers.get("content-type")).toBe("application/pdf");
    const pdfBytes = Buffer.from(await pdfRes.arrayBuffer());
    expect(pdfBytes.subarray(0, 5).toString("utf8")).toBe("%PDF-");

    // Fetch exact signedTokens from DB to simulate scanning the QR payload at the gate
    const dbTickets = await prisma.ticket.findMany({
      where: { bookingId: order2.bookingId },
      orderBy: { createdAt: "asc" },
    });
    expect(dbTickets).toHaveLength(2);
    expect(dbTickets[0].signedToken).not.toContain("Meera");
    expect(dbTickets[0].signedToken).not.toContain("9822099887");

    // 10. Gate Check-In + Duplicate Scan Rejection + Manual Lookup + RBAC Check
    const scan1 = await adminCheckInPost(
      new Request("http://localhost:3000/api/admin/checkin", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          cookie: gateCookie,
        },
        body: JSON.stringify({ tokenOrCode: dbTickets[0].signedToken }),
      }),
    );
    expect(scan1.status).toBe(200);
    expect((await scan1.json()).status).toBe("CHECKED_IN");

    const duplicateScan = await adminCheckInPost(
      new Request("http://localhost:3000/api/admin/checkin", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          cookie: gateCookie,
        },
        body: JSON.stringify({ tokenOrCode: dbTickets[0].signedToken }),
      }),
    );
    expect(duplicateScan.status).toBe(409);
    expect((await duplicateScan.json()).code).toBe("ALREADY_CHECKED_IN");

    const manualLookupRes = await adminCheckInGet(
      new Request(
        `http://localhost:3000/api/admin/checkin?ref=${order2.bookingReference}`,
        { headers: { cookie: gateCookie } },
      ),
    );
    expect(manualLookupRes.status).toBe(200);
    const manualLookupJson = await manualLookupRes.json();
    expect(manualLookupJson.lookup.found).toBe(true);
    const scannedManualTicket = manualLookupJson.lookup.tickets.find(
      (t: { ticketCode: string }) => t.ticketCode === dbTickets[0].ticketCode,
    );
    const remainingManualTicket = manualLookupJson.lookup.tickets.find(
      (t: { ticketCode: string }) => t.ticketCode === dbTickets[1].ticketCode,
    );
    expect(scannedManualTicket?.status).toBe("CHECKED_IN");
    expect(remainingManualTicket?.status).toBe("ISSUED");

    const unauthorizedRefund = await adminRefundsPost(
      new Request("http://localhost:3000/api/admin/refunds", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          cookie: gateCookie,
        },
        body: JSON.stringify({
          bookingReference: order2.bookingReference,
          reason: "Gate staff should be forbidden",
        }),
      }),
    );
    expect(unauthorizedRefund.status).toBe(403);

    // 11. Refund + Commission CSV Reconciliation
    const refundRes = await adminRefundsPost(
      new Request("http://localhost:3000/api/admin/refunds", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          cookie: financeCookie,
        },
        body: JSON.stringify({
          bookingReference: order2.bookingReference,
          reason: "Launch gate verification refund drill",
          restockInventory: true,
        }),
      }),
    );
    expect(refundRes.status).toBe(201);

    const scanRefunded = await adminCheckInPost(
      new Request("http://localhost:3000/api/admin/checkin", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          cookie: gateCookie,
        },
        body: JSON.stringify({ tokenOrCode: dbTickets[1].signedToken }),
      }),
    );
    expect(scanRefunded.status).toBe(422);

    const csvReportRes = await adminCommissionReportGet(
      new Request(
        "http://localhost:3000/api/admin/reports/commission?format=csv",
        { headers: { cookie: financeCookie } },
      ),
    );
    expect(csvReportRes.status).toBe(200);
    expect(csvReportRes.headers.get("content-type")).toContain("text/csv");
    const csvText = await csvReportRes.text();
    expect(csvText).toContain("Skyline Rooftop Collective");
    expect(csvText).toContain("Baner SkyDeck NYE 2027");
  });
});
