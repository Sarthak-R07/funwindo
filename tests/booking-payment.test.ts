import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { Prisma } from "@/generated/prisma/client";
import {
  AuthorizationStatus,
  BookingStatus,
  CommissionType,
  ListingStatus,
  NotificationChannel,
  NotificationStatus,
  PaymentGateway,
  PaymentStatus,
  ReservationStatus,
  TicketStatus,
} from "@/generated/prisma/enums";
import { GET as healthGet } from "@/app/api/health/route";
import { GET as listingsGet } from "@/app/api/listings/route";
import { GET as listingBySlugGet } from "@/app/api/listings/[slug]/route";
import { POST as checkoutOrderPost } from "@/app/api/checkout/orders/route";
import { POST as verifyPaymentPost } from "@/app/api/payments/verify/route";
import { POST as failPaymentPost } from "@/app/api/payments/fail/route";
import { POST as razorpayWebhookPost } from "@/app/api/webhooks/razorpay/route";
import {
  computeOptionAvailability,
  releaseExpiredReservations,
} from "@/lib/availability";
import {
  BookingServiceError,
  confirmPaymentAndIssueTickets,
  createPendingOrder,
  failOrCancelPayment,
  handleWebhookEvent,
} from "@/lib/booking-service";
import { SandboxTestAdapter } from "@/lib/payments";
import {
  disconnectPrisma,
  getPgliteInstance,
  getPrismaClient,
} from "@/lib/prisma";
import { verifyTicketToken } from "@/lib/qr-token";
import { resetRateLimiter } from "@/lib/rate-limit";
import { generatePrismaSchemaSql, syncPgliteDatabase } from "../scripts/db-sync-pglite.mjs";

let prisma: ReturnType<typeof getPrismaClient>;
let sandbox: SandboxTestAdapter;

let activeCategoryId: string;
let inactiveCategoryId: string;
let organizerId: string;
let publishedListingId: string;
let publishedListingSlug: string;
let draftListingSlug: string;
let comingSoonListingSlug: string;

let limitedOptionId: string; // totalInventory = 3, price = ₹2,499, fee = ₹99
let coupleOptionId: string; // totalInventory = 10, entitlementCount = 2
let soldOutOptionId: string; // totalInventory = 5, soldCount = 5
let comingSoonOptionId: string;

async function resetTestDatabaseData() {
  await prisma.webhookEvent.deleteMany();
  await prisma.notificationLog.deleteMany();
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
}

