import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import QRCode from "qrcode";
import type { PrismaClient } from "@/generated/prisma/client";
import { BookingStatus, TicketStatus } from "@/generated/prisma/enums";
import { BookingServiceError } from "./booking-service";
import { getEnv } from "./env";
import prisma from "./prisma";

export interface TicketPdfRenderItem {
  ticketCode: string;
  signedToken: string;
  entitlementCount: number;
  status: TicketStatus;
  optionName: string;
  validityNote?: string | null;
}

export interface TicketPdfRenderData {
  bookingReference: string;
  customerName: string;
  totalPaise: number;
  confirmedAt: Date | null;
  listing: {
    title: string;
    subtitle?: string | null;
    venueName: string;
    locality?: string | null;
    city: string;
    fullAddress: string;
    startAt: Date | null;
    endAt: Date | null;
    rules?: unknown;
  };
  organizer: {
    brandName: string;
    contactPhone: string;
    contactEmail: string;
  };
  tickets: TicketPdfRenderItem[];
}

const NAVY = rgb(0.035, 0.059, 0.141); // #090F24
const ORANGE = rgb(0.976, 0.451, 0.086); // #F97316
const GOLD = rgb(0.886, 0.718, 0.294); // #E2B74B
const SLATE_900 = rgb(0.059, 0.09, 0.165);
const SLATE_600 = rgb(0.278, 0.333, 0.412);
const SLATE_400 = rgb(0.58, 0.639, 0.722);
const BORDER_LIGHT = rgb(0.886, 0.91, 0.941);
const SURFACE_SOFT = rgb(0.973, 0.98, 0.988);
const WHITE = rgb(1, 1, 1);
const EMERALD = rgb(0.02, 0.588, 0.412);

/**
 * Normalizes arbitrary Unicode text for pdf-lib StandardFonts WinAnsi encoding.
 * Crucially replaces INR rupee symbol (`₹`) with `INR ` because WinAnsi cannot
 * encode U+20B9 and throws during pdfDoc.save().
 */
export function toWinAnsiSafe(input: string): string {
  return input
    .replaceAll("₹", "INR ")
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, "-")
    .replace(/\u2022/g, "*")
    .replace(/[\r\n\t]+/g, " ")
    .replace(/[^\x20-\x7E\xA0-\xFF]/g, "")
    .replace(/\s{2,}/g, " ")
    .trim();
}

export function formatPdfInrFromPaise(paise: number): string {
  if (!Number.isFinite(paise)) {
    return "INR 0";
  }
  const rounded = Math.round(paise);
  const rupees = rounded / 100;
  const hasDecimals = rounded % 100 !== 0;
  const formattedNumber = new Intl.NumberFormat("en-IN", {
    minimumFractionDigits: hasDecimals ? 2 : 0,
    maximumFractionDigits: hasDecimals ? 2 : 0,
  }).format(rupees);
  return `INR ${formattedNumber}`;
}

function formatIstDateTime(date: Date | null): string {
  if (!date) {
    return "Schedule announced on pass";
  }
  const formatted = new Intl.DateTimeFormat("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
    timeZone: "Asia/Kolkata",
  }).format(date);
  return toWinAnsiSafe(`${formatted} IST`);
}

function wrapTextLines(
  text: string,
  font: PDFFont,
  fontSize: number,
  maxWidth: number,
  maxLines = 4,
): string[] {
  const safe = toWinAnsiSafe(text);
  if (!safe) {
    return [];
  }
  const words = safe.split(" ");
  const lines: string[] = [];
  let current = "";

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (font.widthOfTextAtSize(candidate, fontSize) <= maxWidth) {
      current = candidate;
    } else {
      if (current) {
        lines.push(current);
        current = word;
      } else {
        // Hard-split oversized token
        let chunk = word;
        while (
          chunk.length > 1 &&
          font.widthOfTextAtSize(chunk, fontSize) > maxWidth
        ) {
          chunk = chunk.slice(0, -1);
        }
        lines.push(chunk);
        current = word.slice(chunk.length);
      }
      if (lines.length >= maxLines) {
        break;
      }
    }
  }

  if (current && lines.length < maxLines) {
    lines.push(current);
  }

  if (lines.length === maxLines && words.length > 0) {
    const lastIdx = lines.length - 1;
    let last = lines[lastIdx];
    while (
      last.length > 3 &&
      font.widthOfTextAtSize(`${last}...`, fontSize) > maxWidth
    ) {
      last = last.slice(0, -1);
    }
    if (
      lines.join(" ").length < safe.length &&
      !last.endsWith("...")
    ) {
      lines[lastIdx] = `${last}...`;
    }
  }

  return lines;
}

