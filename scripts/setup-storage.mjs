// Creates the three private storage buckets from SETUP.md section 3, if they
// do not exist yet. Idempotent — safe to re-run. Never prints secrets.
//   node scripts/setup-storage.mjs
import { readFileSync } from "node:fs";

const env = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
const get = (k) => env.match(new RegExp(`^${k}=(.+)$`, "m"))[1].trim();
const URL_BASE = get("NEXT_PUBLIC_SUPABASE_URL");
const SERVICE = get("SUPABASE_SERVICE_ROLE_KEY");

const MB = 1024 * 1024;

// Mirrors BUCKET_RULES in src/app/api/upload/route.ts and the checklist.
const BUCKETS = [
  {
    id: "posters",
    file_size_limit: 8 * MB,
    allowed_mime_types: ["image/jpeg", "image/png", "image/webp", "image/avif"],
  },
  {
    id: "avatars",
    file_size_limit: 2 * MB,
    allowed_mime_types: ["image/jpeg", "image/png", "image/webp"],
  },
  {
    id: "evidence",
    file_size_limit: 5 * MB,
    allowed_mime_types: [
      "image/jpeg",
      "image/png",
      "image/webp",
      "application/pdf",
    ],
  },
];

const headers = {
  apikey: SERVICE,
  authorization: `Bearer ${SERVICE}`,
  "content-type": "application/json",
};

let failed = false;
function check(ok, label, note = "") {
  if (!ok) failed = true;
  console.log(`${ok ? "PASS" : "FAIL"}  ${label}${note ? `  [${note}]` : ""}`);
}

const listRes = await fetch(`${URL_BASE}/storage/v1/bucket`, { headers });
if (!listRes.ok) {
  console.error(`cannot list buckets: ${listRes.status} ${await listRes.text()}`);
  process.exit(1);
}
const existing = new Set((await listRes.json()).map((b) => b.id));

for (const bucket of BUCKETS) {
  if (existing.has(bucket.id)) {
    check(true, `bucket exists: ${bucket.id}`);
    continue;
  }
  const res = await fetch(`${URL_BASE}/storage/v1/bucket`, {
    method: "POST",
    headers,
    body: JSON.stringify({
      id: bucket.id,
      name: bucket.id,
      public: false,
      file_size_limit: bucket.file_size_limit,
      allowed_mime_types: bucket.allowed_mime_types,
    }),
  });
  const body = await res.text();
  check(res.ok, `bucket created: ${bucket.id}`, res.ok ? "" : `${res.status} ${body}`);
}

const verify = await fetch(`${URL_BASE}/storage/v1/bucket`, { headers });
const final = new Set((await verify.json()).map((b) => b.id));
for (const bucket of BUCKETS) {
  check(final.has(bucket.id), `verified present: ${bucket.id}`);
}

console.log(failed ? "RESULT: FAIL" : "RESULT: PASS");
process.exit(failed ? 1 : 0);