async function seedTestCatalog() {
  const activeCat = await prisma.category.create({
    data: {
      slug: "events",
      name: "Events & Celebrations",
      isActive: true,
      isFeatured: true,
      sortOrder: 1,
    },
  });
  activeCategoryId = activeCat.id;

  const subDj = await prisma.subcategory.create({
    data: {
      categoryId: activeCategoryId,
      slug: "dj-nightclub",
      name: "DJ & Nightclub Parties",
      isActive: true,
      sortOrder: 1,
    },
  });

  const inactiveCat = await prisma.category.create({
    data: {
      slug: "stays",
      name: "Boutique Stays & Villas",
      isActive: false,
      isFeatured: false,
      sortOrder: 2,
    },
  });
  inactiveCategoryId = inactiveCat.id;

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
        accountMasked: "XXXXXX4821",
        ifsc: "HDFC0000104",
      },
      isActive: true,
    },
  });
  organizerId = org.id;

  publishedListingSlug = "galaxia-test-gala-koregaon-park";
  const publishedListing = await prisma.listing.create({
    data: {
      slug: publishedListingSlug,
      title: "Galaxia Midnight Gala 2027",
      subtitle: "Grand ballroom celebration",
      description: "Flagship NYE 2027 test gala in Koregaon Park, Pune.",
      categoryId: activeCategoryId,
      subcategoryId: subDj.id,
      organizerId,
      status: ListingStatus.PUBLISHED,
      isFeatured: true,
      city: "Pune",
      locality: "Koregaon Park",
      venueName: "The Grand Meridian Ballroom",
      fullAddress: "Lane 7, Koregaon Park, Pune 411001",
      startAt: new Date("2026-12-31T20:00:00+05:30"),
      endAt: new Date("2027-01-01T02:00:00+05:30"),
    },
  });
  publishedListingId = publishedListing.id;

  const limitedOpt = await prisma.listingOption.create({
    data: {
      listingId: publishedListingId,
      sku: "TEST-SINGLE",
      name: "Single",
      pricePaise: 249900, // ₹2,499
      taxRateBps: 1800, // 18%
      feePaise: 9900, // ₹99
      totalInventory: 3,
      soldCount: 0,
      minPerOrder: 1,
      maxPerOrder: 5,
      isActive: true,
      sortOrder: 1,
    },
  });
  limitedOptionId = limitedOpt.id;

  const coupleOpt = await prisma.listingOption.create({
    data: {
      listingId: publishedListingId,
      sku: "TEST-COUPLE",
      name: "Couple",
      pricePaise: 449900,
      taxRateBps: 1800,
      feePaise: 14900,
      totalInventory: 10,
      soldCount: 0,
      minPerOrder: 1,
      maxPerOrder: 4,
      metadata: { entitlementCount: 2 },
      isActive: true,
      sortOrder: 2,
    },
  });
  coupleOptionId = coupleOpt.id;

  const soldOutOpt = await prisma.listingOption.create({
    data: {
      listingId: publishedListingId,
      sku: "TEST-EARLY",
      name: "Early Bird",
      pricePaise: 199900,
      taxRateBps: 1800,
      feePaise: 7900,
      totalInventory: 5,
      soldCount: 5,
      minPerOrder: 1,
      maxPerOrder: 4,
      isActive: true,
      sortOrder: 0,
    },
  });
  soldOutOptionId = soldOutOpt.id;

  comingSoonListingSlug = "aurum-coming-soon-viman-nagar";
  const comingSoonListing = await prisma.listing.create({
    data: {
      slug: comingSoonListingSlug,
      title: "Aurum Jazz Gala",
      description: "Coming soon event",
      categoryId: activeCategoryId,
      organizerId,
      status: ListingStatus.PUBLISHED,
      city: "Pune",
      locality: "Viman Nagar",
      venueName: "Aurum Courtyard",
      fullAddress: "Viman Nagar, Pune",
      startAt: new Date("2026-12-31T19:30:00+05:30"),
      endAt: new Date("2027-01-01T01:00:00+05:30"),
    },
  });

  const comingSoonOpt = await prisma.listingOption.create({
    data: {
      listingId: comingSoonListing.id,
      sku: "TEST-COMING-SOON",
      name: "Single",
      pricePaise: 299900,
      taxRateBps: 1800,
      feePaise: 9900,
      totalInventory: 50,
      soldCount: 0,
      saleStartAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
      saleEndAt: new Date("2027-01-01T00:00:00+05:30"),
      isActive: true,
      sortOrder: 1,
    },
  });
  comingSoonOptionId = comingSoonOpt.id;

  draftListingSlug = "hidden-draft-listing";
  await prisma.listing.create({
    data: {
      slug: draftListingSlug,
      title: "Hidden Draft Party",
      description: "Should never appear in public API",
      categoryId: activeCategoryId,
      organizerId,
      status: ListingStatus.DRAFT,
      city: "Pune",
      locality: "Baner",
      venueName: "Draft Lounge",
      fullAddress: "Baner, Pune",
    },
  });

  // Listing under inactive category should also stay hidden from public catalog
  await prisma.listing.create({
    data: {
      slug: "hidden-stay-listing",
      title: "Mulshi Villa Stay",
      description: "Inactive category listing",
      categoryId: inactiveCategoryId,
      organizerId,
      status: ListingStatus.PUBLISHED,
      city: "Pune",
      locality: "Mulshi",
      venueName: "Mulshi Villa",
      fullAddress: "Mulshi, Pune",
    },
  });
}