function drawWrappedText(
  page: PDFPage,
  lines: string[],
  x: number,
  startY: number,
  lineHeight: number,
  font: PDFFont,
  size: number,
  color = SLATE_900,
): number {
  let y = startY;
  for (const line of lines) {
    page.drawText(line, { x, y, size, font, color });
    y -= lineHeight;
  }
  return y;
}

function parseRulesList(rawRules: unknown): string[] {
  const defaults = [
    "Carry a valid original Government Photo ID along with this QR pass.",
    "Single-entry opaque QR pass; duplicate scans at the gate are automatically rejected.",
  ];
  if (!Array.isArray(rawRules)) {
    return defaults;
  }
  const parsed = rawRules
    .filter((item): item is string => typeof item === "string" && item.trim().length > 0)
    .map((item) => toWinAnsiSafe(item))
    .filter(Boolean)
    .slice(0, 4);
  return parsed.length > 0 ? parsed : defaults;
}

/**
 * Renders a multi-page (1 ticket per A4 page) FunWindo E-Ticket PDF Buffer.
 * QR codes encode ONLY the opaque signed ticket token (zero PII).
 */
export async function renderBookingTicketsPdf(
  data: TicketPdfRenderData,
): Promise<Buffer> {
  if (!data.tickets || data.tickets.length === 0) {
    throw new BookingServiceError(
      409,
      "NO_ISSUED_TICKETS",
      "No valid passes are available to download for this booking",
    );
  }

  const env = getEnv();
  const pdfDoc = await PDFDocument.create();
  pdfDoc.setTitle(toWinAnsiSafe(`FunWindo E-Tickets - ${data.bookingReference}`));
  pdfDoc.setAuthor("FunWindo.com");
  pdfDoc.setSubject(toWinAnsiSafe(data.listing.title));

  const fontRegular = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

  const pageWidth = 595.28;
  const pageHeight = 841.89;
  const margin = 40;
  const contentWidth = pageWidth - margin * 2;
  const venueLine = data.listing.locality
    ? `${data.listing.venueName}, ${data.listing.locality}, ${data.listing.city}`
    : `${data.listing.venueName}, ${data.listing.city}`;
  const rules = parseRulesList(data.listing.rules);

  for (let i = 0; i < data.tickets.length; i += 1) {
    const ticket = data.tickets[i];
    const page = pdfDoc.addPage([pageWidth, pageHeight]);

    // 1. Header Banner (Midnight Navy + Sunset Orange bottom bar)
    const headerHeight = 88;
    page.drawRectangle({
      x: 0,
      y: pageHeight - headerHeight,
      width: pageWidth,
      height: headerHeight,
      color: NAVY,
    });
    page.drawRectangle({
      x: 0,
      y: pageHeight - headerHeight - 4,
      width: pageWidth,
      height: 4,
      color: ORANGE,
    });

    page.drawText("FUNWINDO.COM", {
      x: margin,
      y: pageHeight - 38,
      size: 20,
      font: fontBold,
      color: GOLD,
    });
    page.drawText("Luxury Is Finding You.", {
      x: margin,
      y: pageHeight - 58,
      size: 10,
      font: fontRegular,
      color: WHITE,
    });

    const refLabel = toWinAnsiSafe(`BOOKING REF: ${data.bookingReference}`);
    const refWidth = fontBold.widthOfTextAtSize(refLabel, 11);
    page.drawText("OFFICIAL DIGITAL E-TICKET", {
      x: pageWidth - margin - fontBold.widthOfTextAtSize("OFFICIAL DIGITAL E-TICKET", 9),
      y: pageHeight - 34,
      size: 9,
      font: fontBold,
      color: ORANGE,
    });
    page.drawText(refLabel, {
      x: pageWidth - margin - refWidth,
      y: pageHeight - 54,
      size: 11,
      font: fontBold,
      color: WHITE,
    });

    // 2. Event Details Block
    let cursorY = pageHeight - 120;
    const titleLines = wrapTextLines(
      data.listing.title,
      fontBold,
      18,
      contentWidth,
      2,
    );
    cursorY = drawWrappedText(
      page,
      titleLines,
      margin,
      cursorY,
      22,
      fontBold,
      18,
      SLATE_900,
    );

    if (data.listing.subtitle) {
      const subLines = wrapTextLines(
        data.listing.subtitle,
        fontRegular,
        10.5,
        contentWidth,
        2,
      );
      cursorY = drawWrappedText(
        page,
        subLines,
        margin,
        cursorY - 2,
        14,
        fontRegular,
        10.5,
        SLATE_600,
      );
    }

    cursorY -= 12;

    // Event schedule & venue card
    const eventBoxTop = cursorY;
    const eventBoxHeight = 96;
    page.drawRectangle({
      x: margin,
      y: eventBoxTop - eventBoxHeight,
      width: contentWidth,
      height: eventBoxHeight,
      color: SURFACE_SOFT,
      borderColor: BORDER_LIGHT,
      borderWidth: 1,
    });

    const startText = formatIstDateTime(data.listing.startAt);
    const endText = data.listing.endAt
      ? ` to ${formatIstDateTime(data.listing.endAt)}`
      : "";
    page.drawText("DATE & TIME", {
      x: margin + 14,
      y: eventBoxTop - 20,
      size: 8.5,
      font: fontBold,
      color: ORANGE,
    });
    page.drawText(toWinAnsiSafe(`${startText}${endText}`), {
      x: margin + 14,
      y: eventBoxTop - 34,
      size: 10.5,
      font: fontBold,
      color: SLATE_900,
    });

    page.drawText("VENUE & ADDRESS", {
      x: margin + 14,
      y: eventBoxTop - 54,
      size: 8.5,
      font: fontBold,
      color: ORANGE,
    });
    const addrLines = wrapTextLines(
      `${venueLine} - ${data.listing.fullAddress}`,
      fontRegular,
      9.5,
      contentWidth - 28,
      2,
    );
    drawWrappedText(
      page,
      addrLines,
      margin + 14,
      eventBoxTop - 68,
      12.5,
      fontRegular,
      9.5,
      SLATE_600,
    );

    cursorY = eventBoxTop - eventBoxHeight - 18;

    // 3. Pass Entitlement & QR Code Card
    const passBoxHeight = 250;
    const passBoxBottom = cursorY - passBoxHeight;
    page.drawRectangle({
      x: margin,
      y: passBoxBottom,
      width: contentWidth,
      height: passBoxHeight,
      color: WHITE,
      borderColor: NAVY,
      borderWidth: 1.5,
    });

    // Left side: Ticket metadata
    const leftX = margin + 18;
    const leftWidth = contentWidth - 220;

    page.drawText(
      toWinAnsiSafe(`PASS ${i + 1} OF ${data.tickets.length}`),
      {
        x: leftX,
        y: cursorY - 24,
        size: 9,
        font: fontBold,
        color: ORANGE,
      },
    );

    const tierLines = wrapTextLines(
      ticket.optionName,
      fontBold,
      16,
      leftWidth,
      2,
    );
    let leftY = drawWrappedText(
      page,
      tierLines,
      leftX,
      cursorY - 46,
      19,
      fontBold,
      16,
      NAVY,
    );

    const admitText =
      ticket.entitlementCount === 1
        ? "Admits 1 Guest"
        : `Admits ${ticket.entitlementCount} Guests`;
    page.drawText(toWinAnsiSafe(admitText), {
      x: leftX,
      y: leftY - 6,
      size: 12,
      font: fontBold,
      color: SLATE_900,
    });
    leftY -= 28;

    page.drawText("TICKET CODE", {
      x: leftX,
      y: leftY,
      size: 8.5,
      font: fontBold,
      color: SLATE_400,
    });
    page.drawText(toWinAnsiSafe(ticket.ticketCode), {
      x: leftX,
      y: leftY - 15,
      size: 13,
      font: fontBold,
      color: SLATE_900,
    });
    leftY -= 38;

    const statusLabel =
      ticket.status === TicketStatus.CHECKED_IN
        ? "STATUS: CHECKED IN"
        : "STATUS: VALID PASS";
    page.drawText(statusLabel, {
      x: leftX,
      y: leftY,
      size: 9.5,
      font: fontBold,
      color: ticket.status === TicketStatus.CHECKED_IN ? ORANGE : EMERALD,
    });
    leftY -= 20;

    if (ticket.validityNote) {
      const noteLines = wrapTextLines(
        ticket.validityNote,
        fontRegular,
        9,
        leftWidth,
        2,
      );
      drawWrappedText(
        page,
        noteLines,
        leftX,
        leftY,
        12,
        fontRegular,
        9,
        SLATE_600,
      );
    }

    // Right side: Crisp PNG QR Code (ONLY opaque signedToken, zero PII)
    const qrBuffer = await QRCode.toBuffer(ticket.signedToken, {
      type: "png",
      width: 280,
      margin: 1,
      errorCorrectionLevel: "M",
      color: {
        dark: "#090F24",
        light: "#FFFFFF",
      },
    });
    const qrImage = await pdfDoc.embedPng(qrBuffer);
    const qrSize = 164;
    const qrX = pageWidth - margin - qrSize - 18;
    const qrY = passBoxBottom + 52;

    page.drawRectangle({
      x: qrX - 6,
      y: qrY - 6,
      width: qrSize + 12,
      height: qrSize + 12,
      borderColor: BORDER_LIGHT,
      borderWidth: 1,
      color: WHITE,
    });
    page.drawImage(qrImage, {
      x: qrX,
      y: qrY,
      width: qrSize,
      height: qrSize,
    });

    const scanCaption = "SCAN AT VENUE ENTRY";
    page.drawText(scanCaption, {
      x: qrX + (qrSize - fontBold.widthOfTextAtSize(scanCaption, 8.5)) / 2,
      y: passBoxBottom + 28,
      size: 8.5,
      font: fontBold,
      color: NAVY,
    });
    const codeCaption = toWinAnsiSafe(ticket.ticketCode);
    page.drawText(codeCaption, {
      x: qrX + (qrSize - fontRegular.widthOfTextAtSize(codeCaption, 8.5)) / 2,
      y: passBoxBottom + 15,
      size: 8.5,
      font: fontRegular,
      color: SLATE_600,
    });

    cursorY = passBoxBottom - 18;

    // 4. Booking Holder & Payment Summary
    const summaryHeight = 56;
    page.drawRectangle({
      x: margin,
      y: cursorY - summaryHeight,
      width: contentWidth,
      height: summaryHeight,
      color: SURFACE_SOFT,
      borderColor: BORDER_LIGHT,
      borderWidth: 1,
    });

    page.drawText("BOOKED BY", {
      x: margin + 14,
      y: cursorY - 18,
      size: 8,
      font: fontBold,
      color: SLATE_400,
    });
    page.drawText(toWinAnsiSafe(data.customerName), {
      x: margin + 14,
      y: cursorY - 34,
      size: 11,
      font: fontBold,
      color: SLATE_900,
    });

    const paidText = formatPdfInrFromPaise(data.totalPaise);
    page.drawText("ORDER TOTAL PAID", {
      x: margin + 240,
      y: cursorY - 18,
      size: 8,
      font: fontBold,
      color: SLATE_400,
    });
    page.drawText(toWinAnsiSafe(paidText), {
      x: margin + 240,
      y: cursorY - 34,
      size: 11,
      font: fontBold,
      color: SLATE_900,
    });

    page.drawText("CONFIRMED AT", {
      x: margin + 370,
      y: cursorY - 18,
      size: 8,
      font: fontBold,
      color: SLATE_400,
    });
    page.drawText(formatIstDateTime(data.confirmedAt), {
      x: margin + 370,
      y: cursorY - 34,
      size: 9.5,
      font: fontRegular,
      color: SLATE_900,
    });

    cursorY -= summaryHeight + 20;

    // 5. Entry Rules
    page.drawText("ENTRY INSTRUCTIONS & VENUE RULES", {
      x: margin,
      y: cursorY,
      size: 9.5,
      font: fontBold,
      color: NAVY,
    });
    cursorY -= 15;

    for (const rule of rules) {
      const ruleLines = wrapTextLines(
        `- ${rule}`,
        fontRegular,
        9,
        contentWidth,
        2,
      );
      cursorY = drawWrappedText(
        page,
        ruleLines,
        margin,
        cursorY,
        12,
        fontRegular,
        9,
        SLATE_600,
      );
      cursorY -= 2;
    }

    // 6. Organizer & FunWindo Support Footer
    page.drawLine({
      start: { x: margin, y: 74 },
      end: { x: pageWidth - margin, y: 74 },
      thickness: 1,
      color: BORDER_LIGHT,
    });

    page.drawText(
      toWinAnsiSafe(
        `Organizer Support: ${data.organizer.brandName} | ${data.organizer.contactPhone} | ${data.organizer.contactEmail}`,
      ),
      {
        x: margin,
        y: 56,
        size: 8.5,
        font: fontRegular,
        color: SLATE_600,
      },
    );
    page.drawText(
      toWinAnsiSafe(
        `FunWindo Helpdesk: WhatsApp +${env.whatsappSupportNumber} | Verified Pass ${data.bookingReference}`,
      ),
      {
        x: margin,
        y: 41,
        size: 8.5,
        font: fontRegular,
        color: SLATE_400,
      },
    );
  }

  const pdfBytes = await pdfDoc.save();
  return Buffer.from(pdfBytes);
}

