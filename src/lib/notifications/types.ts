import type { NotificationStatus } from "@/generated/prisma/enums";

export interface SendEmailInput {
  to: string;
  subject: string;
  html: string;
  text: string;
  replyTo?: string;
  tags?: Record<string, string>;
}

export interface SendWhatsAppInput {
  toPhone: string;
  templateKey: string;
  messageText: string;
  confirmationUrl: string;
  bookingReference: string;
  listingTitle: string;
  ticketCount: number;
}

export interface NotificationSendResult {
  status: NotificationStatus;
  providerRef?: string | null;
  errorMessage?: string | null;
  fallbackUrl?: string;
}

export interface EmailProvider {
  readonly name: string;
  send(input: SendEmailInput): Promise<NotificationSendResult>;
}

export interface WhatsAppProvider {
  readonly name: string;
  send(input: SendWhatsAppInput): Promise<NotificationSendResult>;
}
