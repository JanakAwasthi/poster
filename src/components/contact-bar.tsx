"use client";

import { Globe, MessageCircle, Phone } from "lucide-react";

import { logInteraction } from "@/lib/actions/interactions";

type Props = {
  posterId: string;
  phone: string | null;
  whatsapp: string | null;
  url: string | null;
};

/**
 * Contact row: tap-to-call, WhatsApp chat, or the notice's own link. Each
 * tap records an interaction for the creator's analytics (fire-and-forget);
 * the navigation itself is a plain anchor so it works without JavaScript
 * state and survives double taps.
 */
export function ContactBar({ posterId, phone, whatsapp, url }: Props) {
  if (!phone && !whatsapp && !url) return null;

  const telHref = phone ? `tel:${phone.replace(/[^\d+]/g, "")}` : null;
  const waHref = whatsapp
    ? /wa\.me|https?:/i.test(whatsapp)
      ? whatsapp
      : `https://wa.me/${whatsapp.replace(/\D/g, "")}`
    : null;

  const linkBtn =
    "btn btn-ghost !min-h-10 !px-4 !text-sm no-underline";

  return (
    <div className="flex flex-wrap items-center gap-2 border-t border-line pt-4">
      {telHref ? (
        <a
          href={telHref}
          className={linkBtn}
          onClick={() => void logInteraction(posterId, "call")}
        >
          <Phone className="h-4 w-4" aria-hidden />
          Call
        </a>
      ) : null}
      {waHref ? (
        <a
          href={waHref}
          target="_blank"
          rel="noopener noreferrer"
          className={linkBtn}
          onClick={() => void logInteraction(posterId, "whatsapp")}
        >
          <MessageCircle className="h-4 w-4" aria-hidden />
          WhatsApp
        </a>
      ) : null}
      {url ? (
        <a
          href={url}
          target="_blank"
          rel="noopener noreferrer"
          className={linkBtn}
          onClick={() => void logInteraction(posterId, "contact_reveal")}
        >
          <Globe className="h-4 w-4" aria-hidden />
          Visit link
        </a>
      ) : null}
    </div>
  );
}
