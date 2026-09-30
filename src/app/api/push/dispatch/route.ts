import { NextResponse } from "next/server";

import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

/**
 * Push dispatch (spec 48, D11). A Supabase Database Webhook on
 * `notifications` INSERT POSTs the new row here; the endpoint looks up the
 * recipient's Expo push tokens and sends through the Expo push API.
 *
 * Trust model:
 * - The shared secret lives in server-side env only (PUSH_WEBHOOK_SECRET on
 *   Vercel + the Supabase webhook config) - never in the Android bundle.
 *   The Supabase dashboard sends it as `Authorization: Bearer <secret>`;
 *   a custom `x-push-secret` header is accepted too.
 * - Tokens are read with the service role (this is a server route, like the
 *   admin-client delete the web conversation action already uses).
 * - Tickets reporting `DeviceNotRegistered` have their token row deleted,
 *   so dead devices prune themselves.
 * - No notification tap routing happens here - the push `data` carries the
 *   raw notification fields and the app maps them to a route with the same
 *   rules its in-app list uses.
 */

const PUSH_COPY: Record<string, (actor: string) => string> = {
  like: (a) => `${a} liked your notice`,
  comment: (a) => `${a} commented on your notice`,
  reply: (a) => `${a} replied to your comment`,
  save: (a) => `${a} saved your notice`,
  follow: (a) => `${a} started following you`,
  message: (a) => `${a} sent you a message`,
  poster_approved: () => "Your notice was approved and is live",
  poster_rejected: () => "Your notice was rejected",
  poster_suspended: () => "Your notice was suspended",
  moderation_hidden: () => "A moderator hid your notice",
  moderation_restored: () => "Your notice is visible again",
  moderation_removed: () => "A moderator removed your notice",
  expiring_soon: () => "Your notice expires soon",
  expired: () => "Your notice has expired",
  badge_awarded: () => "You earned a badge",
  report_resolved: () => "Your report has been reviewed",
  application_update: () => "Your community application was updated",
};

type WebhookBody = {
  type?: string;
  record?: {
    user_id?: string;
    type?: string;
    entity_type?: string | null;
    entity_id?: string | null;
    actor_id?: string | null;
    data?: { poster_id?: string | null } | null;
  };
};

const EXPO_PUSH_URL = "https://exp.host/--/api/v2/push/send";
const EXPO_CHUNK = 100;

export async function POST(req: Request) {
  const secret = process.env.PUSH_WEBHOOK_SECRET;
  const pushHeader = req.headers.get("x-push-secret");
  const authHeader = req.headers.get("authorization");
  const bearer =
    authHeader && /^Bearer\s+/i.test(authHeader)
      ? authHeader.replace(/^Bearer\s+/i, "")
      : null;
  if (!secret || (pushHeader !== secret && bearer !== secret)) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  let body: WebhookBody | null = null;
  try {
    body = (await req.json()) as WebhookBody | null;
  } catch {
    return NextResponse.json({ error: "invalid_json" }, { status: 400 });
  }

  const record = body?.record;
  if (body?.type !== "INSERT" || !record?.user_id || !record.type) {
    return NextResponse.json({ error: "invalid_body" }, { status: 400 });
  }

  const admin = createAdminClient();

  // The sentence needs the actor's name; the webhook record only carries the
  // id. One fetch, "Someone" when the actor is gone (parity with the list).
  let actor = "Someone";
  if (record.actor_id) {
    const { data: profile } = await admin
      .from("profiles")
      .select("full_name, username")
      .eq("id", record.actor_id)
      .maybeSingle();
    actor =
      (profile?.full_name as string | undefined)?.trim() ||
      (profile?.username as string | undefined) ||
      "Someone";
  }

  const sentence = PUSH_COPY[record.type]?.(actor);
  if (!sentence) {
    // Unknown future notification type - nothing to push yet.
    return NextResponse.json({ ok: true, skipped: "unknown_type" });
  }

  const { data: tokens } = await admin
    .from("push_tokens")
    .select("id, token")
    .eq("user_id", record.user_id);

  if (!tokens || tokens.length === 0) {
    return NextResponse.json({ ok: true, skipped: "no_tokens" });
  }

  const data = {
    type: record.type,
    entity_type: record.entity_type ?? null,
    entity_id: record.entity_id ?? null,
    actor_id: record.actor_id ?? null,
    // Comment-shaped triggers put the poster id in data; Android extras
    // are flat strings, so the app's tap routing can land on the sheet
    // without a second read.
    poster_id:
      typeof record.data?.poster_id === "string" && record.data.poster_id
        ? record.data.poster_id
        : null,
  };

  let invalidTokenIds: string[] = [];
  for (let start = 0; start < tokens.length; start += EXPO_CHUNK) {
    const chunk = tokens.slice(start, start + EXPO_CHUNK);
    try {
      const response = await fetch(EXPO_PUSH_URL, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          ...(process.env.EXPO_ACCESS_TOKEN
            ? { authorization: `Bearer ${process.env.EXPO_ACCESS_TOKEN}` }
            : {}),
        },
        body: JSON.stringify(
          chunk.map((row) => ({
            to: row.token,
            title: "Poster",
            body: sentence,
            data,
            sound: "default",
          })),
        ),
      });
      const payload = (await response.json()) as {
        data?: { status?: string; details?: { error?: string } }[];
      };
      const dead = (payload.data ?? [])
        .map((ticket, index) =>
          ticket.status === "error" &&
          ticket.details?.error === "DeviceNotRegistered"
            ? chunk[index]?.id
            : null,
        )
        .filter((id): id is string => Boolean(id));
      invalidTokenIds = [...invalidTokenIds, ...dead];
    } catch {
      // Push is best-effort: a network failure here loses this notification
      // rather than erroring the webhook (which would retry duplicates).
    }
  }

  if (invalidTokenIds.length > 0) {
    await admin.from("push_tokens").delete().in("id", invalidTokenIds);
  }

  return NextResponse.json({
    ok: true,
    sent: tokens.length - invalidTokenIds.length,
    removed: invalidTokenIds.length,
  });
}
