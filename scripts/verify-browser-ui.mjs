import { execFileSync, spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { chromium } from "playwright";
import { generatePrismaSchemaSql, syncPgliteDatabase } from "./db-sync-pglite.mjs";
import { PGlite } from "@electric-sql/pglite";

const PROJECT_ROOT = path.resolve(import.meta.dirname, "..");
const EDGE_PATH = "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe";
const SCREENSHOT_DIR = path.resolve(
  "C:/Users/lenovo/.gemini/antigravity/brain/32c7ea6f-f7c5-4a29-9d64-8888124a11be/scratch/funwindo-qa",
);
const PORT = 3199;
const BASE_URL = `http://127.0.0.1:${PORT}`;

function assert(cond, msg) {
  if (!cond) {
    throw new Error(`Assertion failed: ${msg}`);
  }
}

async function waitForServerReady(url, timeoutMs = 30_000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(`${url}/api/health`);
      if (res.ok) {
        return;
      }
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 300));
  }
  throw new Error(`Next.js server did not become ready within ${timeoutMs}ms`);
}

async function checkViewportLayout(page, label) {
  const metrics = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
    bodyTextLength: document.body.innerText.trim().length,
  }));
  if (metrics.scrollWidth > metrics.innerWidth) {
    throw new Error(
      `Horizontal overflow on ${label}: scrollWidth=${metrics.scrollWidth} > innerWidth=${metrics.innerWidth}`,
    );
  }
  if (metrics.bodyTextLength < 40) {
    throw new Error(`Blank/minimal render on ${label}`);
  }
}

