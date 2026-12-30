#!/usr/bin/env node
/** Rebuild every example that is a film project from its published steps, in a fresh workspace, and require its ship check to pass. */
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { delimiter, join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";

const root = resolve(fileURLToPath(import.meta.url), "../..");
const only = process.argv.slice(2);
const home = process.env.VID2_HOME ?? mkdtempSync(join(tmpdir(), "vid2-films-"));
const bin = join(home, "bin");
mkdirSync(bin, { recursive: true });
// The published steps say "vid2"; run this checkout.
writeFileSync(join(bin, "vid2"), `#!/bin/sh\nexec "${process.execPath}" "${join(root, "src/cli/index.ts")}" "$@"\n`, { mode: 0o755 });
const env = { ...process.env, VID2_HOME: home, PATH: `${bin}${delimiter}${process.env.PATH}` };
const sh = (cmd, cwd) => { console.log(`$ ${cmd}`); return spawnSync("sh", ["-c", cmd], { cwd, env, stdio: "inherit" }).status; };

const films = readdirSync(join(root, "examples")).filter((name) => existsSync(join(root, "examples", name, "film.json")) && (!only.length || only.includes(name)));
if (!films.length) throw new Error("no film examples found");
const failed = [];
for (const name of films) {
  console.log(`\n== ${name}`);
  const manifest = JSON.parse(readFileSync(join(root, "examples", name, "example.json"), "utf8"));
  const dir = join(home, "examples", name);
  const ok = sh(`vid2 example new ${name}`, root) === 0 && manifest.steps.every((step) => sh(step.run, dir) === 0);
  const report = join(dir, "qa/ship.json");
  if (!ok || !existsSync(report) || JSON.parse(readFileSync(report, "utf8")).status !== "pass") failed.push(name);
}
if (failed.length) { console.error(`film examples failed: ${failed.join(", ")}`); process.exitCode = 1; }
else console.log(`\nfilm examples passed: ${films.join(", ")}`);
