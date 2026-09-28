// Probe: upload + image delivery guarantees (SETUP_CHECKLIST storage section).
//   node scripts/probe-upload.mjs       (dev server running)
// Covers /api/upload (auth, bucket rules, magic bytes, size) and
// /api/image (path validation, bucket guards, signed redirect, RBAC).
// Cleans up every object it creates; never prints secrets.
import { readFileSync } from "node:fs";

const env = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
const get = (k) => env.match(new RegExp(`^${k}=(.+)$`, "m"))[1].trim();
const URL_BASE = get("NEXT_PUBLIC_SUPABASE_URL");
const ANON = get("NEXT_PUBLIC_SUPABASE_ANON_KEY");
const SERVICE = get("SUPABASE_SERVICE_ROLE_KEY");
const PROJECT_REF = "kfokiknqvntivfyzunwk";
const BASE = get("NEXT_PUBLIC_SITE_URL");

let failed = false;
function check(ok, label, note = "") {
  if (!ok) failed = true;
  console.log(`${ok ? "PASS" : "FAIL"}  ${label}${note ? `  [${note}]` : ""}`);
}

async function login(email) {
  const res = await fetch(`${URL_BASE}/auth/v1/token?grant_type=password`, {
    method: "POST",
    headers: { "content-type": "application/json", apikey: ANON },
    body: JSON.stringify({ email, password: "PosterDemo!2026" }),
  });
  if (!res.ok) throw new Error(`password grant ${res.status}: ${await res.text()}`);
  return await res.json();
}

const sitaSession = await login("sita.shrestha@example.com");
const adminSession = await login("notices@poster.example.com");
const sitaCookie = `sb-${PROJECT_REF}-auth-token=${JSON.stringify(sitaSession)}`;
const adminCookie = `sb-${PROJECT_REF}-auth-token=${JSON.stringify(adminSession)}`;

// PNG signature + filler: /api/upload only validates the first 8 bytes, and
// storage/CDN serve the raw bytes back — no decoding happens anywhere.
const PNG_BYTES = new Uint8Array(64);
PNG_BYTES.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const uploads = [];

async function upload(bucket, bytes, mime, filename, cookie) {
  const form = new FormData();
  form.set("bucket", bucket);
  form.set("file", new File([bytes], filename, { type: mime }));
  const res = await fetch(`${BASE}/api/upload`, {
    method: "POST",
    headers: cookie ? { cookie } : {},
    body: form,
  });
  const body = await res.json().catch(() => ({}));
  if (res.status === 201 && body.path) uploads.push({ bucket, path: body.path });
  return { res, body };
}

async function image(path, bucket, cookie) {
  const params = new URLSearchParams({ bucket, path });
  return fetch(`${BASE}/api/image?${params}`, {
    redirect: "manual",
    headers: cookie ? { cookie } : {},
  });
}