async function main() {
  if (!fs.existsSync(EDGE_PATH)) {
    throw new Error(`Microsoft Edge not found at ${EDGE_PATH}`);
  }
  if (!fs.existsSync(path.join(PROJECT_ROOT, ".next"))) {
    throw new Error("Run `npm run build` before `verify-browser-ui.mjs`");
  }

  fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
  const tempDbDir = fs.mkdtempSync(path.join(os.tmpdir(), "funwindo-ui-qa-"));
  const dbUrl = `pglite://${tempDbDir.replace(/\\/g, "/")}`;
  console.log(`[ui-qa] Using isolated PGlite DB: ${dbUrl}`);

  const qaAdminPassword =
    process.env.SEED_ADMIN_PASSWORD?.trim() || "UiQa_Admin_Pass_2027!";

  const env = {
    ...process.env,
    DATABASE_URL: dbUrl,
    PAYMENT_MODE: "sandbox",
    EMAIL_MODE: "sandbox",
    WHATSAPP_MODE: "sandbox",
    AUTH_SECRET: "ui-qa-auth-secret-key-at-least-32-chars",
    QR_SIGNING_SECRET: "ui-qa-qr-secret-key-at-least-32-chars",
    SEED_ADMIN_PASSWORD: qaAdminPassword,
    NEXT_PUBLIC_SITE_URL: BASE_URL,
  };

  // Sync schema & seed isolated DB
  const schemaSql = generatePrismaSchemaSql("prisma/schema.prisma");
  const pglite = new PGlite(tempDbDir);
  await syncPgliteDatabase(pglite, schemaSql);
  await pglite.close();

  const tsxBin = path.join(PROJECT_ROOT, "node_modules", "tsx", "dist", "cli.mjs");
  execFileSync(process.execPath, [tsxBin, "prisma/seed.ts"], {
    cwd: PROJECT_ROOT,
    env,
    stdio: "inherit",
  });

  // Start production Next.js server
  const nextBin = path.join(PROJECT_ROOT, "node_modules", "next", "dist", "bin", "next");
  const serverProc = spawn(process.execPath, [nextBin, "start", "-p", String(PORT), "-H", "127.0.0.1"], {
    cwd: PROJECT_ROOT,
    env,
    stdio: ["ignore", "pipe", "pipe"],
  });

  let serverLogs = "";
  serverProc.stdout.on("data", (d) => {
    serverLogs += d.toString();
  });
  serverProc.stderr.on("data", (d) => {
    serverLogs += d.toString();
  });

  let browser;
  try {
    await waitForServerReady(BASE_URL);
    console.log(`[ui-qa] Server ready on ${BASE_URL}`);

    browser = await chromium.launch({
      executablePath: EDGE_PATH,
      headless: true,
    });

    const consoleErrors = [];
    const pageErrors = [];
    const serverErrors = [];
    let allowAuthProbe401 = false;

    const desktopCtx = await browser.newContext({
      viewport: { width: 1280, height: 800 },
    });
    const page = await desktopCtx.newPage();
    page.on("console", (msg) => {
      if (msg.type() === "error") {
        const text = msg.text();
        if (
          allowAuthProbe401 &&
          text.includes("status of 401 (Unauthorized)")
        ) {
          return;
        }
        consoleErrors.push(text);
      }
    });
    page.on("pageerror", (err) => {
      pageErrors.push(err.message);
    });
    page.on("response", (res) => {
      if (res.status() >= 500) {
        serverErrors.push(`${res.status()} ${res.url()}`);
      }
    });

    // 1. Desktop Homepage
    await page.goto(`${BASE_URL}/`, { waitUntil: "networkidle" });
    await checkViewportLayout(page, "Home (desktop)");
    await page.getByText("Celebrate New Year 2027 in Style!").waitFor();
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, "home-desktop.png"), fullPage: false });

    // 2. Desktop Listing (/new-year-pune) & Filter
    await page.goto(`${BASE_URL}/new-year-pune`, { waitUntil: "networkidle" });
    await checkViewportLayout(page, "/new-year-pune (desktop)");
    await page.getByText("Find Your New Year Party in Pune!").waitFor();

    // Find first open event link
    const listingsPayload = await (await fetch(`${BASE_URL}/api/listings`)).json();
    const openListing = listingsPayload.listings.find((l) => l.canPurchase);
    assert(openListing, "Expected at least one open seeded listing");

    // 3. Mobile checks (375x812) across Home, Listing, Event Details, Checkout
    const mobileCtx = await browser.newContext({
      viewport: { width: 375, height: 812 },
    });
    const mPage = await mobileCtx.newPage();
    mPage.on("console", (msg) => {
      if (msg.type() === "error") {
        consoleErrors.push(`[mobile] ${msg.text()}`);
      }
    });
    mPage.on("pageerror", (err) => {
      pageErrors.push(`[mobile] ${err.message}`);
    });
    mPage.on("response", (res) => {
      if (res.status() >= 500) {
        serverErrors.push(`[mobile] ${res.status()} ${res.url()}`);
      }
    });

    await mPage.goto(`${BASE_URL}/`, { waitUntil: "networkidle" });
    await checkViewportLayout(mPage, "Home (mobile 375px)");
    await mPage.screenshot({ path: path.join(SCREENSHOT_DIR, "home-mobile.png"), fullPage: false });

    await mPage.goto(`${BASE_URL}/new-year-pune`, { waitUntil: "networkidle" });
    await checkViewportLayout(mPage, "/new-year-pune (mobile 375px)");

    await mPage.goto(`${BASE_URL}/events/${openListing.slug}`, { waitUntil: "networkidle" });
    await checkViewportLayout(mPage, `/events/${openListing.slug} (mobile 375px)`);
    await mPage.screenshot({ path: path.join(SCREENSHOT_DIR, "event-mobile.png"), fullPage: false });

    // Select 1 ticket on mobile and proceed to checkout
    const incButtons = mPage.locator('button[aria-label^="Increase quantity for"]');
    await incButtons.first().click();
    await mPage.locator('button:has-text("Book Now"):visible').first().click();
    await mPage.waitForURL(/\/checkout/);
    await mPage.waitForLoadState("networkidle");
    await checkViewportLayout(mPage, "/checkout (mobile 375px)");
    await mPage.screenshot({ path: path.join(SCREENSHOT_DIR, "checkout-mobile.png"), fullPage: false });

    // Fill checkout form on desktop page (or mobile!) and complete simulated payment
    await mPage.locator('input[placeholder="e.g. Aarav Kulkarni"]').fill("Rohan Kulkarni");
    await mPage.locator('input[placeholder="98XXXXXXXX"]').fill("9822011223");
    await mPage.locator('input[placeholder="you@example.com"]').fill("rohan.qa@example.com");
    const termsCheckbox = mPage.locator('input[type="checkbox"]').last();
    await termsCheckbox.check();
    await mPage.locator('button[type="submit"]:has-text("Proceed to Pay")').click();

    // Sandbox gateway modal appears
    const simSuccessBtn = mPage.locator('button:has-text("Simulate Verified Success")');
    await simSuccessBtn.waitFor({ timeout: 10_000 });
    await simSuccessBtn.click();

    await mPage.waitForURL(/\/booking-confirmation\//, { timeout: 15_000 });
    await mPage.waitForLoadState("networkidle");
    await mPage.getByText("Booking Confirmed").waitFor({ timeout: 10_000 });
    await checkViewportLayout(mPage, "/booking-confirmation (mobile 375px)");

    // Extract booking reference + check QR image loaded + PDF endpoint 200
    const confirmUrl = new URL(mPage.url());
    const bookingRef = confirmUrl.pathname.split("/").pop();
    const token = confirmUrl.searchParams.get("token");
    assert(bookingRef && token, "Missing bookingReference or token in confirmation URL");

    const qrLoaded = await mPage.evaluate(() => {
      const imgs = Array.from(document.querySelectorAll("img"));
      return imgs.some((img) => img.src.startsWith("data:image/png;base64,") && img.complete && img.naturalWidth > 0);
    });
    assert(qrLoaded, "Expected QR code image to render with naturalWidth > 0 on confirmation page");

    const pdfCheck = await fetch(
      `${BASE_URL}/api/bookings/${encodeURIComponent(bookingRef)}/pdf?token=${encodeURIComponent(token)}`,
    );
    assert(pdfCheck.status === 200, `Expected PDF 200, got ${pdfCheck.status}`);
    assert(pdfCheck.headers.get("content-type") === "application/pdf", "Expected application/pdf");

    // Capture desktop confirmation screenshot too
    await page.goto(mPage.url(), { waitUntil: "networkidle" });
    await page.getByText("Booking Confirmed").waitFor();
    await checkViewportLayout(page, "/booking-confirmation (desktop)");
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, "confirmation-desktop.png"), fullPage: false });

    // 4. Policy & About pages check
    await page.goto(`${BASE_URL}/about`, { waitUntil: "networkidle" });
    await checkViewportLayout(page, "/about (desktop)");
    await page.goto(`${BASE_URL}/policies/refund`, { waitUntil: "networkidle" });
    await checkViewportLayout(page, "/policies/refund (desktop)");

    // 5. Admin Login -> Dashboard -> Gate Check-In -> Manual Lookup & Check-In
    allowAuthProbe401 = true;
    await page.goto(`${BASE_URL}/admin/login`, { waitUntil: "networkidle" });
    await checkViewportLayout(page, "/admin/login (desktop)");
    await page.locator('input[placeholder="name@funwindo.com"]').fill("superadmin@funwindo.com");
    await page.locator('input[placeholder="Enter your password"]').fill(qaAdminPassword);
    await page.locator('button[type="submit"]').click();
    await page.waitForURL(`${BASE_URL}/admin`, { timeout: 10_000 });
    allowAuthProbe401 = false;
    await page.waitForLoadState("networkidle");
    await page.getByText("Gross GMV").waitFor({ timeout: 10_000 });
    await checkViewportLayout(page, "/admin (desktop)");
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, "admin-dashboard.png"), fullPage: false });

    // Navigate to Gate Check-In and verify manual lookup + pass admission
    await page.goto(`${BASE_URL}/admin/checkin`, { waitUntil: "networkidle" });
    await checkViewportLayout(page, "/admin/checkin (desktop)");
    await page.locator('input[aria-label="Booking reference"]').fill(bookingRef);
    await page.locator('button:has-text("Lookup")').click();
    await page.locator('button:has-text("Check In Pass")').first().waitFor({ timeout: 10_000 });
    await page.locator('button:has-text("Check In Pass")').first().click();
    await page.getByText("VALID PASS — ADMITTED").waitFor({ timeout: 10_000 });
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, "admin-checkin.png"), fullPage: false });

    // Check remaining Admin tabs render cleanly without 500s or crashes
    for (const adminRoute of [
      "/admin/categories",
      "/admin/listings",
      "/admin/organizers",
      "/admin/bookings",
      "/admin/payments",
      "/admin/reports",
      "/admin/settings",
      "/admin/users",
      "/admin/audit-logs",
    ]) {
      await page.goto(`${BASE_URL}${adminRoute}`, { waitUntil: "networkidle" });
      await checkViewportLayout(page, `${adminRoute} (desktop)`);
    }

    assert(consoleErrors.length === 0, `Console errors detected:\n${consoleErrors.join("\n")}`);
    assert(pageErrors.length === 0, `Page errors detected:\n${pageErrors.join("\n")}`);
    assert(serverErrors.length === 0, `5xx responses detected:\n${serverErrors.join("\n")}`);

    console.log("[ui-qa] ALL BROWSER CHECKS PASSED SUCCESSFULLY!");
    console.log(`[ui-qa] Screenshots saved in: ${SCREENSHOT_DIR}`);
  } finally {
    if (browser) {
      await browser.close().catch(() => {});
    }
    serverProc.kill("SIGTERM");
    await new Promise((r) => setTimeout(r, 500));
    if (!serverProc.killed) {
      serverProc.kill("SIGKILL");
    }
    try {
      fs.rmSync(tempDbDir, { recursive: true, force: true });
    } catch {
      // ignore cleanup lock on Windows
    }
  }
}

main().catch((err) => {
  console.error("[ui-qa] FAILED:", err);
  process.exit(1);
});
