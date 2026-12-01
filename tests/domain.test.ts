import { describe, expect, it } from "vitest";
import { AdminRole, CommissionType, PaymentGateway } from "@/generated/prisma/enums";
import {
  ADMIN_SESSION_COOKIE,
  AuthError,
  hasPermission,
  hasRole,
  hashPassword,
  requirePermission,
  requireRole,
  signAdminSessionToken,
  verifyAdminSessionToken,
  verifyPassword,
} from "@/lib/auth";
import {
  getPaymentProvider,
  getPublicPaymentConfig,
  SandboxTestAdapter,
} from "@/lib/payments";
import {
  calculateCommissionBreakdown,
  calculateOrderTotals,
  formatInrFromPaise,
  PricingValidationError,
} from "@/lib/pricing";
import {
  createConfirmationAccessToken,
  generateBookingReference,
  generateTicketCode,
  hashAccessToken,
  signTicketToken,
  verifyAccessToken,
  verifyTicketToken,
} from "@/lib/qr-token";

describe("Pricing & Commission Engine", () => {
  it("calculates multi-tier integer paise totals, GST, fees, and discounts accurately", () => {
    const totals = calculateOrderTotals({
      items: [
        {
          optionId: "opt_single",
          optionName: "Single",
          unitPricePaise: 249900, // ₹2,499
          unitFeePaise: 9900, // ₹99
          taxRateBps: 1800, // 18%
          quantity: 2,
        },
        {
          optionId: "opt_couple",
          optionName: "Couple",
          unitPricePaise: 449900, // ₹4,499
          unitFeePaise: 14900, // ₹149
          taxRateBps: 1800, // 18%
          quantity: 1,
        },
      ],
      discountPaise: 50000, // ₹500
    });

    // Item 1 unit taxable: 249900 + 9900 = 259800 -> 18% = 46764
    expect(totals.items[0].unitTaxPaise).toBe(46764);
    // Item 2 unit taxable: 449900 + 14900 = 464800 -> 18% = 83664
    expect(totals.items[1].unitTaxPaise).toBe(83664);

    expect(totals.totalQuantity).toBe(3);
    expect(totals.subtotalPaise).toBe(249900 * 2 + 449900); // 949700
    expect(totals.feePaise).toBe(9900 * 2 + 14900); // 34700
    expect(totals.taxPaise).toBe(46764 * 2 + 83664); // 177192
    expect(totals.grossTotalPaise).toBe(949700 + 34700 + 177192); // 1161592
    expect(totals.discountPaise).toBe(50000);
    expect(totals.totalPaise).toBe(1111592);
  });

  it("rejects negative or non-integer paise inputs", () => {
    expect(() =>
      calculateOrderTotals({
        items: [
          {
            optionId: "opt_bad",
            optionName: "Bad Tier",
            unitPricePaise: 199.5,
            quantity: 1,
          },
        ],
      }),
    ).toThrow(PricingValidationError);

    expect(() => calculateOrderTotals({ items: [] })).toThrow(
      PricingValidationError,
    );
  });

  it("calculates 15% organizer commission, gateway fee, and net payable cleanly", () => {
    const breakdown = calculateCommissionBreakdown({
      subtotalPaise: 1000000, // ₹10,000
      feePaise: 30000, // ₹300 convenience fee
      taxPaise: 185400, // ₹1,854 GST
      discountPaise: 0,
      totalPaise: 1215400, // ₹12,154 collected
      ticketCount: 4,
      commissionType: CommissionType.PERCENTAGE,
      commissionValue: 1500, // 15%
      gatewayFeeBps: 200, // 2%
    });

    expect(breakdown.commissionRateBps).toBe(1500);
    expect(breakdown.commissionPaise).toBe(150000); // ₹1,500
    expect(breakdown.gatewayFeeEstPaise).toBe(24308); // 2% of 1215400
    expect(breakdown.platformFeeRetainedPaise).toBe(30000);
    expect(breakdown.organizerPayablePaise).toBe(
      1215400 - 150000 - 24308 - 30000,
    );
    expect(
      breakdown.organizerPayablePaise +
        breakdown.commissionPaise +
        breakdown.gatewayFeeEstPaise +
        breakdown.platformFeeRetainedPaise,
    ).toBe(1215400);
  });

  it("applies listing commission override and flat-per-ticket mode", () => {
    const overridden = calculateCommissionBreakdown({
      subtotalPaise: 200000,
      totalPaise: 200000,
      ticketCount: 2,
      commissionType: CommissionType.FLAT_PER_TICKET,
      commissionValue: 10000,
      listingCommissionOverrideBps: 1200,
      gatewayFeeBps: 200,
    });
    expect(overridden.effectiveCommissionType).toBe(CommissionType.PERCENTAGE);
    expect(overridden.commissionRateBps).toBe(1200);
    expect(overridden.commissionPaise).toBe(24000);

    const flat = calculateCommissionBreakdown({
      subtotalPaise: 200000,
      totalPaise: 200000,
      ticketCount: 3,
      commissionType: CommissionType.FLAT_PER_TICKET,
      commissionValue: 15000, // ₹150 per ticket
      gatewayFeeBps: 200,
    });
    expect(flat.effectiveCommissionType).toBe(CommissionType.FLAT_PER_TICKET);
    expect(flat.commissionPaise).toBe(45000);
  });

  it("formats INR values from integer paise using en-IN grouping", () => {
    expect(formatInrFromPaise(249900)).toBe("₹2,499");
    expect(formatInrFromPaise(249950)).toBe("₹2,499.50");
    expect(formatInrFromPaise(1249900)).toBe("₹12,499");
  });
});

