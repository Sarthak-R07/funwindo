import type { PrismaClient } from "@/generated/prisma/client";
import {
  BookingStatus,
  NotificationChannel,
  NotificationStatus,
} from "@/generated/prisma/enums";
import { getEnv } from "../env";
import { formatInrFromPaise } from "../pricing";
import prisma from "../prisma";
import { getEmailProvider } from "./email";
import type { NotificationSendResult } from "./types";
import {
  buildWhatsAppFallbackUrl,
  getWhatsAppProvider,
  normalizeIndianPhoneE164Digits,
} from "./whatsapp";

export * from "./types";
export {
  getEmailProvider,
  ResendEmailProvider,
  SandboxEmailProvider,
  SmtpRelayEmailProvider,
} from "./email";
export {
  buildWhatsAppFallbackUrl,
  getWhatsAppProvider,
  MetaCloudWhatsAppProvider,
  normalizeIndianPhoneE164Digits,
  SandboxManualFallbackWhatsAppProvider,
} from "./whatsapp";

export interface SendBookingNotificationsInput {
  bookingId: string;
  accessToken?: string;
  templateKey?: string;
  db?: PrismaClient;
}

export interface BookingNotificationDispatchResult {
  bookingId: string;
  bookingReference: string;
  email: NotificationSendResult;
  whatsapp: NotificationSendResult;
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function formatEventDateIst(date: Date | null): string {
  if (!date) {
    return "See confirmation pass for schedule";
  }
  return new Intl.DateTimeFormat("en-IN", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Kolkata",
  }).format(date);
}

/**
 * Safely dispatches booking confirmation notifications via Email and WhatsApp
 * adapters and records NotificationLog rows without ever throwing or rolling
 * back a verified booking confirmation.
 */
