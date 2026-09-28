// Probe: realtime delivery — SETUP_CHECKLIST "Realtime" (two-session chat,
// typing/presence, live badges, live comments, live wall).
//   node scripts/probe-realtime.mjs        (no dev server needed)
// Each PASS/FAIL line maps to a checklist item. Subscribes with two
// authenticated WebSocket sessions, writes through REST/service-role the way
// the app does, and asserts delivery. Cleans up everything it creates;
// never prints secrets.
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";

const env = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
const get = (k) => env.match(new RegExp(`^${k}=(.+)$`, "m"))[1].trim();
const URL_BASE = get("NEXT_PUBLIC_SUPABASE_URL");
const ANON = get("NEXT_PUBLIC_SUPABASE_ANON_KEY");
const SERVICE = get("SUPABASE_SERVICE_ROLE_KEY");

const SITA = "a1000000-0000-4000-8000-000000000001";
const RAM = "a1000000-0000-4000-8000-000000000002";
const CONVERSATION = "a4000000-0000-4000-8000-000000000001";

const STAMP = Date.now();
const MARK = `realtime probe ${STAMP}`;

let failed = false;
function check(ok, label, note = "") {
  if (!ok) failed = true;
  console.log(`${ok ? "PASS" : "FAIL"}  ${label}${note ? `  [${note}]` : ""}`);
}

function deferred() {
  let resolve;
  const promise = new Promise((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

async function withTimeout(promise, ms, label) {
  let timer;
  try {
    return await Promise.race([
      promise,
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error(`timeout waiting for ${label}`)), ms);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

function makeClient() {
  return createClient(URL_BASE, ANON, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}

// Sign in THROUGH auth-js (not a raw password grant): realtime's accessToken
// callback reads the auth-js session, and with no session it falls back to the
// anon key — which would push access_token:anon to joined channels and make
// the realtime.subscription trigger raise "invalid column for filter".
async function signIn(client, email, password = "PosterDemo!2026") {
  const { data, error } = await client.auth.signInWithPassword({ email, password });
  if (error) throw new Error(`signInWithPassword ${email}: ${error.message}`);
  return data.session.access_token;
}

function subscribed(channel) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new Error(`timeout waiting for SUBSCRIBED on ${channel.topic}`)),
      10000,
    );
    channel.subscribe((status, err) => {
      if (status === "SUBSCRIBED") {
        clearTimeout(timer);
        resolve();
      } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
        clearTimeout(timer);
        reject(new Error(`channel ${status} on ${channel.topic}: ${err?.message ?? ""}`));
      }
    });
  });
}