describe("QR Ticket Signer & Opaque References", () => {
  it("signs and verifies valid opaque QR tokens with zero PII", () => {
    const ticketCode = generateTicketCode();
    const signed = signTicketToken({ ticketCode });

    expect(signed.token.startsWith(`FW1.${ticketCode}.`)).toBe(true);
    expect(signed.token).not.toContain("@");
    expect(signed.token).not.toContain(" ");

    const verified = verifyTicketToken(signed.token);
    expect(verified).toEqual({
      valid: true,
      ticketCode,
      nonce: signed.nonce,
    });
  });

  it("rejects tampered tokens, malformed tokens, and wrong signing secrets", () => {
    const signed = signTicketToken({
      ticketCode: "FWT-7K4M9P2Q",
      secret: "secret-a-012345678901234567890123456",
    });

    const parts = signed.token.split(".");
    const tamperedSig = `${parts[0]}.${parts[1]}.${parts[2]}.${parts[3].slice(0, -2)}ZZ`;
    expect(
      verifyTicketToken(tamperedSig, "secret-a-012345678901234567890123456")
        .valid,
    ).toBe(false);

    const tamperedCode = `${parts[0]}.FWT-OTHER999.${parts[2]}.${parts[3]}`;
    expect(
      verifyTicketToken(tamperedCode, "secret-a-012345678901234567890123456")
        .valid,
    ).toBe(false);

    expect(
      verifyTicketToken(signed.token, "secret-b-012345678901234567890123456")
        .valid,
    ).toBe(false);
    expect(verifyTicketToken("invalid.token").valid).toBe(false);
    expect(() => signTicketToken({ ticketCode: "user@example.com" })).toThrow();
  });

  it("generates unique booking references and constant-time confirmation access hashes", () => {
    const ref = generateBookingReference();
    expect(ref).toMatch(/^FW27-[A-Z2-9]{6}$/);

    const raw = createConfirmationAccessToken();
    const hash = hashAccessToken(raw);
    expect(verifyAccessToken(raw, hash)).toBe(true);
    expect(verifyAccessToken(`${raw}x`, hash)).toBe(false);
  });
});

describe("Payment Provider Abstraction (Sandbox & Public Config)", () => {
  it("creates sandbox orders, validates HMAC checkout & webhook signatures, and rejects tampering", async () => {
    const sandbox = new SandboxTestAdapter({
      secretKey: "sandbox-test-key-01234567890123456789",
    });

    const order = await sandbox.createOrder({
      amountPaise: 449900,
      receipt: "FW27-TEST01",
      notes: { listingSlug: "galaxia-midnight-gala-koregaon-park" },
    });

    expect(order.gateway).toBe(PaymentGateway.SANDBOX);
    expect(order.gatewayOrderId.startsWith("order_sbx_")).toBe(true);
    expect(order.amountPaise).toBe(449900);

    const paymentId = sandbox.generateSimulatedPaymentId();
    const validSig = sandbox.signSimulatedPayment(
      order.gatewayOrderId,
      paymentId,
    );

    expect(
      sandbox.verifyCheckoutSignature({
        gatewayOrderId: order.gatewayOrderId,
        gatewayPaymentId: paymentId,
        gatewaySignature: validSig,
      }),
    ).toBe(true);

    expect(
      sandbox.verifyCheckoutSignature({
        gatewayOrderId: order.gatewayOrderId,
        gatewayPaymentId: paymentId,
        gatewaySignature: "0".repeat(validSig.length),
      }),
    ).toBe(false);

    expect(
      sandbox.verifyCheckoutSignature({
        gatewayOrderId: `${order.gatewayOrderId}_tampered`,
        gatewayPaymentId: paymentId,
        gatewaySignature: validSig,
      }),
    ).toBe(false);

    const webhookBody = JSON.stringify({
      event: "payment.captured",
      order_id: order.gatewayOrderId,
      payment_id: paymentId,
    });
    const webhookSig = sandbox.signSimulatedWebhook(webhookBody);

    expect(
      sandbox.verifyWebhookSignature({
        rawBody: webhookBody,
        signatureHeader: webhookSig,
      }),
    ).toBe(true);

    expect(
      sandbox.verifyWebhookSignature({
        rawBody: `${webhookBody} `,
        signatureHeader: webhookSig,
      }),
    ).toBe(false);

    const refund = await sandbox.createRefund({
      gatewayPaymentId: paymentId,
      amountPaise: 449900,
      reason: "Test cancellation",
    });
    expect(refund.status).toBe("PROCESSED");
    expect(refund.gatewayRefundId.startsWith("rfnd_sbx_")).toBe(true);
  });

  it("exposes strictly public payment metadata without secret keys", () => {
    const provider = getPaymentProvider();
    expect(provider.gatewayName).toBe(PaymentGateway.SANDBOX);

    const publicCfg = getPublicPaymentConfig();
    expect(publicCfg).toEqual({
      mode: "sandbox",
      gateway: PaymentGateway.SANDBOX,
      keyId: null,
      currency: "INR",
    });
    expect(JSON.stringify(publicCfg)).not.toContain("Secret");
  });
});

