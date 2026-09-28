import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const root = process.cwd();
const migrationsDir = join(root, "supabase", "migrations");

const files = readdirSync(migrationsDir)
  .filter((f) => f.endsWith(".sql"))
  .sort();

if (files.length === 0) {
  console.error("no migrations found in supabase/migrations");
  process.exit(1);
}

const parts = files.map((f) => {
  const sql = readFileSync(join(migrationsDir, f), "utf8").trimEnd();
  return `-- ============================================================================\n-- ${f}\n-- ============================================================================\n\n${sql}\n`;
});

const migrationsOut = join(root, "supabase", "apply-migrations.sql");
writeFileSync(migrationsOut, `${parts.join("\n")}\n`, "utf8");

const seed = readFileSync(join(root, "supabase", "seed.sql"), "utf8").trimEnd();
const seedOut = join(root, "supabase", "apply-seed.sql");
writeFileSync(
  seedOut,
  `-- ============================================================================\n-- seed.sql (demo data + demo auth users)\n-- Run ONLY after apply-migrations.sql succeeds.\n-- ============================================================================\n\n${seed}\n`,
  "utf8",
);

const size = (p) => readFileSync(p).length;
console.log(`bundled ${files.length} migrations:`);
for (const f of files) console.log(`  - ${f}`);
console.log(`apply-migrations.sql  ${size(migrationsOut)} bytes`);
console.log(`apply-seed.sql        ${size(seedOut)} bytes`);