describe("Booking Engine, Inventory Locking, Payment Verification & Webhooks", () => {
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
    await seedTestCatalog();
  });

  afterAll(async () => {
    await disconnectPrisma();
  });

  it("supports Prisma 7 + PGlite FOR UPDATE locking with both Prisma.join and ANY($1::text[])", async () => {
    const ids = [limitedOptionId, coupleOptionId].sort();

    const rowsViaJoin = await prisma.$transaction(async (tx) => {
      return tx.$queryRaw<
        Array<{ id: string; totalInventory: number; soldCount: number }>
      >`
        SELECT id, "totalInventory", "soldCount"
        FROM "ListingOption"
        WHERE id IN (${Prisma.join(ids)})
        ORDER BY id ASC
        FOR UPDATE
      `;
    });

    const rowsViaAny = await prisma.$transaction(async (tx) => {
      return tx.$queryRaw<
        Array<{ id: string; totalInventory: number; soldCount: number }>
      >`
        SELECT id, "totalInventory", "soldCount"
        FROM "ListingOption"
        WHERE id = ANY(${ids}::text[])
        ORDER BY id ASC
        FOR UPDATE
      `;
    });

    expect(rowsViaJoin).toHaveLength(2);
    expect(rowsViaAny).toEqual(rowsViaJoin);
  });

  it("recalculates totals strictly on server, ignoring manipulated client totals, and validates input", async () => {
    const manipulatedPayload = {
      listingId: publishedListingId,
      items: [{ optionId: limitedOptionId, quantity: 2, unitPricePaise: 1 }],
      totalPaise: 1,
      subtotalPaise: 1,
      customerName: "Ananya Deshpande",
      customerPhone: "+91 9822012345",
      customerEmail: "ANANYA@EXAMPLE.COM",
      customerOptInWhatsApp: true,
      termsAccepted: true,
      sourceCampaign: {
        utmSource: "instagram",
        utmMedium: "reel",
        utmCampaign: "pune_nye_2027",
      },
    };

    const req = new Request("http://localhost:3000/api/checkout/orders", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-forwarded-for": "10.0.0.1",
      },
      body: JSON.stringify(manipulatedPayload),
    });

    const res = await checkoutOrderPost(req);
    expect(res.status).toBe(201);
    const body = (await res.json()) as {
      ok: boolean;
      bookingReference: string;
      accessToken: string;
      gatewayOrderId: string;
      amountPaise: number;
      sandboxMode: boolean;
      totals: {
        subtotalPaise: number;
        feePaise: number;
        taxPaise: number;
        totalPaise: number;
      };
    };

    expect(body.ok).toBe(true);
    expect(body.sandboxMode).toBe(true);
    // 2 * ₹2,499 = ₹4,998 (499800 paise); fee = 2 * 9900 = 19800
    // unit tax = Math.round((249900 + 9900) * 1800 / 10000) = 46764 -> *2 = 93528
    expect(body.totals.subtotalPaise).toBe(499800);
    expect(body.totals.feePaise).toBe(19800);
    expect(body.totals.taxPaise).toBe(93528);
    expect(body.totals.totalPaise).toBe(499800 + 19800 + 93528);
    expect(body.amountPaise).toBe(body.totals.totalPaise);

    const savedBooking = await prisma.booking.findUnique({
      where: { bookingReference: body.bookingReference },
    });
    expect(savedBooking?.totalPaise).toBe(613128);
    expect(savedBooking?.customerEmail).toBe("ananya@example.com");
    expect(savedBooking?.customerPhone).toBe("9822012345");
    expect(savedBooking?.commissionPaise).toBe(Math.round((499800 * 1500) / 10000));

    // Reject invalid mobile / missing consent
    const badRes = await checkoutOrderPost(
      new Request("http://localhost:3000/api/checkout/orders", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-forwarded-for": "10.0.0.2",
        },
        body: JSON.stringify({
          listingId: publishedListingId,
          items: [{ optionId: limitedOptionId, quantity: 1 }],
          customerName: "Bad Input",
          customerPhone: "12345",
          customerEmail: "bad-email",
          termsAccepted: false,
        }),
      }),
    );
    expect(badRes.status).toBe(400);
  });

  it("prevents overselling under sequential & concurrent reservations and releases on failure/expiry", async () => {
    // 1. Order A reserves 2 of 3 available passes
    const orderA = await createPendingOrder(
      {
        listingId: publishedListingId,
        items: [{ optionId: limitedOptionId, quantity: 2 }],
        customerName: "Buyer One",
        customerPhone: "9822000001",
        customerEmail: "buyer1@example.com",
        termsAccepted: true,
      },
      { db: prisma, paymentProvider: sandbox },
    );

    const optionBefore = await prisma.listingOption.findUniqueOrThrow({
      where: { id: limitedOptionId },
    });
    const availAfterA = computeOptionAvailability(optionBefore, 2);
    expect(availAfterA.remainingInventory).toBe(1);

    // 2. Order B requesting 2 when only 1 remains must fail with 409 Conflict
    await expect(
      createPendingOrder(
        {
          listingId: publishedListingId,
          items: [{ optionId: limitedOptionId, quantity: 2 }],
          customerName: "Buyer Two",
          customerPhone: "9822000002",
          customerEmail: "buyer2@example.com",
          termsAccepted: true,
        },
        { db: prisma, paymentProvider: sandbox },
      ),
    ).rejects.toMatchObject({
      name: "BookingServiceError",
      statusCode: 409,
      code: "INSUFFICIENT_INVENTORY",
    } satisfies Partial<BookingServiceError>);

    // 3. Two simultaneous buyers each requesting the last 1 pass: strictly 1 wins, 1 gets 409
    const [race1, race2] = await Promise.allSettled([
      createPendingOrder(
        {
          listingId: publishedListingId,
          items: [{ optionId: limitedOptionId, quantity: 1 }],
          customerName: "Race Buyer 1",
          customerPhone: "9822000003",
          customerEmail: "race1@example.com",
          termsAccepted: true,
        },
        { db: prisma, paymentProvider: sandbox },
      ),
      createPendingOrder(
        {
          listingId: publishedListingId,
          items: [{ optionId: limitedOptionId, quantity: 1 }],
          customerName: "Race Buyer 2",
          customerPhone: "9822000004",
          customerEmail: "race2@example.com",
          termsAccepted: true,
        },
        { db: prisma, paymentProvider: sandbox },
      ),
    ]);

    const fulfilled = [race1, race2].filter((r) => r.status === "fulfilled");
    const rejected = [race1, race2].filter((r) => r.status === "rejected");
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);

    // 4. Failing payment on Order A via /api/payments/fail immediately frees its 2 holds
    const failRes = await failPaymentPost(
      new Request("http://localhost:3000/api/payments/fail", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          gatewayOrderId: orderA.gatewayOrderId,
          reason: "Customer dismissed checkout modal",
        }),
      }),
    );
    expect(failRes.status).toBe(200);
    const failJson = (await failRes.json()) as { ok: boolean; status: string };
    expect(failJson.ok).toBe(true);
    expect(failJson.status).toBe(BookingStatus.FAILED);

    const releasedOrderAReservations = await prisma.inventoryReservation.findMany(
      { where: { bookingId: orderA.bookingId } },
    );
    expect(releasedOrderAReservations[0].status).toBe(
      ReservationStatus.RELEASED,
    );

    // Public listing endpoint now shows 2 remaining (3 total - 1 held by race winner)
    const detailRes = await listingBySlugGet(
      new Request(`http://localhost:3000/api/listings/${publishedListingSlug}`),
      { params: Promise.resolve({ slug: publishedListingSlug }) },
    );
    expect(detailRes.status).toBe(200);
    const detailJson = (await detailRes.json()) as {
      listing: {
        options: Array<{
          id: string;
          availability: { remainingInventory: number };
        }>;
      };
    };
    const singleTier = detailJson.listing.options.find(
      (o) => o.id === limitedOptionId,
    );
    expect(singleTier?.availability.remainingInventory).toBe(2);

    // 5. Simulate reservation TTL expiry sweep on the remaining active reservation
    const winnerOrder =
      fulfilled[0].status === "fulfilled" ? fulfilled[0].value : null;
    expect(winnerOrder).not.toBeNull();
    await prisma.inventoryReservation.updateMany({
      where: { bookingId: winnerOrder!.bookingId },
      data: { expiresAt: new Date(Date.now() - 60_000) },
    });

    const sweep = await releaseExpiredReservations(prisma);
    expect(sweep.releasedReservations).toBe(1);
    expect(sweep.expiredBookings).toBe(1);

    const expiredBooking = await prisma.booking.findUnique({
      where: { id: winnerOrder!.bookingId },
    });
    expect(expiredBooking?.status).toBe(BookingStatus.EXPIRED);
  });

  it("rejects tampered payment signatures and issues zero-PII QR tickets & notifications on valid verification", async () => {
    const order = await createPendingOrder(
      {
        listingId: publishedListingId,
        items: [
          { optionId: limitedOptionId, quantity: 1 },
          { optionId: coupleOptionId, quantity: 1 },
        ],
        customerName: "Riya Kulkarni",
        customerPhone: "9822055555",
        customerEmail: "riya.k@example.com",
        customerOptInWhatsApp: true,
        termsAccepted: true,
      },
      { db: prisma, paymentProvider: sandbox },
    );

    const paymentId = sandbox.generateSimulatedPaymentId();
    const validSignature = sandbox.signSimulatedPayment(
      order.gatewayOrderId,
      paymentId,
    );

    // 1. Tampered checkout signature must be rejected with 401 and issue 0 tickets
    await expect(
      confirmPaymentAndIssueTickets(
        {
          gateway: PaymentGateway.SANDBOX,
          gatewayOrderId: order.gatewayOrderId,
          gatewayPaymentId: paymentId,
          gatewaySignature: "deadbeef".repeat(8),
        },
        { db: prisma, paymentProvider: sandbox },
      ),
    ).rejects.toMatchObject({
      statusCode: 401,
      code: "INVALID_PAYMENT_SIGNATURE",
    });

    const ticketsBeforeVerify = await prisma.ticket.count({
      where: { bookingId: order.bookingId },
    });
    expect(ticketsBeforeVerify).toBe(0);

    // 2. Valid signature via /api/payments/verify confirms booking & issues 2 tickets
    const verifyRes = await verifyPaymentPost(
      new Request("http://localhost:3000/api/payments/verify", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-forwarded-for": "10.0.0.9",
        },
        body: JSON.stringify({
          gateway: PaymentGateway.SANDBOX,
          gatewayOrderId: order.gatewayOrderId,
          gatewayPaymentId: paymentId,
          gatewaySignature: validSignature,
          accessToken: order.accessToken,
        }),
      }),
    );

    expect(verifyRes.status).toBe(200);
    const verifyJson = (await verifyRes.json()) as {
      ok: boolean;
      alreadyConfirmed: boolean;
      bookingReference: string;
      accessToken: string | null;
      ticketsCount: number;
    };

    expect(verifyJson.ok).toBe(true);
    expect(verifyJson.alreadyConfirmed).toBe(false);
    expect(verifyJson.bookingReference).toBe(order.bookingReference);
    expect(verifyJson.accessToken).toBe(order.accessToken);
    expect(verifyJson.ticketsCount).toBe(2);

    // 3. Re-verifying the same payment is strictly idempotent
    const secondVerifyRes = await verifyPaymentPost(
      new Request("http://localhost:3000/api/payments/verify", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-forwarded-for": "10.0.0.9",
        },
        body: JSON.stringify({
          gateway: PaymentGateway.SANDBOX,
          gatewayOrderId: order.gatewayOrderId,
          gatewayPaymentId: paymentId,
          gatewaySignature: validSignature,
          accessToken: order.accessToken,
        }),
      }),
    );
    const secondVerifyJson = (await secondVerifyRes.json()) as {
      alreadyConfirmed: boolean;
    };
    expect(secondVerifyJson.alreadyConfirmed).toBe(true);

    // Verify DB state: Booking CONFIRMED, Payment CAPTURED, Reservations COMMITTED, soldCount updated
    const confirmedBooking = await prisma.booking.findUniqueOrThrow({
      where: { id: order.bookingId },
      include: {
        payments: true,
        reservations: true,
        tickets: true,
        notifications: true,
      },
    });

    expect(confirmedBooking.status).toBe(BookingStatus.CONFIRMED);
    expect(confirmedBooking.confirmedAt).not.toBeNull();
    expect(confirmedBooking.payments[0].status).toBe(PaymentStatus.CAPTURED);
    expect(
      confirmedBooking.reservations.every(
        (r) => r.status === ReservationStatus.COMMITTED,
      ),
    ).toBe(true);

    const updatedSingle = await prisma.listingOption.findUniqueOrThrow({
      where: { id: limitedOptionId },
    });
    const updatedCouple = await prisma.listingOption.findUniqueOrThrow({
      where: { id: coupleOptionId },
    });
    expect(updatedSingle.soldCount).toBe(1);
    expect(updatedCouple.soldCount).toBe(1);

    // Verify QR tokens are cryptographically valid and contain ZERO PII
    expect(confirmedBooking.tickets).toHaveLength(2);
    for (const ticket of confirmedBooking.tickets) {
      expect(ticket.status).toBe(TicketStatus.ISSUED);
      expect(ticket.signedToken).not.toContain("riya");
      expect(ticket.signedToken).not.toContain("9822055555");
      expect(ticket.signedToken).not.toContain("Riya");
      expect(ticket.signedToken).not.toContain("@");

      const verification = verifyTicketToken(ticket.signedToken);
      expect(verification).toEqual({
        valid: true,
        ticketCode: ticket.ticketCode,
        nonce: ticket.tokenNonce,
      });
    }

    const coupleTicket = confirmedBooking.tickets.find(
      (t) => t.optionId === coupleOptionId,
    );
    expect(coupleTicket?.entitlementCount).toBe(2);

    // Verify NotificationLogs recorded cleanly for both channels
    const emailLog = confirmedBooking.notifications.find(
      (n) => n.channel === NotificationChannel.EMAIL,
    );
    const waLog = confirmedBooking.notifications.find(
      (n) => n.channel === NotificationChannel.WHATSAPP,
    );
    expect(emailLog?.status).toBe(NotificationStatus.SENT);
    expect(waLog?.status).toBe(NotificationStatus.MANUAL_FALLBACK);
  });

  it("processes Razorpay/Sandbox webhooks idempotently and rejects invalid webhook signatures", async () => {
    const order = await createPendingOrder(
      {
        listingId: publishedListingId,
        items: [{ optionId: limitedOptionId, quantity: 2 }],
        customerName: "Siddharth Verma",
        customerPhone: "9822077777",
        customerEmail: "siddharth@example.com",
        termsAccepted: true,
      },
      { db: prisma, paymentProvider: sandbox },
    );

    const paymentId = sandbox.generateSimulatedPaymentId();
    const webhookPayload = JSON.stringify({
      id: "evt_sbx_capture_001",
      event: "payment.captured",
      payload: {
        payment: {
          entity: {
            id: paymentId,
            order_id: order.gatewayOrderId,
            status: "captured",
          },
        },
      },
    });
    const validWebhookSig = sandbox.signSimulatedWebhook(webhookPayload);

    // Invalid webhook signature -> 401
    const badWebhookRes = await razorpayWebhookPost(
      new Request("http://localhost:3000/api/webhooks/razorpay", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-razorpay-signature": "invalid_signature",
        },
        body: webhookPayload,
      }),
    );
    expect(badWebhookRes.status).toBe(401);

    // First valid webhook delivery -> 200 & confirms booking
    const firstWebhookRes = await razorpayWebhookPost(
      new Request("http://localhost:3000/api/webhooks/razorpay", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-razorpay-signature": validWebhookSig,
          "x-razorpay-event-id": "evt_sbx_capture_001",
        },
        body: webhookPayload,
      }),
    );
    expect(firstWebhookRes.status).toBe(200);
    const firstJson = (await firstWebhookRes.json()) as {
      ok: boolean;
      idempotent: boolean;
    };
    expect(firstJson.ok).toBe(true);
    expect(firstJson.idempotent).toBe(false);

    // Duplicate webhook delivery -> 200 idempotent, no double soldCount or extra tickets
    const duplicateWebhookRes = await razorpayWebhookPost(
      new Request("http://localhost:3000/api/webhooks/razorpay", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-razorpay-signature": validWebhookSig,
          "x-razorpay-event-id": "evt_sbx_capture_001",
        },
        body: webhookPayload,
      }),
    );
    expect(duplicateWebhookRes.status).toBe(200);
    const dupJson = (await duplicateWebhookRes.json()) as {
      ok: boolean;
      idempotent: boolean;
    };
    expect(dupJson.ok).toBe(true);
    expect(dupJson.idempotent).toBe(true);

    const singleOpt = await prisma.listingOption.findUniqueOrThrow({
      where: { id: limitedOptionId },
    });
    expect(singleOpt.soldCount).toBe(2);

    const ticketCount = await prisma.ticket.count({
      where: { bookingId: order.bookingId },
    });
    expect(ticketCount).toBe(2);

    // Also verify payment.failed webhook releases inventory cleanly
    const failedOrder = await createPendingOrder(
      {
        listingId: publishedListingId,
        items: [{ optionId: limitedOptionId, quantity: 1 }],
        customerName: "Failure Webhook Buyer",
        customerPhone: "9822088888",
        customerEmail: "failhook@example.com",
        termsAccepted: true,
      },
      { db: prisma, paymentProvider: sandbox },
    );

    const failPayload = JSON.stringify({
      id: "evt_sbx_fail_002",
      event: "payment.failed",
      payload: {
        payment: {
          entity: {
            id: sandbox.generateSimulatedPaymentId(),
            order_id: failedOrder.gatewayOrderId,
            error_description: "UPI timeout",
          },
        },
      },
    });
    const failSig = sandbox.signSimulatedWebhook(failPayload);
    const failHookRes = await handleWebhookEvent(
      {
        rawBody: failPayload,
        signature: failSig,
        gateway: PaymentGateway.SANDBOX,
        eventIdHeader: "evt_sbx_fail_002",
      },
      { db: prisma, paymentProvider: sandbox },
    );
    expect(failHookRes.idempotent).toBe(false);

    const failedBooking = await prisma.booking.findUniqueOrThrow({
      where: { id: failedOrder.bookingId },
    });
    expect(failedBooking.status).toBe(BookingStatus.FAILED);
  });

  it("serves public listings/health APIs accurately without exposing drafts, inactive categories, or secrets", async () => {
    const healthRes = await healthGet();
    expect(healthRes.status).toBe(200);
    const healthJson = (await healthRes.json()) as {
      ok: boolean;
      database: string;
      paymentMode: string;
    };
    expect(healthJson.ok).toBe(true);
    expect(healthJson.database).toBe("connected");

    const listingsRes = await listingsGet(
      new Request("http://localhost:3000/api/listings?city=Pune"),
    );
    expect(listingsRes.status).toBe(200);
    const listingsText = await listingsRes.text();
    expect(listingsText).not.toContain("XXXXXX4821");
    expect(listingsText).not.toContain(draftListingSlug);
    expect(listingsText).not.toContain("hidden-stay-listing");

    const listingsJson = JSON.parse(listingsText) as {
      ok: boolean;
      categories: Array<{ slug: string }>;
      listings: Array<{
        slug: string;
        availabilityLabel: string;
        startingPricePaise: number | null;
      }>;
    };
    expect(listingsJson.ok).toBe(true);
    expect(listingsJson.categories.map((c) => c.slug)).toEqual(["events"]);

    const galaxia = listingsJson.listings.find(
      (l) => l.slug === publishedListingSlug,
    );
    const aurum = listingsJson.listings.find(
      (l) => l.slug === comingSoonListingSlug,
    );
    expect(galaxia?.availabilityLabel).toBe("Booking Open");
    // Early Bird (₹1,999) is sold out, so startingPricePaise reflects cheapest Open tier (₹2,499)
    expect(galaxia?.startingPricePaise).toBe(249900);
    expect(aurum?.availabilityLabel).toBe("Coming Soon");
    expect(aurum?.startingPricePaise).toBe(299900);

    // Draft listing returns 404 on detail endpoint
    const draftRes = await listingBySlugGet(
      new Request(`http://localhost:3000/api/listings/${draftListingSlug}`),
      { params: Promise.resolve({ slug: draftListingSlug }) },
    );
    expect(draftRes.status).toBe(404);

    // Coming Soon option cannot be purchased before saleStartAt
    await expect(
      createPendingOrder(
        {
          listingId: (await prisma.listing.findUniqueOrThrow({
            where: { slug: comingSoonListingSlug },
          })).id,
          items: [{ optionId: comingSoonOptionId, quantity: 1 }],
          customerName: "Early Buyer",
          customerPhone: "9822099999",
          customerEmail: "early@example.com",
          termsAccepted: true,
        },
        { db: prisma, paymentProvider: sandbox },
      ),
    ).rejects.toMatchObject({
      statusCode: 409,
      code: "SALE_NOT_STARTED",
    });

    // Sold Out option cannot be purchased
    await expect(
      createPendingOrder(
        {
          listingId: publishedListingId,
          items: [{ optionId: soldOutOptionId, quantity: 1 }],
          customerName: "Late Buyer",
          customerPhone: "9822099998",
          customerEmail: "late@example.com",
          termsAccepted: true,
        },
        { db: prisma, paymentProvider: sandbox },
      ),
    ).rejects.toMatchObject({
      statusCode: 409,
      code: "INSUFFICIENT_INVENTORY",
    });
  });

  it("enforces checkout rate limiting with 429 and Retry-After header", async () => {
    resetRateLimiter();
    let status = 200;
    let retryAfter: string | null = null;

    for (let i = 0; i < 21; i += 1) {
      const res = await checkoutOrderPost(
        new Request("http://localhost:3000/api/checkout/orders", {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "x-forwarded-for": "198.51.100.42",
          },
          body: JSON.stringify({}),
        }),
      );
      status = res.status;
      retryAfter = res.headers.get("retry-after");
    }

    expect(status).toBe(429);
    expect(retryAfter).not.toBeNull();
  });
});