describe("RBAC Auth & Scrypt Password Security", () => {
  it("hashes passwords with unique per-user scrypt salts and verifies properly", () => {
    const hashA = hashPassword("TestPassword!2027");
    const hashB = hashPassword("TestPassword!2027");

    expect(hashA).not.toBe(hashB);
    expect(hashA.startsWith("scrypt$")).toBe(true);
    expect(verifyPassword("TestPassword!2027", hashA)).toBe(true);
    expect(verifyPassword("WrongPassword1", hashA)).toBe(false);
    expect(verifyPassword("TestPassword!2027", "invalid-hash")).toBe(false);
  });

  it("signs and verifies JWT sessions and enforces RBAC across all 5 roles", async () => {
    const financeUser = {
      id: "usr_finance_1",
      email: "finance@funwindo.com",
      name: "Neha Gokhale",
      role: AdminRole.FINANCE,
    };

    const token = await signAdminSessionToken(financeUser);
    const verified = await verifyAdminSessionToken(token);
    expect(verified).toEqual(financeUser);
    expect(await verifyAdminSessionToken(`${token}tampered`)).toBeNull();

    const financeRequest = new Request("https://funwindo.com/api/admin/reports", {
      headers: {
        cookie: `${ADMIN_SESSION_COOKIE}=${encodeURIComponent(token)}`,
      },
    });

    const authedFinance = await requireRole(
      [AdminRole.SUPER_ADMIN, AdminRole.FINANCE],
      financeRequest,
    );
    expect(authedFinance.role).toBe(AdminRole.FINANCE);

    await expect(
      requirePermission("reports:commission", financeRequest),
    ).resolves.toMatchObject({ role: AdminRole.FINANCE });

    await expect(
      requirePermission("listings:manage", financeRequest),
    ).rejects.toMatchObject({
      name: "AuthError",
      statusCode: 403,
    } satisfies Partial<AuthError>);

    const unauthedRequest = new Request("https://funwindo.com/api/admin/reports");
    await expect(
      requireRole([AdminRole.SUPER_ADMIN], unauthedRequest),
    ).rejects.toMatchObject({
      name: "AuthError",
      statusCode: 401,
    } satisfies Partial<AuthError>);

    // Verify exact least-privilege permission boundaries for all 5 roles
    expect(hasPermission(AdminRole.SUPER_ADMIN, "users:manage")).toBe(true);
    expect(hasPermission(AdminRole.SUPER_ADMIN, "refunds:execute")).toBe(true);

    expect(hasPermission(AdminRole.EVENT_MANAGER, "listings:manage")).toBe(true);
    expect(hasPermission(AdminRole.EVENT_MANAGER, "tickets:manage")).toBe(true);
    expect(hasPermission(AdminRole.EVENT_MANAGER, "refunds:execute")).toBe(false);
    expect(hasPermission(AdminRole.EVENT_MANAGER, "organizers:bank_view")).toBe(false);

    expect(hasPermission(AdminRole.SUPPORT, "bookings:resend")).toBe(true);
    expect(hasPermission(AdminRole.SUPPORT, "tickets:revoke_reissue")).toBe(true);
    expect(hasPermission(AdminRole.SUPPORT, "tickets:manage")).toBe(false);
    expect(hasPermission(AdminRole.SUPPORT, "refunds:execute")).toBe(false);

    expect(hasPermission(AdminRole.FINANCE, "refunds:execute")).toBe(true);
    expect(hasPermission(AdminRole.FINANCE, "reports:commission")).toBe(true);
    expect(hasPermission(AdminRole.FINANCE, "organizers:bank_view")).toBe(true);
    expect(hasPermission(AdminRole.FINANCE, "checkin:scan")).toBe(false);

    expect(hasPermission(AdminRole.GATE_STAFF, "checkin:scan")).toBe(true);
    expect(hasPermission(AdminRole.GATE_STAFF, "bookings:view")).toBe(false);
    expect(hasPermission(AdminRole.GATE_STAFF, "reports:commission")).toBe(false);
    expect(hasRole(AdminRole.GATE_STAFF, [AdminRole.GATE_STAFF, AdminRole.SUPER_ADMIN])).toBe(true);
  });
});
