// Probe: signed-in /poster/[id] rendering + the exact PostgREST paths the
// Server Actions issue (comment insert/soft-delete, like cycle, view dedup,
// interaction logging). Mirrors the queries in src/lib/actions/*.ts.
// Usage: node scripts/probe-detail.mjs
import { readFileSync } from "node:fs";

const env = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
const get = (k) => env.match(new RegExp(`^${k}=(.+)$`, "m"))[1].trim();
const URL_BASE = get("NEXT_PUBLIC_SUPABASE_URL");
const ANON = get("NEXT_PUBLIC_SUPABASE_ANON_KEY");
const SERVICE = get("SUPABASE_SERVICE_ROLE_KEY");
const PROJECT_REF = new URL(URL_BASE).hostname.split(".")[0];

const POSTER_ID = "a2000000-0000-4000-8000-000000000001";
const windowStart = new Date().toISOString();

let failures = 0;
const check = (label, ok, extra = "") => {
  console.log(`${ok ? "PASS" : "FAIL"}  ${label}${extra ? ` — ${extra}` : ""}`);
  if (!ok) failures += 1;
};

// 1. Sign in via password grant (same as probe-home.mjs).
const res = await fetch(`${URL_BASE}/auth/v1/token?grant_type=password`, {
  method: "POST",
  headers: { "content-type": "application/json", apikey: ANON },
  body: JSON.stringify({
    email: "sita.shrestha@example.com",
    password: "PosterDemo!2026",
  }),
});
if (!res.ok) throw new Error(`password grant ${res.status}: ${await res.text()}`);
const grant = await res.json();
const session = {
  access_token: grant.access_token,
  token_type: grant.token_type,
  expires_in: grant.expires_in,
  expires_at: Math.floor(Date.now() / 1000) + grant.expires_in,
  refresh_token: grant.refresh_token,
  user: grant.user,
};
const cookie = `sb-${PROJECT_REF}-auth-token=${JSON.stringify(session)}`;
const userAuth = {
  apikey: ANON,
  Authorization: `Bearer ${grant.access_token}`,
  "content-type": "application/json",
};
const svcAuth = {
  apikey: SERVICE,
  Authorization: `Bearer ${SERVICE}`,
  "content-type": "application/json",
};

