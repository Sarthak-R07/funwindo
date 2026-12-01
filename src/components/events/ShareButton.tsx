"use client";

import { useEffect, useState } from "react";
import { Check, Copy, MessageCircle, Share2 } from "lucide-react";
import { trackFunnelEvent } from "@/lib/analytics-client";
import {
  buildWhatsAppShareUrl,
  getCanonicalEventUrl,
} from "@/lib/catalog-types";

export interface ShareButtonProps {
  slug: string;
  title: string;
  venueName?: string;
  locality?: string | null;
  listingId?: string;
  variant?: "compact" | "full";
  tone?: "light" | "dark";
}

export function ShareButton({
  slug,
  title,
  venueName,
  locality,
  listingId,
  variant = "compact",
  tone = "light",
}: ShareButtonProps) {
  const [origin, setOrigin] = useState<string | undefined>(undefined);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (typeof window !== "undefined" && window.location?.origin) {
      setOrigin(window.location.origin);
    }
  }, []);

  const canonicalUrl = getCanonicalEventUrl(slug, origin);
  const locationParts = [venueName, locality].filter(Boolean).join(", ");
  const shareMessage = locationParts
    ? `${title} (${locationParts} · 31 Dec 2026) on FunWindo — view details & passes: ${canonicalUrl}`
    : `${title} on FunWindo — view details & passes: ${canonicalUrl}`;

  const whatsappShareUrl = buildWhatsAppShareUrl(shareMessage);

  const handleWhatsAppShare = () => {
    trackFunnelEvent("whatsapp_click", {
      listingId: listingId ?? null,
      payload: { context: "event_share", slug },
    });
    trackFunnelEvent("share_click", {
      listingId: listingId ?? null,
      payload: { channel: "whatsapp", slug },
    });
  };

  const handleCopyOrNativeShare = async () => {
    if (
      variant === "full" &&
      typeof navigator !== "undefined" &&
      typeof navigator.share === "function"
    ) {
      try {
        await navigator.share({
          title,
          text: shareMessage,
          url: canonicalUrl,
        });
        trackFunnelEvent("share_click", {
          listingId: listingId ?? null,
          payload: { channel: "native_share", slug },
        });
        return;
      } catch {
        // User cancelled or native share unsupported; fall back to clipboard copy
      }
    }

    try {
      await navigator.clipboard.writeText(canonicalUrl);
      setCopied(true);
      trackFunnelEvent("share_click", {
        listingId: listingId ?? null,
        payload: { channel: "copy_link", slug },
      });
      setTimeout(() => setCopied(false), 2200);
    } catch {
      // Clipboard restricted
    }
  };

  const secondaryButtonClass =
    tone === "dark"
      ? "border-white/20 bg-white/10 text-white hover:bg-white/20"
      : "border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100";

  if (variant === "full") {
    return (
      <div className="flex flex-wrap items-center gap-2">
        <a
          href={whatsappShareUrl}
          target="_blank"
          rel="noopener noreferrer"
          onClick={handleWhatsAppShare}
          className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-emerald-700"
        >
          <MessageCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Share on WhatsApp</span>
        </a>
        <button
          type="button"
          onClick={handleCopyOrNativeShare}
          className={`inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border px-4 py-2 text-sm font-semibold transition ${secondaryButtonClass}`}
        >
          {copied ? (
            <>
              <Check className="h-4 w-4 shrink-0 text-emerald-500" aria-hidden="true" />
              <span>Link Copied</span>
            </>
          ) : (
            <>
              <Share2 className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Copy Link</span>
            </>
          )}
        </button>
      </div>
    );
  }

  return (
    <div className="inline-flex items-center gap-1.5">
      <a
        href={whatsappShareUrl}
        target="_blank"
        rel="noopener noreferrer"
        onClick={handleWhatsAppShare}
        aria-label={`Share ${title} on WhatsApp`}
        title="Share on WhatsApp"
        className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-emerald-200 bg-emerald-50 text-emerald-700 transition hover:bg-emerald-100"
      >
        <MessageCircle className="h-4 w-4" aria-hidden="true" />
      </a>
      <button
        type="button"
        onClick={handleCopyOrNativeShare}
        aria-label={copied ? `Copied link for ${title}` : `Copy link for ${title}`}
        title={copied ? "Copied!" : "Copy event link"}
        className={`inline-flex h-11 w-11 items-center justify-center rounded-xl border transition ${secondaryButtonClass}`}
      >
        {copied ? (
          <Check className="h-4 w-4 text-emerald-600" aria-hidden="true" />
        ) : (
          <Copy className="h-4 w-4" aria-hidden="true" />
        )}
      </button>
    </div>
  );
}
