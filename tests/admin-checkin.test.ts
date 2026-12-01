import { PDFDocument } from "pdf-lib";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  AdminRole,
  AuthorizationStatus,
  BookingStatus,
  CheckInResult,
  CommissionType,
  ListingStatus,
  PaymentGateway,
  PaymentStatus,
  TicketStatus,
} from "@/generated/prisma/enums";
import { GET as adminAuditLogsGet } from "@/app/api/admin/audit-logs/route";
import { POST as adminLoginPost } from "@/app/api/admin/auth/login/route";
import { POST as adminLogoutPost } from "@/app/api/admin/auth/logout/route";
import { GET as adminMeGet } from "@/app/api/admin/auth/me/route";
import {
  GET as adminBookingsGet,
  POST as adminBookingsPost,
} from "@/app/api/admin/bookings/route";
import {
  GET as adminCategoriesGet,
  POST as adminCategoriesPost,
} from "@/app/api/admin/categories/route";
import {
  GET as adminCheckInGet,
  POST as adminCheckInPost,
} from "@/app/api/admin/checkin/route";
import { GET as adminDashboardGet } from "@/app/api/admin/dashboard/route";
import { PATCH as adminOptionPatch } from "@/app/api/admin/options/[id]/route";
import { PATCH as adminOrganizerPatch } from "@/app/api/admin/organizers/[id]/route";
import { GET as adminOrganizersGet } from "@/app/api/admin/organizers/route";
import {
  GET as adminPoliciesGet,
  PATCH as adminPoliciesPatch,
} from "@/app/api/admin/policies/route";
import { POST as adminRefundsPost } from "@/app/api/admin/refunds/route";
import { GET as adminCommissionReportGet } from "@/app/api/admin/reports/commission/route";
import { PATCH as adminTicketPatch } from "@/app/api/admin/tickets/[id]/route";
import {
  GET as adminUsersGet,
  POST as adminUsersPost,
} from "@/app/api/admin/users/route";
import { POST as analyticsPost } from "@/app/api/analytics/route";
import { GET as bookingPdfGet } from "@/app/api/bookings/[reference]/pdf/route";
import { POST as bookingResendPost } from "@/app/api/bookings/[reference]/resend/route";
import { GET as bookingConfirmGet } from "@/app/api/bookings/[reference]/route";
import { GET as publicPoliciesGet } from "@/app/api/policies/route";
import {
  ADMIN_SESSION_COOKIE,
  hashPassword,
  requirePermission,
  signAdminSessionToken,
} from "@/lib/auth";
import {
  confirmPaymentAndIssueTickets,
  createPendingOrder,
} from "@/lib/booking-service";
import {
  lookupBookingForManualCheckIn,
  scanOrCheckInTicket,
} from "@/lib/checkin-service";
import { SandboxTestAdapter } from "@/lib/payments";
import {
  disconnectPrisma,
  getPgliteInstance,
  getPrismaClient,
} from "@/lib/prisma";
import { resetRateLimiter } from "@/lib/rate-limit";
import { generateBookingTicketsPdf } from "@/lib/ticket-pdf";
import { generatePrismaSchemaSql, syncPgliteDatabase } from "../scripts/db-sync-pglite.mjs";

let prisma: ReturnType<typeof getPrismaClient>;
let sandbox: SandboxTestAdapter;

let categoryId: string;
let organizerId: string;
let listingId: string;
let singleOptionId: string;
let coupleOptionId: string;

const usersByRole = new Map<
  AdminRole,
  { id: string; email: string; name: string; role: AdminRole }
>();
const cookiesByRole = new Map<AdminRole, string>();

async function resetTestDatabaseData() {
  await prisma.webhookEvent.deleteMany();
  await prisma.notificationLog.deleteMany();
  await prisma.analyticsEvent.deleteMany();
  await prisma.auditLog.deleteMany();
  await prisma.checkIn.deleteMany();
  await prisma.ticket.deleteMany();
  await prisma.refund.deleteMany();
  await prisma.payment.deleteMany();
  await prisma.inventoryReservation.deleteMany();
  await prisma.bookingItem.deleteMany();
  await prisma.booking.deleteMany();
  await prisma.listingOption.deleteMany();
  await prisma.listing.deleteMany();
  await prisma.organizer.deleteMany();
  await prisma.subcategory.deleteMany();
  await prisma.category.deleteMany();
  await prisma.sitePolicy.deleteMany();
  await prisma.adminUser.deleteMany();
}

