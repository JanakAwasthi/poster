import { NextResponse, type NextRequest } from "next/server";

import { createAdminClient } from "@/lib/supabase/admin";
import { createServerSupabase } from "@/lib/supabase/server";

const BUCKETS = new Set(["posters", "avatars", "evidence"]);
const SAFE_PATH = /^[A-Za-z0-9][A-Za-z0-9._\-/]{0,511}$/;

function deny(status: number): NextResponse {
  return new NextResponse(null, { status });
}

/**
 * Renders private storage objects (ARCHITECTURE.md section 7):
 *
 *   - avatars: referenced from public profiles and feeds — readable by anyone.
 *   - posters: an active poster's image is readable when the poster itself is
 *     (public, or unlisted = link access, and the path is unguessable).
 * Otherwise only the creator or staff. Note next/image fetches this route
 *     without the viewer's cookies, so visibility is decided from the row, not
 *     from RLS alone; identity checks use the cookie client when needed.
 *   - evidence: staff only.
 *
 * Successful checks stream the object's bytes. This used to redirect (307) to
 * a 5-minute signed URL, but next/image's optimizer fetches this route
 * internally and does not follow redirects — it saw an empty body and failed
 * every poster image with a 400.
 */
export async function GET(request: NextRequest): Promise<NextResponse> {
  const bucket = request.nextUrl.searchParams.get("bucket") ?? "";
  const path = request.nextUrl.searchParams.get("path") ?? "";
  if (!BUCKETS.has(bucket) || !SAFE_PATH.test(path) || path.includes("..")) {
    return deny(400);
  }

  if (bucket === "posters") {
    const admin = createAdminClient();
    const columns = "creator_id, status, visibility";
    const cover = await admin
      .from("posters")
      .select(columns)
      .eq("image_path", path)
      .limit(1)
      .maybeSingle();
    const gallery = cover.data
      ? null
      : await admin
          .from("posters")
          .select(columns)
          .contains("image_paths", [path])
          .limit(1)
          .maybeSingle();
    const poster = cover.data ?? gallery?.data;
    if (!poster) return deny(404);

    const openToReaders =
      poster.status === "active" &&
      (poster.visibility === "public" || poster.visibility === "unlisted");
    if (!openToReaders) {
      const supabase = await createServerSupabase();
      const {
        data: { user },
      } = await supabase.auth.getUser();
      const isOwner = user?.id === poster.creator_id;
      if (!isOwner) {
        if (!user) return deny(403);
        const { data: profile } = await supabase
          .from("profiles")
          .select("role")
          .eq("id", user.id)
          .maybeSingle();
        if (profile?.role !== "moderator" && profile?.role !== "admin") {
          return deny(403);
        }
      }
    }
  } else if (bucket === "evidence") {
    const supabase = await createServerSupabase();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return deny(401);
    const { data: profile } = await supabase
      .from("profiles")
      .select("role")
      .eq("id", user.id)
      .maybeSingle();
    if (profile?.role !== "moderator" && profile?.role !== "admin") {
      return deny(403);
    }
  }

  const { data: signed, error } = await createAdminClient()
    .storage.from(bucket)
    .createSignedUrl(path, 300);
  if (error || !signed) return deny(404);

  const upstream = await fetch(signed.signedUrl);
  if (!upstream.ok || !upstream.body) return deny(404);

  return new NextResponse(upstream.body, {
    status: 200,
    headers: {
      "Content-Type":
        upstream.headers.get("Content-Type") ?? "application/octet-stream",
      // Signed URLs live 5 minutes; cache no longer than that.
      "Cache-Control": "private, max-age=120",
      "Referrer-Policy": "no-referrer",
    },
  });
}
