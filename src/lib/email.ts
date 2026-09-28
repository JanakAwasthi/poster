import { Resend } from "resend";

import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Thin email layer over Resend.
 *
 * Delivery rules:
 *   - no RESEND_API_KEY         → log-only, never throws (actions keep working)
 *   - development + fallback    → every mail is re-routed to EMAIL_FALLBACK_TO
 *                                 so seed/fake recipients never get attempted
 *   - development, no fallback  → log-only (protects sender reputation)
 *   - production                → sent as addressed
 *
 * sendEmail never throws: a failed email must not fail the server action
 * that triggered it.
 */

export type EmailInput = {
  to: string;
  subject: string;
  text: string;
  html?: string;
};

export type EmailResult = {
  status: "sent" | "fallback" | "skipped";
  reason?: string;
};

const FROM = process.env.EMAIL_FROM || "Poster <onboarding@resend.com>";

function line(prefix: string, message: string) {
  console.info(`[email:${prefix}] ${message}`);
}

/** Escape interpolated user content before it enters an HTML body. */
function esc(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

/** Board-styled HTML shell shared by every outgoing email. */
export function brandHtml(opts: {
  heading: string;
  body: string;
  cta?: { href: string; label: string };
}) {
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000";
  const cta = opts.cta
    ? `<p style="margin:24px 0 0"><a href="${siteUrl}${esc(opts.cta.href)}" ` +
      `style="display:inline-block;background:#14161a;color:#ffb020;padding:12px 20px;` +
      `font-weight:700;text-decoration:none;letter-spacing:1px">${esc(opts.cta.label)}</a></p>`
    : "";

  return (
    `<!DOCTYPE html><html><body style="margin:0;background:#e9eaec;padding:24px;` +
    `font-family:Arial,Helvetica,sans-serif;color:#1b1d20">` +
    `<div style="max-width:560px;margin:0 auto;background:#f6f6f4;border:1px solid #d7d8db">` +
    `<div style="background:#14161a;padding:16px 24px">` +
    `<span style="color:#ffb020;font-weight:700;letter-spacing:4px">POSTER</span></div>` +
    `<div style="padding:28px 24px">` +
    `<h1 style="margin:0 0 14px;font-size:22px;line-height:1.25">${esc(opts.heading)}</h1>` +
    `<p style="margin:0 0 12px;line-height:1.6;font-size:15px">${esc(opts.body)}</p>` +
    cta +
    `</div>` +
    `<div style="border-top:1px solid #d7d8db;padding:14px 24px;color:#7a7d82;font-size:12px">` +
    `Poster · notices for Nepal</div>` +
    `</div></body></html>`
  );
}

/** The auth email for a user id, or null when it cannot be resolved. */
export async function emailForUser(userId: string): Promise<string | null> {
  try {
    const { data, error } = await createAdminClient().auth.admin.getUserById(
      userId,
    );
    if (error) {
      console.error("[email] getUserById failed:", error.message);
      return null;
    }
    return data.user?.email ?? null;
  } catch (error) {
    console.error("[email] getUserById threw:", error);
    return null;
  }
}

export async function sendEmail(input: EmailInput): Promise<EmailResult> {
  const apiKey = process.env.RESEND_API_KEY;
  const dev = process.env.NODE_ENV !== "production";
  const fallbackTo = process.env.EMAIL_FALLBACK_TO?.trim() || null;

  if (!apiKey) {
    line(
      "skipped",
      `no RESEND_API_KEY — to=${input.to} subject="${input.subject}"`,
    );
    return { status: "skipped", reason: "no_api_key" };
  }

  let to = input.to;
  let status: EmailResult["status"] = "sent";

  if (dev) {
    if (!fallbackTo) {
      line(
        "skipped",
        `dev without EMAIL_FALLBACK_TO — to=${input.to} subject="${input.subject}"`,
      );
      return { status: "skipped", reason: "dev_no_fallback" };
    }
    if (fallbackTo.toLowerCase() !== input.to.toLowerCase()) {
      line("fallback", `dev reroute ${input.to} → ${fallbackTo}`);
      to = fallbackTo;
      status = "fallback";
    }
  }

  try {
    const resend = new Resend(apiKey);
    const { error } = await resend.emails.send({
      from: FROM,
      to,
      subject: input.subject,
      text: input.text,
      ...(input.html ? { html: input.html } : {}),
    });
    if (error) {
      console.error("[email] resend error:", error.name, error.message);
      return { status: "skipped", reason: error.message };
    }
    line(status, `to=${to} subject="${input.subject}"`);
    return { status };
  } catch (error) {
    console.error("[email] send threw:", error);
    return { status: "skipped", reason: "exception" };
  }
}
