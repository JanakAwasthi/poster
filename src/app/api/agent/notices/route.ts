import { timingSafeEqual } from "crypto";

import { NextResponse } from "next/server";
import { z } from "zod";

import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

/**
 * Agent API — used by the Hermes Wire bot (and other trusted automation) to
 * publish notices without a browser session.
 *
 * Auth: `Authorization: Bearer $AGENT_API_KEY` (server-only env var; compare
 * in constant time). The insert runs as the service role, which the publish
 * guard trusts, acting on behalf of the dedicated bot profile
 * `AGENT_USER_ID`. An app-level daily cap replaces the DB rate limit that
 * service-role callers bypass.
 */
const agentNoticeSchema = z.object({
  title: z
    .string()
    .trim()
    .min(5, "Give your notice a title of at least 5 characters.")
    .max(120, "Titles are capped at 120 characters."),
  description: z
    .string()
    .trim()
    .max(4000, "Keep the description under 4000 characters.")
    .optional(),
  /** Category slug (e.g. "community") or category UUID. */
  category: z.string().trim().min(1, "Pick a category."),
  city: z.string().trim().max(60).optional(),
  municipality: z.string().trim().max(60).optional(),
  area: z.string().trim().max(60).optional(),
  locationLabel: z.string().trim().max(200).optional(),
  contactUrl: z.string().trim().max(300).optional(),
  visibility: z.enum(["public", "unlisted"]).optional(),
  expiresInDays: z.number().int().min(1).max(365).optional(),
});

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** How many agent notices may be published per UTC day. */
const DAILY_CAP = 30;

function authorized(req: Request): boolean {
  const expected = process.env.AGENT_API_KEY;
  if (!expected) return false;
  const header = req.headers.get("authorization") ?? "";
  const token = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
  if (!token) return false;
  const a = Buffer.from(token, "utf8");
  const b = Buffer.from(expected, "utf8");
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function POST(req: Request) {
  if (!authorized(req)) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  const agentUserId = process.env.AGENT_USER_ID;
  if (!agentUserId) {
    return NextResponse.json({ error: "not_configured" }, { status: 503 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "invalid_json" }, { status: 400 });
  }

  const parsed = agentNoticeSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "invalid_body", message: parsed.error.issues[0]?.message ?? "invalid" },
      { status: 400 },
    );
  }
  const v = parsed.data;
  const admin = createAdminClient();

  // Resolve slug-or-uuid to a category id up front so an unknown category is
  // a clean 404 instead of a foreign-key error.
  let categoryQuery = admin.from("categories").select("id").limit(1);
  categoryQuery = UUID_RE.test(v.category)
    ? categoryQuery.eq("id", v.category)
    : categoryQuery.eq("slug", v.category);
  const { data: category, error: categoryError } = await categoryQuery.single();
  if (categoryError || !category) {
    return NextResponse.json(
      { error: "unknown_category", message: `No category matches "${v.category}".` },
      { status: 404 },
    );
  }

  // App-level daily cap (the DB rate limiter passes service-role callers).
  const dayStart = new Date();
  dayStart.setUTCHours(0, 0, 0, 0);
  const { count, error: countError } = await admin
    .from("posters")
    .select("id", { count: "exact", head: true })
    .eq("creator_id", agentUserId)
    .gte("published_at", dayStart.toISOString());
  if (countError) {
    return NextResponse.json({ error: "error" }, { status: 500 });
  }
  if ((count ?? 0) >= DAILY_CAP) {
    return NextResponse.json(
      { error: "rate_limited", message: `Daily cap of ${DAILY_CAP} agent notices reached.` },
      { status: 429 },
    );
  }

  const now = new Date().toISOString();
  const { data, error } = await admin
    .from("posters")
    .insert({
      creator_id: agentUserId,
      title: v.title,
      description: v.description ?? "",
      category_id: category.id,
      image_path: null,
      image_width: null,
      image_height: null,
      lat: null,
      lng: null,
      location_label: v.locationLabel || null,
      location_privacy: "area",
      city: v.city || null,
      municipality: v.municipality || null,
      area: v.area || null,
      contact_phone: null,
      contact_whatsapp: null,
      contact_url: v.contactUrl || null,
      visibility: v.visibility ?? "public",
      expires_at: v.expiresInDays
        ? new Date(Date.now() + v.expiresInDays * 86_400_000).toISOString()
        : null,
      status: "active",
      published_at: now,
    })
    .select("id")
    .single();

  if (error) {
    if (error.code === "23503") {
      return NextResponse.json({ error: "unknown_category" }, { status: 404 });
    }
    return NextResponse.json({ error: "error", message: error.message }, { status: 500 });
  }

  return NextResponse.json(
    { id: data.id, url: `/poster/${data.id}` },
    { status: 201 },
  );
}