/**
 * Loads a confirmed booking and renders its multi-ticket PDF pass buffer.
 */
export async function generateBookingTicketsPdf(input: {
  bookingId?: string;
  bookingReference?: string;
  db?: PrismaClient;
}): Promise<Buffer> {
  const db = input.db ?? prisma;
  if (!input.bookingId && !input.bookingReference) {
    throw new BookingServiceError(
      400,
      "MISSING_BOOKING_IDENTIFIER",
      "bookingId or bookingReference is required",
    );
  }

  const booking = await db.booking.findUnique({
    where: input.bookingId
      ? { id: input.bookingId }
      : { bookingReference: input.bookingReference!.trim().toUpperCase() },
    include: {
      listing: {
        select: {
          title: true,
          subtitle: true,
          venueName: true,
          locality: true,
          city: true,
          fullAddress: true,
          startAt: true,
          endAt: true,
          rules: true,
        },
      },
      organizer: {
        select: {
          brandName: true,
          contactPhone: true,
          contactEmail: true,
        },
      },
      tickets: {
        where: {
          status: { in: [TicketStatus.ISSUED, TicketStatus.CHECKED_IN] },
        },
        orderBy: { createdAt: "asc" },
        include: {
          option: {
            select: {
              name: true,
              validityNote: true,
            },
          },
          bookingItem: {
            select: {
              optionNameSnapshot: true,
            },
          },
        },
      },
    },
  });

  if (!booking) {
    throw new BookingServiceError(404, "BOOKING_NOT_FOUND", "Booking not found");
  }

  if (booking.status !== BookingStatus.CONFIRMED) {
    throw new BookingServiceError(
      409,
      "BOOKING_NOT_CONFIRMED",
      "PDF passes are available only for confirmed bookings",
    );
  }

  return renderBookingTicketsPdf({
    bookingReference: booking.bookingReference,
    customerName: booking.customerName,
    totalPaise: booking.totalPaise,
    confirmedAt: booking.confirmedAt,
    listing: booking.listing,
    organizer: booking.organizer,
    tickets: booking.tickets.map((t) => ({
      ticketCode: t.ticketCode,
      signedToken: t.signedToken,
      entitlementCount: t.entitlementCount,
      status: t.status,
      optionName: t.bookingItem.optionNameSnapshot || t.option.name,
      validityNote: t.option.validityNote,
    })),
  });
}
