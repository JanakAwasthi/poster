import { readFileSync, writeFileSync } from "node:fs";

const file = new URL("../supabase/seed.sql", import.meta.url);
let sql = readFileSync(file, "utf8");

const pairs = [
  ["public.crypt", "extensions.crypt"],
  ["public.gen_salt", "extensions.gen_salt"],
  [
    "  v.tags, v.lat, v.lng, v.location_label, v.location_privacy,",
    "  v.tags, v.lat, v.lng, v.location_label, v.location_privacy::public.location_privacy,",
  ],
];

let changes = 0;
for (const [from, to] of pairs) {
  while (sql.includes(from)) {
    sql = sql.replace(from, to);
    changes += 1;
  }
}

writeFileSync(file, sql);
console.log(`seed.sql patched: ${changes} replacement(s)`);
