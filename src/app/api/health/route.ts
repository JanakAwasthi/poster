import { NextResponse } from "next/server";

import { supabaseAnonKey, supabaseUrl } from "@/lib/supabase/env";

export const dynamic = "force-dynamic";

type Check = "ok" | "pending" | "error" | "skipped";

async function probe(target: string, headers: Record<string, string>): Promise<Check> {
  try {
    const res = await fetch(target, { headers, cache: "no-store" });
    if (res.ok) return "ok";
    const body = await res.text();
    // PostgREST answers 404 PGRST205 when the anon key is valid but the schema
    // has not been migrated yet — that is "pending", not a broken connection.
    if (body.includes("PGRST205") || body.includes("PGRST202")) return "pending";
    return "error";
  } catch {
    return "error";
  }
}

export async function GET() {
  const time = new Date().toISOString();

  let url: string;
  let anonKey: string;
  try {
    url = supabaseUrl();
    anonKey = supabaseAnonKey();
  } catch {
    // .env.local has not been filled in yet. Report the shape SETUP.md documents,
    // with every dependency explicitly "skipped" so the reason is unambiguous.
    return NextResponse.json(
      { ok: false, database: "skipped", auth: "skipped", storage: "skipped", time },
      { status: 503 },
    );
  }

  const auth = { apikey: anonKey, Authorization: `Bearer ${anonKey}` };

  const [database, authCheck, storage] = await Promise.all([
    // A real table path, not the OpenAPI root: PostgREST serves /rest/v1/ (the
    // schema document) only to the service_role key, so the root always 401s.
    probe(`${url}/rest/v1/categories?select=slug&limit=1`, auth),
    probe(`${url}/auth/v1/health`, { apikey: anonKey }),
    probe(`${url}/storage/v1/bucket`, auth),
  ]);

  const ok = database === "ok" && authCheck === "ok" && storage === "ok";

  return NextResponse.json(
    { ok, database, auth: authCheck, storage, time },
    { status: ok ? 200 : 503 },
  );
}