// 2. Signed-in detail page HTML.
  const page = await fetch(`${get("NEXT_PUBLIC_SITE_URL")}/poster/${POSTER_ID}`, {
  headers: { cookie },
});
const html = await page.text();
check("signed-in detail HTTP 200", page.status === 200, `got ${page.status}`);
check("composer textarea rendered", html.includes("Add to the conversation"));
check("Post comment button rendered", html.includes("Post comment"));
check(
  "like/save aria-pressed controls present",
  (html.match(/aria-pressed="/g) ?? []).length >= 2,
);
check("Back to the wall link", html.includes("Back to the wall"));
check(
  "no error marker",
  !html.includes("Application error") && !html.includes("Unhandled Runtime Error"),
);

// 3. Baseline poster counts.
const posterRes = await fetch(
  `${URL_BASE}/rest/v1/posters?id=eq.${POSTER_ID}&select=creator_id,comment_count,like_count,save_count`,
  { headers: userAuth },
);
const [before] = await posterRes.json();
if (!before) throw new Error("poster not visible to signed-in user");
console.log(
  `      baseline comment=${before.comment_count} like=${before.like_count} save=${before.save_count}`,
);

// 4. Comment insert — same body/select as addComment() in actions/comments.ts.
const COLS =
  "id,poster_id,parent_id,body,like_count,reply_count,edited_at,created_at," +
  "author:profiles!comments_user_id_fkey(id,username,full_name,avatar_url,is_verified)";
const bodyText = "Probe: exercising the detail-page comment path.";
const ins = await fetch(`${URL_BASE}/rest/v1/comments?select=${encodeURIComponent(COLS)}`, {
  method: "POST",
  headers: { ...userAuth, Prefer: "return=representation" },
  body: JSON.stringify({
    poster_id: POSTER_ID,
    user_id: grant.user.id,
    parent_id: null,
    body: bodyText,
  }),
});
const inserted = await ins.json();
check("comment insert 201", ins.status === 201, `got ${ins.status}`);
const comment = Array.isArray(inserted) ? inserted[0] : null;
if (!comment?.id) {
  console.error("insert returned:", JSON.stringify(inserted).slice(0, 300));
  process.exit(1);
}
check(
  "embed author resolved",
  comment.author?.username != null,
  comment.author?.username ?? "-",
);
check("root comment parent_id null", comment.parent_id === null);
const mid = await (
  await fetch(
    `${URL_BASE}/rest/v1/posters?id=eq.${POSTER_ID}&select=comment_count,like_count`,
    { headers: userAuth },
  )
).json();
check(
  "comment_count +1 after insert (trigger)",
  mid[0].comment_count === before.comment_count + 1,
  `${before.comment_count} -> ${mid[0].comment_count}`,
);

// 5. Soft delete — RPC soft_delete_comment(), same call as deleteComment().
const cid = comment.id;
const patch = await fetch(`${URL_BASE}/rest/v1/rpc/soft_delete_comment`, {
  method: "POST",
  headers: userAuth,
  body: JSON.stringify({ p_comment_id: cid }),
});
check("soft-delete RPC ok", patch.status === 200 || patch.status === 204, `got ${patch.status}`);
const svcRow = await (
  await fetch(`${URL_BASE}/rest/v1/comments?id=eq.${cid}&select=deleted_at`, {
    headers: svcAuth,
  })
).json();
check(
  "deleted_at persisted (service role)",
  svcRow?.[0]?.deleted_at != null,
  svcRow?.[0]?.deleted_at ?? "null",
);
const hidden = await (
  await fetch(`${URL_BASE}/rest/v1/comments?id=eq.${cid}&select=id`, {
    headers: userAuth,
  })
).json();
check(
  "soft-deleted row hidden by select policy",
  Array.isArray(hidden) && hidden.length === 0,
  JSON.stringify(hidden),
);

// 6. Like cycle — upsert/delete on poster_likes, like_count via trigger.
const existingLike = await (
  await fetch(
    `${URL_BASE}/rest/v1/poster_likes?poster_id=eq.${POSTER_ID}&user_id=eq.${grant.user.id}&select=poster_id`,
    { headers: userAuth },
  )
).json();
if ((existingLike ?? []).length === 1) {
  const again = await fetch(
    `${URL_BASE}/rest/v1/poster_likes?on_conflict=user_id,poster_id`,
    {
      method: "POST",
      headers: {
        ...userAuth,
        Prefer: "resolution=ignore-duplicates,return=representation",
      },
      body: JSON.stringify({ poster_id: POSTER_ID, user_id: grant.user.id }),
    },
  );
  const rowsAfter = await (
    await fetch(
      `${URL_BASE}/rest/v1/poster_likes?poster_id=eq.${POSTER_ID}&user_id=eq.${grant.user.id}&select=poster_id`,
      { headers: userAuth },
    )
  ).json();
  check(
    "like upsert idempotent (row already existed)",
    (again.status === 200 || again.status === 201) && rowsAfter.length === 1,
    `got ${again.status}, rows=${rowsAfter.length}`,
  );
} else {
  const lk = await fetch(
    `${URL_BASE}/rest/v1/poster_likes?on_conflict=user_id,poster_id`,
    {
      method: "POST",
      headers: { ...userAuth, Prefer: "return=representation" },
      body: JSON.stringify({ poster_id: POSTER_ID, user_id: grant.user.id }),
    },
  );
  check("like upsert 200/201", lk.status === 200 || lk.status === 201, `got ${lk.status}`);
  const liked = await (
    await fetch(
      `${URL_BASE}/rest/v1/posters?id=eq.${POSTER_ID}&select=like_count`,
      { headers: userAuth },
    )
  ).json();
  check(
    "like_count +1 after upsert (trigger)",
    liked[0].like_count === before.like_count + 1,
    `${before.like_count} -> ${liked[0].like_count}`,
  );
  const un = await fetch(
    `${URL_BASE}/rest/v1/poster_likes?poster_id=eq.${POSTER_ID}&user_id=eq.${grant.user.id}`,
    { method: "DELETE", headers: { ...userAuth, Prefer: "return=representation" } },
  );
  const unRows = await un.json();
  check("unlike deletes row", un.status === 200 && unRows.length === 1, `got ${un.status}`);
  const back = await (
    await fetch(
      `${URL_BASE}/rest/v1/posters?id=eq.${POSTER_ID}&select=like_count`,
      { headers: userAuth },
    )
  ).json();
  check(
    "like_count restored after unlike",
    back[0].like_count === before.like_count,
    `${back[0].like_count}`,
  );
}

// 7. View dedup — markViewed() -> record_poster_view (boolean).
const rpcView = () =>
  fetch(`${URL_BASE}/rest/v1/rpc/record_poster_view`, {
    method: "POST",
    headers: userAuth,
    body: JSON.stringify({ p_poster: POSTER_ID }),
  });
const first = await (await rpcView()).json();
const second = await (await rpcView()).json();
check(
  "record_poster_view dedups (second call false)",
  typeof first === "boolean" && second === false,
  `${String(first)} / ${String(second)}`,
);

// 8. Interaction logging — logInteraction('call') -> record_interaction.
const ri = await fetch(`${URL_BASE}/rest/v1/rpc/record_interaction`, {
  method: "POST",
  headers: userAuth,
  body: JSON.stringify({ p_poster: POSTER_ID, p_kind: "call", p_meta: {} }),
});
check(
  "record_interaction 'call' accepted",
  ri.status === 200 || ri.status === 204,
  `got ${ri.status}`,
);

// 9. Cleanup with the service role: hard-delete the probe comment (counters
// return to baseline), drop notifications + interaction rows from this run.
const hd = await fetch(`${URL_BASE}/rest/v1/comments?id=eq.${cid}`, {
  method: "DELETE",
  headers: svcAuth,
});
check("hard delete comment (service role)", hd.status === 204, `got ${hd.status}`);
const nd = await fetch(
  `${URL_BASE}/rest/v1/notifications?created_at=gte.${windowStart}`,
  { method: "DELETE", headers: svcAuth },
);
check("notification cleanup", nd.status === 204, `got ${nd.status}`);
const ic = await fetch(
  `${URL_BASE}/rest/v1/poster_interactions?poster_id=eq.${POSTER_ID}` +
    `&user_id=eq.${grant.user.id}&created_at=gte.${windowStart}`,
  { method: "DELETE", headers: svcAuth },
);
check("interaction cleanup", ic.status === 204, `got ${ic.status}`);

// 10. Final counts: comment_count back to baseline, save_count untouched.
const final = await (
  await fetch(
    `${URL_BASE}/rest/v1/posters?id=eq.${POSTER_ID}&select=comment_count,save_count,like_count`,
    { headers: userAuth },
  )
).json();
check(
  "comment_count restored after hard delete",
  final[0].comment_count === before.comment_count,
  `${final[0].comment_count}`,
);
check("save_count untouched", final[0].save_count === before.save_count);
check("like_count baseline", final[0].like_count === before.like_count);

console.log(
  failures === 0 ? "\nALL CHECKS PASSED" : `\n${failures} CHECK(S) FAILED`,
);
process.exit(failures === 0 ? 0 : 1);