async function rest(token, method, path, body) {
  const res = await fetch(`${URL_BASE}/rest/v1/${path}`, {
    method,
    headers: {
      apikey: ANON,
      authorization: `Bearer ${token}`,
      "content-type": "application/json",
      prefer: "return=representation",
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`rest ${method} ${path} ${res.status}: ${await res.text()}`);
  const text = await res.text();
  return text ? JSON.parse(text) : [];
}

async function svc(method, path, body) {
  const res = await fetch(`${URL_BASE}/rest/v1/${path}`, {
    method,
    headers: {
      apikey: SERVICE,
      authorization: `Bearer ${SERVICE}`,
      "content-type": "application/json",
      prefer: "return=representation",
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`svc ${method} ${path} ${res.status}: ${await res.text()}`);
  const text = await res.text();
  return text ? JSON.parse(text) : [];
}

const sita = makeClient();
const ram = makeClient();
await signIn(sita, "sita.shrestha@example.com");
const ramToken = await signIn(ram, "ram.thapa@example.com");

const created = { message: null, notification: null, comment: null, poster: null };
const channels = [];

async function drop(...chs) {
  for (const ch of chs) {
    await sita.removeChannel(ch).catch(() => {});
    await ram.removeChannel(ch).catch(() => {});
  }
}

try {
  // -------------------------------------------------------------------------
  // 1. Two-session chat: Ram sends; Sita's chat channel AND her inbox badge
  //    channel (RLS-scoped, unfiltered) both receive the row.
  // -------------------------------------------------------------------------
  {
    const seen = deferred();
    const inboxSeen = deferred();
    const chat = sita
      .channel(`chat:${CONVERSATION}`, {
        config: { postgres_changes_options: { wait: true } },
      })
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "messages",
          filter: `conversation_id=eq.${CONVERSATION}`,
        },
        (payload) => seen.resolve(payload),
      );
    const inbox = sita
      .channel(`inbox:${SITA}`, {
        config: { postgres_changes_options: { wait: true } },
      })
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "messages" },
        (payload) => inboxSeen.resolve(payload),
      );
    channels.push(chat, inbox);
    await subscribed(chat);
    await subscribed(inbox);

    const [row] = await rest(ramToken, "POST", "messages", {
      conversation_id: CONVERSATION,
      sender_id: RAM,
      body: MARK,
    });
    created.message = row.id;

    let chatPayload;
    let inboxPayload;
    try {
      chatPayload = await withTimeout(seen.promise, 8000, "chat INSERT");
      inboxPayload = await withTimeout(inboxSeen.promise, 8000, "inbox INSERT");
    } catch (error) {
      check(false, "Two-session chat delivery (chat: + inbox:)", error.message);
      await drop(chat, inbox);
      throw error;
    }
    check(
      chatPayload.new?.id === created.message && chatPayload.new?.body === MARK,
      "Two-session chat delivery on chat:{conversationId}",
      `id=${chatPayload.new?.id}`,
    );
    check(
      inboxPayload.new?.id === created.message,
      "Unread badge delivery on inbox:{userId} (RLS-scoped)",
      `id=${inboxPayload.new?.id}`,
    );
    await drop(chat, inbox);
  }

  // -------------------------------------------------------------------------
  // 2. Presence + typing: both sessions join the typing topic; Ram tracks
  //    typing=true; Sita sees it through the flat-state + user_id filter the
  //    ConversationView uses (presence keys are opaque — never key-matched).
  // -------------------------------------------------------------------------
  {
    const synced = deferred();
    const sitaTyping = sita
      .channel(`chat:${CONVERSATION}:typing`, {
        config: { presence: { enabled: true } },
      })
      .on("presence", { event: "sync" }, () => {
        const metas = Object.values(
          sitaTyping.presenceState(),
        ).flat();
        const peerMetas = metas.filter((meta) => meta.user_id === RAM);
        if (peerMetas.some((meta) => meta.typing === true)) {
          synced.resolve(peerMetas);
        }
      });
    const ramTyping = ram
      .channel(`chat:${CONVERSATION}:typing`, {
        config: { presence: { enabled: true } },
      })
      .on("presence", { event: "sync" }, () => {});
    channels.push(sitaTyping, ramTyping);
    await subscribed(sitaTyping);
    await subscribed(ramTyping);

    await ramTyping.track({ user_id: RAM, online_at: Date.now(), typing: true });

    try {
      const peerMetas = await withTimeout(synced.promise, 8000, "presence sync");
      check(
        peerMetas.length > 0,
        "Presence + typing visible via flat-state user_id filter",
        `metas=${peerMetas.length}`,
      );
    } catch (error) {
      check(false, "Presence + typing visible via flat-state user_id filter", error.message);
    }
    await drop(sitaTyping, ramTyping);
  }

  // -------------------------------------------------------------------------
  // 3. Notification badge: service-role insert for Sita arrives on
  //    notifications:{SITA} with its user_id filter.
  // -------------------------------------------------------------------------
  {
    const seen = deferred();
    const channel = sita
      .channel(`notifications:${SITA}`, {
        config: { postgres_changes_options: { wait: true } },
      })
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "notifications",
          filter: `user_id=eq.${SITA}`,
        },
        (payload) => seen.resolve(payload),
      );
    channels.push(channel);
    await subscribed(channel);

    const [row] = await svc("POST", "notifications", {
      user_id: SITA,
      actor_id: RAM,
      type: "like",
      entity_type: "poster",
      data: { probe: MARK },
    });
    created.notification = row.id;

    try {
      const payload = await withTimeout(seen.promise, 8000, "notification INSERT");
      check(
        payload.new?.id === created.notification && payload.new?.user_id === SITA,
        "Live badge delivery on notifications:{userId}",
        `type=${payload.new?.type}`,
      );
    } catch (error) {
      check(false, "Live badge delivery on notifications:{userId}", error.message);
    }
    await drop(channel);
  }

  // -------------------------------------------------------------------------
  // 4. Live comments: Ram comments on Ram's poster; Sita's poster:{id}
  //    channel receives the row.
  // -------------------------------------------------------------------------
  const [ramPoster] = await svc(
    "GET",
    `posters?select=id&creator_id=eq.${RAM}&status=eq.active&limit=1`,
  );
  if (!ramPoster) throw new Error("seed: no active poster owned by Ram");
  {
    const seen = deferred();
    const channel = sita
      .channel(`poster:${ramPoster.id}`, {
        config: { postgres_changes_options: { wait: true } },
      })
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "comments",
          filter: `poster_id=eq.${ramPoster.id}`,
        },
        (payload) => seen.resolve(payload),
      );
    channels.push(channel);
    await subscribed(channel);

    const [row] = await rest(ramToken, "POST", "comments", {
      poster_id: ramPoster.id,
      user_id: RAM,
      body: MARK,
    });
    created.comment = row.id;

    try {
      const payload = await withTimeout(seen.promise, 8000, "comment INSERT");
      check(
        payload.new?.id === created.comment && payload.new?.poster_id === ramPoster.id,
        "Live comment delivery on poster:{posterId}",
        `id=${payload.new?.id}`,
      );
    } catch (error) {
      check(false, "Live comment delivery on poster:{posterId}", error.message);
    }
    await drop(channel);
  }

  // -------------------------------------------------------------------------
  // 5. Live wall: a fresh Ram poster arrives on feed (INSERT, active filter)
  //    and its counters topic delivers the follow-up UPDATE (stats channel).
  // -------------------------------------------------------------------------
  {
    const inserted = deferred();
    const updated = deferred();
    const [category] = await svc("GET", "categories?select=id&limit=1");
    const feed = sita
      .channel("feed", { config: { postgres_changes_options: { wait: true } } })
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "posters",
          filter: "status=eq.active",
        },
        (payload) => inserted.resolve(payload),
      );
    channels.push(feed);
    await subscribed(feed);

    const [poster] = await rest(ramToken, "POST", "posters", {
      creator_id: RAM,
      title: `${MARK} poster`,
      category_id: category.id,
    });
    created.poster = poster.id;

    try {
      const payload = await withTimeout(inserted.promise, 8000, "posters INSERT");
      check(
        payload.new?.id === created.poster && payload.new?.status === "active",
        "Live wall delivery on feed (posters INSERT)",
        `title=${payload.new?.title}`,
      );
    } catch (error) {
      check(false, "Live wall delivery on feed (posters INSERT)", error.message);
    }
    await drop(feed);

    const stats = sita
      .channel(`poster:${created.poster}:stats`, {
        config: { postgres_changes_options: { wait: true } },
      })
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "posters",
          filter: `id=eq.${created.poster}`,
        },
        (payload) => updated.resolve(payload),
      );
    channels.push(stats);
    await subscribed(stats);

    const [patched] = await rest(ramToken, "PATCH", `posters?id=eq.${created.poster}`, {
      title: `${MARK} poster edited`,
    });
    try {
      const payload = await withTimeout(updated.promise, 8000, "posters UPDATE");
      check(
        payload.new?.id === created.poster && payload.new?.title === patched.title,
        "Live counter delivery on poster:{posterId}:stats (posters UPDATE)",
        `title=${payload.new?.title}`,
      );
    } catch (error) {
      check(false, "Live counter delivery on poster:{posterId}:stats (posters UPDATE)", error.message);
    }
    await drop(stats);
  }
} finally {
  // Cleanup: every fixture row this probe created, plus action_throttle rows
  // the raw REST inserts may have consumed (service-role bypasses RLS).
  for (const ch of channels) {
    await sita.removeChannel(ch).catch(() => {});
    await ram.removeChannel(ch).catch(() => {});
  }
  sita.realtime.disconnect();
  ram.realtime.disconnect();
  if (created.message) await svc("DELETE", `messages?id=eq.${created.message}`).catch(() => {});
  if (created.notification)
    await svc("DELETE", `notifications?id=eq.${created.notification}`).catch(() => {});
  if (created.comment) await svc("DELETE", `comments?id=eq.${created.comment}`).catch(() => {});
  if (created.poster) await svc("DELETE", `posters?id=eq.${created.poster}`).catch(() => {});
  await svc(
    "DELETE",
    `action_throttle?user_id=in.(${SITA},${RAM})&action=in.(poster_create,comment_create,message_send)`,
  ).catch(() => {});
}

console.log(failed ? "\nRESULT: FAIL" : "\nRESULT: PASS");
process.exit(failed ? 1 : 0);
