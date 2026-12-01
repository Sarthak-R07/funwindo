"use client";

import { MessageCircle } from "lucide-react";
import { trackFunnelEvent } from "@/lib/analytics-client";
import { buildWhatsAppSupportUrl } from "@/lib/catalog-types";

export interface WhatsAppSupportButtonProps {
  label?: string;
  message?: string;
  context?: string;
  className?: string;
}

export function WhatsAppSupportButton({
  label = "Chat on WhatsApp",
  message = "Hi FunWindo team, I need assistance with Pune New Year 2027 bookings.",
  context = "support_cta",
  className = "",
}: WhatsAppSupportButtonProps) {
  const url = buildWhatsAppSupportUrl(message);

  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      onClick={() =>
        trackFunnelEvent("whatsapp_click", {
          payload: { context },
        })
      }
      className={
        className ||
        "inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-emerald-700"
      }
    >
      <MessageCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
      <span>{label}</span>
    </a>
  );
}