try {
  // -------------------------------------------------------------------------
  // 1. Authenticated user uploads a magic-valid PNG to avatars -> 201
  // -------------------------------------------------------------------------
  let avatarPath = null;
  {
    const { res, body } = await upload(
      "avatars",
      PNG_BYTES,
      "image/png",
      "probe.png",
      sitaCookie,
    );
    check(res.status === 201 && typeof body.path === "string", "Upload to avatars succeeds", `status=${res.status}`);
    avatarPath = body.path ?? null;
  }

  // -------------------------------------------------------------------------
  // 2. /api/image serves avatars to anyone (no cookie) -> 307 -> 200 bytes
  // -------------------------------------------------------------------------
  if (avatarPath) {
    const res = await image(avatarPath, "avatars");
    const location = res.headers.get("location");
    let followed = null;
    if (res.status === 307 && location) {
      followed = await fetch(location, { redirect: "follow" });
    }
    check(
      res.status === 307 && followed?.status === 200 &&
        (followed.headers.get("content-type") ?? "").includes("image/png"),
      "Avatar image readable without cookies (307 -> 200)",
      `redirect=${res.status} fetch=${followed?.status} ct=${followed?.headers.get("content-type")}`,
    );
  }

  // -------------------------------------------------------------------------
  // 3. Poster upload works, but /api/image 404s until the path is linked to
  //    a poster row (unguessable orphan files stay unreachable)
  // -------------------------------------------------------------------------
  let posterPath = null;
  {
    const { res, body } = await upload(
      "posters",
      PNG_BYTES,
      "image/png",
      "probe.png",
      sitaCookie,
    );
    check(res.status === 201, "Upload to posters succeeds", `status=${res.status}`);
    posterPath = body.path ?? null;
    if (posterPath) {
      const img = await image(posterPath, "posters");
      check(img.status === 404, "Orphan poster image path is unreachable", `status=${img.status}`);
    }
  }

  // -------------------------------------------------------------------------
  // 4. Magic-byte enforcement: text bytes declared as image/png -> 415
  // -------------------------------------------------------------------------
  {
    const text = new TextEncoder().encode("<html>definitely not a png</html>");
    const { res, body } = await upload(
      "avatars",
      text,
      "image/png",
      "fake.png",
      sitaCookie,
    );
    check(
      res.status === 415 && body.error === "bad_content",
      "Text bytes declared as PNG rejected (415 bad_content)",
      `status=${res.status} error=${body.error}`,
    );
  }

  // -------------------------------------------------------------------------
  // 5. Unsupported declared type -> 415
  // -------------------------------------------------------------------------
  {
    const { res, body } = await upload(
      "avatars",
      PNG_BYTES,
      "image/gif",
      "probe.gif",
      sitaCookie,
    );
    check(
      res.status === 415 && body.error === "unsupported_type",
      "Unsupported MIME type rejected (415 unsupported_type)",
      `status=${res.status} error=${body.error}`,
    );
  }

  // -------------------------------------------------------------------------
  // 6. Unknown bucket -> 400
  // -------------------------------------------------------------------------
  {
    const { res, body } = await upload(
      "secrets",
      PNG_BYTES,
      "image/png",
      "probe.png",
      sitaCookie,
    );
    check(
      res.status === 400 && body.error === "invalid_bucket",
      "Unknown bucket rejected (400 invalid_bucket)",
      `status=${res.status} error=${body.error}`,
    );
  }

  // -------------------------------------------------------------------------
  // 7. Oversized file -> 413 (size checked before content)
  // -------------------------------------------------------------------------
  {
    const big = new Uint8Array(8 * 1024 * 1024 + 1);
    big.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const { res, body } = await upload(
      "posters",
      big,
      "image/png",
      "big.png",
      sitaCookie,
    );
    check(
      res.status === 413 && body.error === "file_too_large",
      "Oversized upload rejected (413 file_too_large)",
      `status=${res.status} error=${body.error}`,
    );
  }

  // -------------------------------------------------------------------------
  // 8. Signed-out upload -> 401
  // -------------------------------------------------------------------------
  {
    const { res, body } = await upload("avatars", PNG_BYTES, "image/png", "probe.png", null);
    check(
      res.status === 401 && body.error === "unauthorized",
      "Signed-out upload rejected (401 unauthorized)",
      `status=${res.status} error=${body.error}`,
    );
  }

  // -------------------------------------------------------------------------
  // 9. Evidence bucket: any signed-in user may upload, but /api/image is
  //    staff-only
  // -------------------------------------------------------------------------
  let evidencePath = null;
  {
    const { res, body } = await upload(
      "evidence",
      PNG_BYTES,
      "image/png",
      "probe.png",
      sitaCookie,
    );
    check(res.status === 201, "Upload to evidence succeeds for signed-in user", `status=${res.status}`);
    evidencePath = body.path ?? null;
    if (evidencePath) {
      const asSita = await image(evidencePath, "evidence", sitaCookie);
      check(asSita.status === 403, "Evidence image forbidden for normal users (403)", `status=${asSita.status}`);
      const asAdmin = await image(evidencePath, "evidence", adminCookie);
      check(asAdmin.status === 307, "Evidence image readable for staff (307)", `status=${asAdmin.status}`);
    }
  }

  // -------------------------------------------------------------------------
  // 10. /api/image parameter guards: bad bucket, traversal path -> 400
  // -------------------------------------------------------------------------
  {
    const badBucket = await image("anything.png", "avatars-evil");
    const traversal = await image("../../etc/passwd", "avatars");
    const dotted = await image("a/../b.png", "avatars");
    check(
      badBucket.status === 400 && traversal.status === 400 && dotted.status === 400,
      "Image route rejects bad bucket and traversal paths (400)",
      `bucket=${badBucket.status} traversal=${traversal.status} dotted=${dotted.status}`,
    );
  }
} finally {
  // Storage cleanup via the service-role key (REST storage API).
  for (const { bucket, path } of uploads) {
    const res = await fetch(
      `${URL_BASE}/storage/v1/object/${bucket}/${encodeURIComponent(path)}`,
      {
        method: "DELETE",
        headers: { apikey: SERVICE, authorization: `Bearer ${SERVICE}` },
      },
    );
    if (!res.ok && res.status !== 404) {
      console.log(`WARN  cleanup ${bucket}/${path} -> ${res.status}`);
    }
  }
}

console.log(failed ? "\nRESULT: FAIL" : "\nRESULT: PASS");
process.exit(failed ? 1 : 0);