async function seedAdminUsersAndCatalog() {
  usersByRole.clear();
  cookiesByRole.clear();

  const passwordHash = hashPassword("TestPassword!2027");
  const roleSeeds: Array<{ role: AdminRole; email: string; name: string }> = [
    {
      role: AdminRole.SUPER_ADMIN,
      email: "superadmin@funwindo.com",
      name: "Aarav Deshmukh",
    },
    {
      role: AdminRole.EVENT_MANAGER,
      email: "events@funwindo.com",
      name: "Meera Kulkarni",
    },
    {
      role: AdminRole.SUPPORT,
      email: "support@funwindo.com",
      name: "Rohan Joshi",
    },
    {
      role: AdminRole.FINANCE,
      email: "finance@funwindo.com",
      name: "Neha Gokhale",
    },
    {
      role: AdminRole.GATE_STAFF,
      email: "gate@funwindo.com",
      name: "Vikram Patil",
    },
  ];

  for (const seed of roleSeeds) {
    const created = await prisma.adminUser.create({
      data: {
        email: seed.email,
        name: seed.name,
        passwordHash,
        role: seed.role,
        isActive: true,
      },
    });
    const sessionUser = {
      id: created.id,
      email: created.email,
      name: created.name,
      role: created.role,
    };
    usersByRole.set(seed.role, sessionUser);
    const jwt = await signAdminSessionToken(sessionUser);
    cookiesByRole.set(
      seed.role,
      `${ADMIN_SESSION_COOKIE}=${encodeURIComponent(jwt)}`,
    );
  }

  await prisma.sitePolicy.createMany({
    data: [
      {
        key: "TERMS",
        title: "Terms & Conditions",
        contentMarkdown: "## FunWindo Terms\n\nValid Govt ID required at gate.",
      },
      {
        key: "REFUND",
        title: "Cancellation & Refund Policy",
        contentMarkdown: "## Refund Policy\n\nEligible refunds processed in 5-7 days.",
      },
    ],
  });

  const cat = await prisma.category.create({
    data: {
      slug: "events",
      name: "Events & Celebrations",
      isActive: true,
      isFeatured: true,
      sortOrder: 1,
    },
  });
  categoryId = cat.id;

  const org = await prisma.organizer.create({
    data: {
      legalName: "Galaxia Hospitality Pvt. Ltd.",
      brandName: "Galaxia Nightlife Collective",
      contactName: "Kabir Malhotra",
      contactEmail: "partners@example.com",
      contactPhone: "+919822100101",
      authorizationStatus: AuthorizationStatus.AUTHORIZED,
      commissionType: CommissionType.PERCENTAGE,
      commissionValue: 1500, // 15%
      bankDetailsEncrypted: {
        accountHolder: "Galaxia Hospitality Pvt Ltd",
        accountNumberMasked: "XXXXXX4821",
        ifsc: "HDFC0000104",
      },
      isActive: true,
    },
  });
  organizerId = org.id;

  const listing = await prisma.listing.create({
    data: {
      slug: "galaxia-midnight-gala-pune-2027",
      title: "Galaxia NYE Gala ₹2027 — Koregaon Park",
      subtitle: "Luxury rooftop countdown & gourmet buffet",
      description: "Flagship New Year 2027 celebration in Koregaon Park, Pune.",
      categoryId,
      organizerId,
      status: ListingStatus.PUBLISHED,
      isFeatured: true,
      city: "Pune",
      locality: "Koregaon Park",
      venueName: "The Grand Meridian Ballroom",
      fullAddress: "Lane 7, Koregaon Park, Pune 411001",
      rules: [
        "Carry valid original Government Photo ID.",
        "Gates open at 8:00 PM IST; single entry per pass.",
      ],
      startAt: new Date("2026-12-31T20:00:00+05:30"),
      endAt: new Date("2027-01-01T02:00:00+05:30"),
    },
  });
  listingId = listing.id;

  const singleOpt = await prisma.listingOption.create({
    data: {
      listingId,
      sku: "NYE-SINGLE",
      name: "Single Pass ₹2,499",
      pricePaise: 249900,
      taxRateBps: 1800,
      feePaise: 9900,
      totalInventory: 50,
      soldCount: 0,
      minPerOrder: 1,
      maxPerOrder: 10,
      validityNote: "Valid for 1 guest aged 21+",
      isActive: true,
      sortOrder: 1,
    },
  });
  singleOptionId = singleOpt.id;

  const coupleOpt = await prisma.listingOption.create({
    data: {
      listingId,
      sku: "NYE-COUPLE",
      name: "Couple VIP Pass",
      pricePaise: 449900,
      taxRateBps: 1800,
      feePaise: 14900,
      totalInventory: 30,
      soldCount: 0,
      minPerOrder: 1,
      maxPerOrder: 5,
      metadata: { entitlementCount: 2 },
      validityNote: "Admits 2 guests together",
      isActive: true,
      sortOrder: 2,
    },
  });
  coupleOptionId = coupleOpt.id;
}

