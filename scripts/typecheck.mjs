#!/usr/bin/env node
/**
 * `next typegen && tsc --noEmit`, with a larger V8 heap.
 *
 * Postgrest's typed query parser (`select("a, b:c(d)")`) is computed entirely
 * in the type system. On a schema this size a few deeply nested selects can
 * push tsc past Node's default ~4 GB heap, so the limit is raised here instead
 * of being baked into an npm script (which would not be cross-platform).
 */
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const nextBin = path.join("node_modules", "next", "dist", "bin", "next");

function run(label, command, args) {
  console.log(`\n> ${label}`);
  const result = spawnSync(command, args, {
    cwd: root,
    stdio: "inherit",
    // No shell: process.execPath usually contains spaces (C:\Program Files\...)
    // and a shell would split it. Both bins are invoked through node directly.
    shell: false,
    env: {
      ...process.env,
      NODE_OPTIONS: `${process.env.NODE_OPTIONS ?? ""} --max-old-space-size=6144`.trim(),
    },
  });
  return result.status ?? 1;
}

const typegenStatus = run("next typegen", process.execPath, [nextBin, "typegen"]);
if (typegenStatus !== 0) process.exit(typegenStatus);

const tsc = path.join("node_modules", "typescript", "bin", "tsc");
process.exit(run("tsc --noEmit", process.execPath, [tsc, "--noEmit"]));