export async function sendBookingConfirmationNotifications(
  input: SendBookingNotificationsInput,
): Promise<BookingNotificationDispatchResult | null> {
  const db = input.db ?? prisma;
  const templateKey = input.templateKey ?? "BOOKING_CONFIRMATION";

  try {
    const booking = await db.booking.findUnique({
      where: { id: input.bookingId },
      include: {
        listing: {
          select: {
            title: true,
            venueName: true,
            locality: true,
            city: true,
            startAt: true,
          },
        },
        items: {
          select: {
            optionNameSnapshot: true,
            quantity: true,
          },
        },
        tickets: {
          select: {
            ticketCode: true,
          },
        },
      },
    });

    if (!booking || booking.status !== BookingStatus.CONFIRMED) {
      return null;
    }

    const env = getEnv();
    const baseUrl = env.siteUrl.replace(/\/+$/, "");
    const confirmationUrl = input.accessToken
      ? `${baseUrl}/booking-confirmation/${encodeURIComponent(booking.bookingReference)}?token=${encodeURIComponent(input.accessToken)}`
      : `${baseUrl}/booking-confirmation/${encodeURIComponent(booking.bookingReference)}`;

    const ticketCount = booking.tickets.length;
    const itemSummary = booking.items
      .map((item) => `${item.quantity}x ${item.optionNameSnapshot}`)
      .join(", ");
    const formattedTotal = formatInrFromPaise(booking.totalPaise);
    const formattedDate = formatEventDateIst(booking.listing.startAt);
    const venueLine = booking.listing.locality
      ? `${booking.listing.venueName}, ${booking.listing.locality}, ${booking.listing.city}`
      : `${booking.listing.venueName}, ${booking.listing.city}`;

    const emailSubject = `FunWindo Booking Confirmed: ${booking.listing.title} (${booking.bookingReference})`;
    const emailText = [
      `Hi ${booking.customerName},`,
      "",
      `Your FunWindo booking ${booking.bookingReference} is confirmed!`,
      `Event: ${booking.listing.title}`,
      `Date & Time: ${formattedDate} IST`,
      `Venue: ${venueLine}`,
      `Passes: ${itemSummary} (${ticketCount} QR ${ticketCount === 1 ? "pass" : "passes"})`,
      `Amount Paid: ${formattedTotal}`,
      "",
      `View your verified QR passes & PDF download:`,
      confirmationUrl,
      "",
      `Need help? WhatsApp +${env.whatsappSupportNumber}`,
    ].join("\n");

    const emailHtml = [
      `<div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;color:#0F172A;">`,
      `<div style="background:#090F24;color:#F8FAFC;padding:20px 24px;border-radius:12px 12px 0 0;">`,
      `<h1 style="margin:0;font-size:20px;color:#E2B74B;">FunWindo.com</h1>`,
      `<p style="margin:4px 0 0;font-size:13px;color:#CBD5E1;">Booking Confirmed — ${escapeHtml(booking.bookingReference)}</p>`,
      `</div>`,
      `<div style="border:1px solid #E2E8F0;border-top:none;padding:24px;border-radius:0 0 12px 12px;">`,
      `<p>Hi ${escapeHtml(booking.customerName)},</p>`,
      `<p>Your digital QR ${ticketCount === 1 ? "pass is" : "passes are"} ready for <strong>${escapeHtml(booking.listing.title)}</strong>.</p>`,
      `<p><strong>Date:</strong> ${escapeHtml(formattedDate)} IST<br/>`,
      `<strong>Venue:</strong> ${escapeHtml(venueLine)}<br/>`,
      `<strong>Passes:</strong> ${escapeHtml(itemSummary)}<br/>`,
      `<strong>Total Paid:</strong> ${escapeHtml(formattedTotal)}</p>`,
      `<p style="margin:24px 0;"><a href="${escapeHtml(confirmationUrl)}" style="background:#F97316;color:#FFFFFF;text-decoration:none;padding:12px 20px;border-radius:8px;font-weight:bold;display:inline-block;">Open QR Passes &amp; PDF</a></p>`,
      `<p style="font-size:12px;color:#64748B;">Please carry an original Government Photo ID along with your FunWindo QR pass for venue entry.</p>`,
      `</div></div>`,
    ].join("");

    let emailResult: NotificationSendResult;
    try {
      emailResult = await getEmailProvider().send({
        to: booking.customerEmail,
        subject: emailSubject,
        html: emailHtml,
        text: emailText,
      });
    } catch (error) {
      emailResult = {
        status: NotificationStatus.FAILED,
        providerRef: null,
        errorMessage:
          error instanceof Error ? error.message : "Email dispatch exception",
      };
    }

    await db.notificationLog.create({
      data: {
        bookingId: booking.id,
        channel: NotificationChannel.EMAIL,
        recipient: booking.customerEmail,
        templateKey,
        status: emailResult.status,
        providerRef: emailResult.providerRef ?? null,
        errorMessage: emailResult.errorMessage ?? null,
      },
    });

    const whatsappText = [
      `FunWindo Booking Confirmed (${booking.bookingReference})`,
      `Event: ${booking.listing.title}`,
      `Date: ${formattedDate} IST`,
      `Passes: ${itemSummary}`,
      `QR & PDF Passes: ${confirmationUrl}`,
    ].join("\n");

    let whatsappResult: NotificationSendResult;
    if (!booking.customerOptInWhatsApp) {
      const phoneDigits = normalizeIndianPhoneE164Digits(booking.customerPhone);
      whatsappResult = {
        status: NotificationStatus.MANUAL_FALLBACK,
        providerRef: null,
        errorMessage: "Customer did not opt in to WhatsApp updates",
        fallbackUrl: buildWhatsAppFallbackUrl(phoneDigits, whatsappText),
      };
    } else {
      try {
        whatsappResult = await getWhatsAppProvider().send({
          toPhone: booking.customerPhone,
          templateKey,
          messageText: whatsappText,
          confirmationUrl,
          bookingReference: booking.bookingReference,
          listingTitle: booking.listing.title,
          ticketCount,
        });
      } catch (error) {
        whatsappResult = {
          status: NotificationStatus.FAILED,
          providerRef: null,
          errorMessage:
            error instanceof Error
              ? error.message
              : "WhatsApp dispatch exception",
        };
      }
    }

    await db.notificationLog.create({
      data: {
        bookingId: booking.id,
        channel: NotificationChannel.WHATSAPP,
        recipient: booking.customerPhone,
        templateKey,
        status: whatsappResult.status,
        providerRef: whatsappResult.providerRef ?? null,
        errorMessage: whatsappResult.errorMessage ?? null,
      },
    });

    return {
      bookingId: booking.id,
      bookingReference: booking.bookingReference,
      email: emailResult,
      whatsapp: whatsappResult,
    };
  } catch (error) {
    console.error(
      `[funwindo/notifications] Failed to process notifications for booking ${input.bookingId}:`,
      error,
    );
    return null;
  }
}