async function createConfirmedBookingHelper(options?: {
  customerName?: string;
  customerEmail?: string;
  customerPhone?: string;
  singleQty?: number;
  coupleQty?: number;
}) {
  const items: Array<{ optionId: string; quantity: number }> = [];
  if ((options?.singleQty ?? 2) > 0) {
    items.push({ optionId: singleOptionId, quantity: options?.singleQty ?? 2 });
  }
  if ((options?.coupleQty ?? 1) > 0) {
    items.push({ optionId: coupleOptionId, quantity: options?.coupleQty ?? 1 });
  }

  const order = await createPendingOrder(
    {
      listingId,
      items,
      customerName: options?.customerName ?? "Aditi Deshmukh",
      customerPhone: options?.customerPhone ?? "9822011223",
      customerEmail: options?.customerEmail ?? "aditi@example.com",
      customerOptInWhatsApp: true,
      termsAccepted: true,
    },
    { db: prisma, paymentProvider: sandbox },
  );

  const paymentId = sandbox.generateSimulatedPaymentId();
  const sig = sandbox.signSimulatedPayment(order.gatewayOrderId, paymentId);
  await confirmPaymentAndIssueTickets(
    {
      gateway: PaymentGateway.SANDBOX,
      gatewayOrderId: order.gatewayOrderId,
      gatewayPaymentId: paymentId,
      gatewaySignature: sig,
      accessToken: order.accessToken,
    },
    { db: prisma, paymentProvider: sandbox },
  );

  const booking = await prisma.booking.findUniqueOrThrow({
    where: { id: order.bookingId },
    include: {
      tickets: { orderBy: { createdAt: "asc" } },
      payments: true,
    },
  });

  return {
    order,
    booking,
    accessToken: order.accessToken,
  };
}

function authedRequest(
  url: string,
  role: AdminRole,
  init?: RequestInit,
): Request {
  const cookie = cookiesByRole.get(role)!;
  const headers = new Headers(init?.headers);
  headers.set("cookie", cookie);
  headers.set("x-forwarded-for", "10.10.0.1");
  return new Request(url, { ...init, headers });
}

