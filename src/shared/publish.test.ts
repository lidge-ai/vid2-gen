import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, readFileSync, statSync, utimesSync, writeFileSync } from "node:fs";
import { spawn } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { publishCopy } from "./publish.ts";

void test("a copy is refreshed only when the source changed, and leaves no temporary file", () => {
  const dir = mkdtempSync(join(tmpdir(), "vid2-publish-")); const a = join(dir, "a"); const b = join(dir, "b");
  writeFileSync(a, "one"); publishCopy(a, b);
  const first = statSync(b).ino; publishCopy(a, b);
  assert.equal(statSync(b).ino, first);
  writeFileSync(a, "two!"); utimesSync(a, new Date(), new Date(Date.now() + 5000)); publishCopy(a, b);
  assert.equal(readFileSync(b, "utf8"), "two!");
  assert.deepEqual(readdirSync(dir).sort(), ["a", "b"]);
});

void test("a reader never sees a partial copy while other processes publish", { timeout: 60_000 }, async () => {
  const dir = mkdtempSync(join(tmpdir(), "vid2-publish-")); const a = join(dir, "a"); const b = join(dir, "b");
  writeFileSync(a, Buffer.alloc(4_000_000, 7)); publishCopy(a, b);
  const code = `import(${JSON.stringify(new URL("./publish.ts", import.meta.url).href)}).then(async (m) => { const fs = await import("node:fs"); for (let i = 0; i < 60; i++) { fs.utimesSync(process.argv[1], new Date(), new Date(Date.now() + 1e6 + i * 1000)); m.publishCopy(process.argv[1], process.argv[2]); } });`;
  const child = spawn(process.execPath, ["-e", code, a, b], { stdio: "inherit" });
  let done = false; child.on("close", () => { done = true; });
  while (!done) { assert.equal(readFileSync(b).length, 4_000_000); await new Promise((r) => setImmediate(r)); }
  assert.equal(child.exitCode, 0);
});