describe("Ticket PDF, Confirmation API, Gate Check-In, Refunds, Commission & Admin RBAC", () => {
  beforeAll(async () => {
    process.env.DATABASE_URL = "memory://";
    process.env.PAYMENT_MODE = "sandbox";
    process.env.EMAIL_MODE = "sandbox";
    process.env.WHATSAPP_MODE = "sandbox";

    await disconnectPrisma();
    prisma = getPrismaClient();
    const pglite = getPgliteInstance();
    if (!pglite) {
      throw new Error("Expected isolated in-memory PGlite instance");
    }

    const sql = generatePrismaSchemaSql();
    await syncPgliteDatabase(pglite, sql);
    sandbox = new SandboxTestAdapter();
  });

  beforeEach(async () => {
    resetRateLimiter();
    await resetTestDatabaseData();
    await seedAdminUsersAndCatalog();
  });

  afterAll(async () => {
    await disconnectPrisma();
  });

  it("generates multi-page PDF tickets cleanly (WinAnsi-safe) and secures confirmation/PDF/resend/analytics/policies APIs", async () => {
    // 1. Pending booking must enforce accessToken and NEVER expose QR codes
    const pendingOrder = await createPendingOrder(
      {
        listingId,
        items: [{ optionId: singleOptionId, quantity: 1 }],
        customerName: "Pending Buyer",
        customerPhone: "9822099999",
        customerEmail: "pending@example.com",
        termsAccepted: true,
      },
      { db: prisma, paymentProvider: sandbox },
    );

    const noTokenRes = await bookingConfirmGet(
      new Request(
        `http://localhost:3000/api/bookings/${pendingOrder.bookingReference}`,
      ),
      { params: Promise.resolve({ reference: pendingOrder.bookingReference }) },
    );
    expect(noTokenRes.status).toBe(403);

    const wrongTokenRes = await bookingConfirmGet(
      new Request(
        `http://localhost:3000/api/bookings/${pendingOrder.bookingReference}?token=wrong-token`,
      ),
      { params: Promise.resolve({ reference: pendingOrder.bookingReference }) },
    );
    expect(wrongTokenRes.status).toBe(403);

    const pendingValidRes = await bookingConfirmGet(
      new Request(
        `http://localhost:3000/api/bookings/${pendingOrder.bookingReference}?token=${pendingOrder.accessToken}`,
      ),
      { params: Promise.resolve({ reference: pendingOrder.bookingReference }) },
    );
    expect(pendingValidRes.status).toBe(200);
    const pendingJson = (await pendingValidRes.json()) as {
      booking: { status: string; tickets: unknown[]; pdfDownloadUrl: string | null };
    };
    expect(pendingJson.booking.status).toBe(BookingStatus.PENDING_PAYMENT);
    expect(pendingJson.booking.tickets).toEqual([]);
    expect(pendingJson.booking.pdfDownloadUrl).toBeNull();

    // PDF on pending booking must return 409
    const pendingPdfRes = await bookingPdfGet(
      new Request(
        `http://localhost:3000/api/bookings/${pendingOrder.bookingReference}/pdf?token=${pendingOrder.accessToken}`,
      ),
      { params: Promise.resolve({ reference: pendingOrder.bookingReference }) },
    );
    expect(pendingPdfRes.status).toBe(409);

    // 2. Confirmed booking with 2 Single + 1 Couple (3 tickets total, title contains ₹)
    const { booking, accessToken } = await createConfirmedBookingHelper({
      singleQty: 2,
      coupleQty: 1,
    });
    expect(booking.tickets).toHaveLength(3);

    // Direct PDF generator check
    const pdfBuffer = await generateBookingTicketsPdf({
      bookingId: booking.id,
      db: prisma,
    });
    expect(Buffer.isBuffer(pdfBuffer)).toBe(true);
    expect(pdfBuffer.subarray(0, 5).toString("ascii")).toBe("%PDF-");
    expect(pdfBuffer.byteLength).toBeGreaterThan(5000);

    const parsedPdf = await PDFDocument.load(pdfBuffer);
    expect(parsedPdf.getPageCount()).toBe(3);

    // Confirmation API returns masked PII + QR data URLs
    const confirmRes = await bookingConfirmGet(
      new Request(
        `http://localhost:3000/api/bookings/${booking.bookingReference}?token=${accessToken}`,
      ),
      { params: Promise.resolve({ reference: booking.bookingReference }) },
    );
    expect(confirmRes.status).toBe(200);
    const confirmJson = (await confirmRes.json()) as {
      ok: boolean;
      booking: {
        status: string;
        customerEmailMasked: string;
        customerPhoneMasked: string;
        tickets: Array<{
          ticketCode: string;
          entitlementCount: number;
          qrDataUrl: string | null;
        }>;
      };
    };
    expect(confirmJson.ok).toBe(true);
    expect(confirmJson.booking.status).toBe(BookingStatus.CONFIRMED);
    expect(confirmJson.booking.customerEmailMasked).toContain("***@example.com");
    expect(confirmJson.booking.customerPhoneMasked).toBe("******1223");
    expect(confirmJson.booking.tickets).toHaveLength(3);
    for (const t of confirmJson.booking.tickets) {
      expect(t.qrDataUrl?.startsWith("data:image/png;base64,")).toBe(true);
    }

    // PDF route stream
    const pdfRes = await bookingPdfGet(
      new Request(
        `http://localhost:3000/api/bookings/${booking.bookingReference}/pdf?token=${accessToken}`,
      ),
      { params: Promise.resolve({ reference: booking.bookingReference }) },
    );
    expect(pdfRes.status).toBe(200);
    expect(pdfRes.headers.get("content-type")).toBe("application/pdf");
    const streamedBytes = new Uint8Array(await pdfRes.arrayBuffer());
    expect(Buffer.from(streamedBytes.subarray(0, 5)).toString("ascii")).toBe(
      "%PDF-",
    );

    // Resend route
    const resendForbidden = await bookingResendPost(
      new Request(
        `http://localhost:3000/api/bookings/${booking.bookingReference}/resend`,
        { method: "POST" },
      ),
      { params: Promise.resolve({ reference: booking.bookingReference }) },
    );
    expect(resendForbidden.status).toBe(403);

    const resendRes = await bookingResendPost(
      new Request(
        `http://localhost:3000/api/bookings/${booking.bookingReference}/resend?token=${accessToken}`,
        { method: "POST" },
      ),
      { params: Promise.resolve({ reference: booking.bookingReference }) },
    );
    expect(resendRes.status).toBe(200);
    const resendJson = (await resendRes.json()) as {
      ok: boolean;
      notifications: Array<{ templateKey: string }>;
    };
    expect(resendJson.ok).toBe(true);
    expect(
      resendJson.notifications.some((n) => n.templateKey === "BOOKING_RESEND"),
    ).toBe(true);

    // Analytics route strips PII & validates event names
    const badAnalytics = await analyticsPost(
      new Request("http://localhost:3000/api/analytics", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ eventName: "invalid_event", sessionId: "s1" }),
      }),
    );
    expect(badAnalytics.status).toBe(400);

    const okAnalytics = await analyticsPost(
      new Request("http://localhost:3000/api/analytics", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          eventName: "booking_confirmed",
          sessionId: "sess_abc123",
          listingId,
          bookingReference: booking.bookingReference,
          utmSource: "instagram",
          payload: {
            email: "leak@example.com",
            phone: "9822011223",
            tierCount: 2,
            note: "Contact 9822011223",
          },
        }),
      }),
    );
    expect(okAnalytics.status).toBe(201);
    const savedEvent = await prisma.analyticsEvent.findFirstOrThrow({
      where: { sessionId: "sess_abc123" },
    });
    const storedPayload = savedEvent.payload as Record<string, unknown>;
    expect(storedPayload.email).toBeUndefined();
    expect(storedPayload.phone).toBeUndefined();
    expect(storedPayload.tierCount).toBe(2);
    expect(storedPayload.note).toBe("[REDACTED]");

    // Public policies endpoint
    const policiesRes = await publicPoliciesGet(
      new Request("http://localhost:3000/api/policies"),
    );
    expect(policiesRes.status).toBe(200);
    const policiesJson = (await policiesRes.json()) as {
      ok: boolean;
      policies: Array<{ key: string }>;
    };
    expect(policiesJson.policies.map((p) => p.key)).toEqual(["REFUND", "TERMS"]);
  });

  it("enforces single-use QR & manual check-in, duplicate rejection (409), and VOID/reissued ticket validation", async () => {
    const { booking } = await createConfirmedBookingHelper({
      singleQty: 2,
      coupleQty: 0,
    });
    const [ticketOne, ticketTwo] = booking.tickets;
    const gateStaff = usersByRole.get(AdminRole.GATE_STAFF)!;

    // 1. Valid signed token scan checks in once
    const firstScan = await scanOrCheckInTicket({
      tokenOrCode: ticketOne.signedToken,
      staffUserId: gateStaff.id,
      deviceInfo: "Gate-1 Android Scanner",
      db: prisma,
    });
    expect(firstScan.ok).toBe(true);
    expect(firstScan.statusCode).toBe(200);
    if (firstScan.ok) {
      expect(firstScan.status).toBe("CHECKED_IN");
      expect(firstScan.ticket.ticketCode).toBe(ticketOne.ticketCode);
    }

    const dbTicketAfterFirst = await prisma.ticket.findUniqueOrThrow({
      where: { id: ticketOne.id },
    });
    expect(dbTicketAfterFirst.status).toBe(TicketStatus.CHECKED_IN);
    expect(dbTicketAfterFirst.checkedInAt).not.toBeNull();
    const originalCheckedInAt = dbTicketAfterFirst.checkedInAt!.toISOString();

    // 2. Immediate second scan returns ALREADY_CHECKED_IN (409) & preserves original checkedInAt
    const duplicateScanRes = await adminCheckInPost(
      authedRequest(
        "http://localhost:3000/api/admin/checkin",
        AdminRole.GATE_STAFF,
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ tokenOrCode: ticketOne.signedToken }),
        },
      ),
    );
    expect(duplicateScanRes.status).toBe(409);
    const dupJson = (await duplicateScanRes.json()) as {
      ok: boolean;
      code: string;
      checkedInAt: string;
    };
    expect(dupJson.ok).toBe(false);
    expect(dupJson.code).toBe("ALREADY_CHECKED_IN");
    expect(dupJson.checkedInAt).toBe(originalCheckedInAt);

    const dupAudit = await prisma.checkIn.findFirst({
      where: {
        ticketId: ticketOne.id,
        result: CheckInResult.DUPLICATE_REJECTED,
      },
    });
    expect(dupAudit).not.toBeNull();

    // 3. Support reissues ticketTwo -> old ticket becomes VOID, new ticket is ISSUED
    const reissueRes = await adminTicketPatch(
      authedRequest(
        `http://localhost:3000/api/admin/tickets/${ticketTwo.id}`,
        AdminRole.SUPPORT,
        {
          method: "PATCH",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            action: "REISSUE",
            reason: "Customer lost original pass link",
          }),
        },
      ),
      { params: Promise.resolve({ id: ticketTwo.id }) },
    );
    expect(reissueRes.status).toBe(200);
    const reissueJson = (await reissueRes.json()) as {
      ok: boolean;
      newTicket: { id: string; ticketCode: string; status: TicketStatus };
    };
    expect(reissueJson.newTicket.status).toBe(TicketStatus.ISSUED);
    expect(reissueJson.newTicket.ticketCode).not.toBe(ticketTwo.ticketCode);

    // Scanning VOID ticketTwo must fail with 422 TICKET_INVALID
    const voidScan = await scanOrCheckInTicket({
      tokenOrCode: ticketTwo.signedToken,
      staffUserId: gateStaff.id,
      db: prisma,
    });
    expect(voidScan.ok).toBe(false);
    expect(voidScan.statusCode).toBe(422);
    expect(voidScan.code).toBe("TICKET_INVALID");

    const invalidCheckInLog = await prisma.checkIn.findFirst({
      where: {
        ticketId: ticketTwo.id,
        result: CheckInResult.INVALID_REJECTED,
      },
    });
    expect(invalidCheckInLog).not.toBeNull();

    // Scanning tampered signature fails with 422 INVALID_SIGNATURE
    const tamperedScan = await scanOrCheckInTicket({
      tokenOrCode: `${ticketTwo.signedToken}tampered`,
      staffUserId: gateStaff.id,
      db: prisma,
    });
    expect(tamperedScan.ok).toBe(false);
    expect(tamperedScan.statusCode).toBe(422);
    expect(tamperedScan.code).toBe("INVALID_SIGNATURE");

    // 4. Manual booking reference lookup shows accurate ticket states
    const manualLookupRes = await adminCheckInGet(
      authedRequest(
        `http://localhost:3000/api/admin/checkin?ref=${booking.bookingReference}`,
        AdminRole.GATE_STAFF,
      ),
    );
    expect(manualLookupRes.status).toBe(200);
    const lookupJson = (await manualLookupRes.json()) as {
      ok: boolean;
      lookup: Awaited<ReturnType<typeof lookupBookingForManualCheckIn>>;
    };
    expect(lookupJson.lookup.found).toBe(true);
    expect(lookupJson.lookup.tickets).toHaveLength(3);
    expect(
      lookupJson.lookup.tickets.find((t) => t.id === ticketOne.id)?.status,
    ).toBe(TicketStatus.CHECKED_IN);
    expect(
      lookupJson.lookup.tickets.find((t) => t.id === ticketTwo.id)?.status,
    ).toBe(TicketStatus.VOID);
    expect(
      lookupJson.lookup.tickets.find(
        (t) => t.id === reissueJson.newTicket.id,
      )?.status,
    ).toBe(TicketStatus.ISSUED);

    // Check-in by manual ticket code for the newly reissued pass succeeds
    const manualCodeRes = await adminCheckInPost(
      authedRequest(
        "http://localhost:3000/api/admin/checkin",
        AdminRole.GATE_STAFF,
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            tokenOrCode: reissueJson.newTicket.ticketCode,
          }),
        },
      ),
    );
    expect(manualCodeRes.status).toBe(200);
  });

  it("processes refunds atomically, rejects refunded tickets at gate, and excludes refunded bookings from net commission payable", async () => {
    const bookingA = await createConfirmedBookingHelper({
      customerName: "Refunded Guest",
      customerEmail: "refunded@example.com",
      customerPhone: "9822010001",
      singleQty: 2,
      coupleQty: 0,
    });
    const bookingB = await createConfirmedBookingHelper({
      customerName: "Active Guest",
      customerEmail: "active@example.com",
      customerPhone: "9822010002",
      singleQty: 1,
      coupleQty: 0,
    });

    const optBeforeRefund = await prisma.listingOption.findUniqueOrThrow({
      where: { id: singleOptionId },
    });
    expect(optBeforeRefund.soldCount).toBe(3);

    // Process full refund on Booking A as FINANCE
    const refundRes = await adminRefundsPost(
      authedRequest("http://localhost:3000/api/admin/refunds", AdminRole.FINANCE, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          bookingId: bookingA.booking.id,
          reason: "Customer cancelled within eligible window",
          restockInventory: true,
        }),
      }),
    );
    expect(refundRes.status).toBe(201);
    const refundJson = (await refundRes.json()) as {
      ok: boolean;
      bookingStatus: BookingStatus;
      paymentStatus: PaymentStatus;
      refundedTicketsCount: number;
      restockedInventory: boolean;
    };
    expect(refundJson.ok).toBe(true);
    expect(refundJson.bookingStatus).toBe(BookingStatus.REFUNDED);
    expect(refundJson.paymentStatus).toBe(PaymentStatus.REFUNDED);
    expect(refundJson.refundedTicketsCount).toBe(2);
    expect(refundJson.restockedInventory).toBe(true);

    // Verify inventory restocked & tickets marked REFUNDED & AuditLog created
    const optAfterRefund = await prisma.listingOption.findUniqueOrThrow({
      where: { id: singleOptionId },
    });
    expect(optAfterRefund.soldCount).toBe(1);

    const refundedTickets = await prisma.ticket.findMany({
      where: { bookingId: bookingA.booking.id },
    });
    expect(
      refundedTickets.every((t) => t.status === TicketStatus.REFUNDED),
    ).toBe(true);

    const refundAudit = await prisma.auditLog.findFirst({
      where: {
        entityType: "Booking",
        entityId: bookingA.booking.id,
        action: "REFUND_PROCESSED",
      },
    });
    expect(refundAudit).not.toBeNull();

    // Scanning a refunded ticket at the gate must fail with 422
    const gateStaff = usersByRole.get(AdminRole.GATE_STAFF)!;
    const refundedScan = await scanOrCheckInTicket({
      tokenOrCode: refundedTickets[0].signedToken,
      staffUserId: gateStaff.id,
      db: prisma,
    });
    expect(refundedScan.ok).toBe(false);
    expect(refundedScan.statusCode).toBe(422);

    // Commission report excludes refunded Booking A from GMV & organizerPayablePaise
    const reportRes = await adminCommissionReportGet(
      authedRequest(
        "http://localhost:3000/api/admin/reports/commission",
        AdminRole.FINANCE,
      ),
    );
    expect(reportRes.status).toBe(200);
    const reportJson = (await reportRes.json()) as {
      ok: boolean;
      rows: Array<{
        listingId: string;
        confirmedBookingsCount: number;
        refundedBookingsCount: number;
        gmvPaise: number;
        refundedPaise: number;
        organizerPayablePaise: number;
      }>;
      totals: {
        confirmedBookingsCount: number;
        refundedBookingsCount: number;
        gmvPaise: number;
        refundedPaise: number;
        organizerPayablePaise: number;
      };
    };

    expect(reportJson.totals.confirmedBookingsCount).toBe(1);
    expect(reportJson.totals.refundedBookingsCount).toBe(1);
    expect(reportJson.totals.gmvPaise).toBe(bookingB.booking.totalPaise);
    expect(reportJson.totals.organizerPayablePaise).toBe(
      bookingB.booking.organizerPayablePaise,
    );
    expect(reportJson.totals.refundedPaise).toBe(bookingA.booking.totalPaise);

    // CSV export returns attachment
    const csvRes = await adminCommissionReportGet(
      authedRequest(
        "http://localhost:3000/api/admin/reports/commission?format=csv",
        AdminRole.FINANCE,
      ),
    );
    expect(csvRes.status).toBe(200);
    expect(csvRes.headers.get("content-type")).toContain("text/csv");
    const csvText = await csvRes.text();
    expect(csvText).toContain("Net Organizer Payable (INR)");
    expect(csvText).toContain("Galaxia NYE Gala");
  });

  it("enforces least-privilege RBAC across all 5 roles, redacts bank details & passwordHash, and supports auth login/logout/me", async () => {
    // 1. Login/Me/Logout flow
    const loginRes = await adminLoginPost(
      new Request("http://localhost:3000/api/admin/auth/login", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-forwarded-for": "10.0.0.50",
        },
        body: JSON.stringify({
          email: "finance@funwindo.com",
          password: "TestPassword!2027",
        }),
      }),
    );
    expect(loginRes.status).toBe(200);
    const setCookieHeader = loginRes.headers.get("set-cookie") ?? "";
    expect(setCookieHeader).toContain(`${ADMIN_SESSION_COOKIE}=`);

    const meRes = await adminMeGet(
      authedRequest("http://localhost:3000/api/admin/auth/me", AdminRole.FINANCE),
    );
    expect(meRes.status).toBe(200);
    const meJson = (await meRes.json()) as {
      ok: boolean;
      user: { role: AdminRole };
      permissions: string[];
    };
    expect(meJson.user.role).toBe(AdminRole.FINANCE);
    expect(meJson.permissions).toContain("refunds:execute");

    const logoutRes = await adminLogoutPost();
    expect(logoutRes.status).toBe(200);
    expect(logoutRes.headers.get("set-cookie")).toContain("Max-Age=0");

    // 2. Unauthenticated request -> 401
    const unauthed = await adminDashboardGet(
      new Request("http://localhost:3000/api/admin/dashboard"),
    );
    expect(unauthed.status).toBe(401);

    // 3. Direct requirePermission checks
    await expect(
      requirePermission(
        "refunds:execute",
        authedRequest("http://localhost/r", AdminRole.GATE_STAFF),
      ),
    ).rejects.toMatchObject({ statusCode: 403 });
    await expect(
      requirePermission(
        "users:manage",
        authedRequest("http://localhost/u", AdminRole.GATE_STAFF),
      ),
    ).rejects.toMatchObject({ statusCode: 403 });
    await expect(
      requirePermission(
        "refunds:execute",
        authedRequest("http://localhost/r", AdminRole.FINANCE),
      ),
    ).resolves.toMatchObject({ role: AdminRole.FINANCE });
    await expect(
      requirePermission(
        "users:manage",
        authedRequest("http://localhost/u", AdminRole.SUPER_ADMIN),
      ),
    ).resolves.toMatchObject({ role: AdminRole.SUPER_ADMIN });

    // 4. GATE_STAFF blocked from admin APIs except check-in
    const gateRefundAttempt = await adminRefundsPost(
      authedRequest("http://localhost:3000/api/admin/refunds", AdminRole.GATE_STAFF, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ bookingId: "x", reason: "test" }),
      }),
    );
    expect(gateRefundAttempt.status).toBe(403);

    const gateUsersAttempt = await adminUsersGet(
      authedRequest("http://localhost:3000/api/admin/users", AdminRole.GATE_STAFF),
    );
    expect(gateUsersAttempt.status).toBe(403);

    const gateCategoriesAttempt = await adminCategoriesGet(
      authedRequest(
        "http://localhost:3000/api/admin/categories",
        AdminRole.GATE_STAFF,
      ),
    );
    expect(gateCategoriesAttempt.status).toBe(403);

    // 5. EVENT_MANAGER can create categories with attributeSchema & edit prices,
    //    but gets redacted bank details on organizers & 403 on bank edit/refunds/users
    const createCatRes = await adminCategoriesPost(
      authedRequest(
        "http://localhost:3000/api/admin/categories",
        AdminRole.EVENT_MANAGER,
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            slug: "wellness-retreats",
            name: "Wellness & Sound Baths",
            attributeSchema: [
              { key: "durationMins", label: "Duration (Mins)", type: "number" },
              { key: "matIncluded", label: "Yoga Mat Included", type: "boolean" },
            ],
          }),
        },
      ),
    );
    expect(createCatRes.status).toBe(201);

    const optUpdateRes = await adminOptionPatch(
      authedRequest(
        `http://localhost:3000/api/admin/options/${singleOptionId}`,
        AdminRole.EVENT_MANAGER,
        {
          method: "PATCH",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ pricePaise: 279900, totalInventory: 75 }),
        },
      ),
      { params: Promise.resolve({ id: singleOptionId }) },
    );
    expect(optUpdateRes.status).toBe(200);

    const emOrganizersRes = await adminOrganizersGet(
      authedRequest(
        "http://localhost:3000/api/admin/organizers",
        AdminRole.EVENT_MANAGER,
      ),
    );
    expect(emOrganizersRes.status).toBe(200);
    const emOrgJson = (await emOrganizersRes.json()) as {
      organizers: Array<{
        bankDetailsEncrypted: unknown;
        bankDetailsRedacted: boolean;
      }>;
    };
    expect(emOrgJson.organizers[0].bankDetailsRedacted).toBe(true);
    expect(emOrgJson.organizers[0].bankDetailsEncrypted).toBeNull();

    const emBankPatchAttempt = await adminOrganizerPatch(
      authedRequest(
        `http://localhost:3000/api/admin/organizers/${organizerId}`,
        AdminRole.EVENT_MANAGER,
        {
          method: "PATCH",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            bankDetailsEncrypted: { ifsc: "ICIC0000001" },
          }),
        },
      ),
      { params: Promise.resolve({ id: organizerId }) },
    );
    expect(emBankPatchAttempt.status).toBe(403);

    // 6. FINANCE sees unredacted organizer bank details & audit logs, cannot scan check-ins
    const finOrganizersRes = await adminOrganizersGet(
      authedRequest(
        "http://localhost:3000/api/admin/organizers",
        AdminRole.FINANCE,
      ),
    );
    expect(finOrganizersRes.status).toBe(200);
    const finOrgJson = (await finOrganizersRes.json()) as {
      organizers: Array<{
        bankDetailsEncrypted: { ifsc?: string } | null;
        bankDetailsRedacted: boolean;
      }>;
    };
    expect(finOrgJson.organizers[0].bankDetailsRedacted).toBe(false);
    expect(finOrgJson.organizers[0].bankDetailsEncrypted?.ifsc).toBe(
      "HDFC0000104",
    );

    const finAuditRes = await adminAuditLogsGet(
      authedRequest(
        "http://localhost:3000/api/admin/audit-logs",
        AdminRole.FINANCE,
      ),
    );
    expect(finAuditRes.status).toBe(200);
    const finAuditJson = (await finAuditRes.json()) as {
      logs: Array<{ action: string }>;
    };
    expect(
      finAuditJson.logs.some(
        (l) => l.action === "OPTION_PRICE_OR_INVENTORY_UPDATED",
      ),
    ).toBe(true);

    const finCheckInAttempt = await adminCheckInPost(
      authedRequest("http://localhost:3000/api/admin/checkin", AdminRole.FINANCE, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ tokenOrCode: "FWT-12345678" }),
      }),
    );
    expect(finCheckInAttempt.status).toBe(403);

    // 7. SUPPORT can search & resend bookings, cannot manage users
    const { booking } = await createConfirmedBookingHelper({
      singleQty: 1,
      coupleQty: 0,
    });
    const supportBookingsRes = await adminBookingsGet(
      authedRequest(
        `http://localhost:3000/api/admin/bookings?q=${booking.bookingReference}`,
        AdminRole.SUPPORT,
      ),
    );
    expect(supportBookingsRes.status).toBe(200);
    const supportBookingsJson = (await supportBookingsRes.json()) as {
      bookings: Array<{ bookingReference: string }>;
    };
    expect(supportBookingsJson.bookings).toHaveLength(1);

    const supportResendRes = await adminBookingsPost(
      authedRequest("http://localhost:3000/api/admin/bookings", AdminRole.SUPPORT, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ bookingReference: booking.bookingReference }),
      }),
    );
    expect(supportResendRes.status).toBe(200);

    // 8. SUPER_ADMIN manages users (without leaking passwordHash) & policies
    const createUserRes = await adminUsersPost(
      authedRequest(
        "http://localhost:3000/api/admin/users",
        AdminRole.SUPER_ADMIN,
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            email: "gate2@funwindo.com",
            name: "Second Gate Staff",
            password: "StrongPassword@2027",
            role: AdminRole.GATE_STAFF,
          }),
        },
      ),
    );
    expect(createUserRes.status).toBe(201);
    const createUserText = await createUserRes.text();
    expect(createUserText).not.toContain("passwordHash");
    expect(createUserText).not.toContain("scrypt$");

    const listUsersRes = await adminUsersGet(
      authedRequest(
        "http://localhost:3000/api/admin/users",
        AdminRole.SUPER_ADMIN,
      ),
    );
    expect(listUsersRes.status).toBe(200);
    const listUsersText = await listUsersRes.text();
    expect(listUsersText).not.toContain("passwordHash");
    expect(listUsersText).not.toContain("scrypt$");

    const patchPolicyRes = await adminPoliciesPatch(
      authedRequest(
        "http://localhost:3000/api/admin/policies",
        AdminRole.SUPER_ADMIN,
        {
          method: "PATCH",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            key: "PRIVACY",
            title: "Privacy Policy",
            contentMarkdown: "## Privacy\n\nUpdated via Admin API.",
          }),
        },
      ),
    );
    expect(patchPolicyRes.status).toBe(200);

    const getAdminPoliciesRes = await adminPoliciesGet(
      authedRequest(
        "http://localhost:3000/api/admin/policies",
        AdminRole.SUPER_ADMIN,
      ),
    );
    expect(getAdminPoliciesRes.status).toBe(200);
  });
});
