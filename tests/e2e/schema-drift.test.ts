import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { run } from "../../src/shared/exec.ts";

const root = resolve(import.meta.dirname, "../..");

void test("committed JSON Schemas match their zod sources", async () => {
  const code = "import('./scripts/schema-json.mjs').then((m) => console.log(JSON.stringify(Object.fromEntries(Object.keys(m.SCHEMAS).map((n) => [n, m.schemaText(n)])))))";
  const out = await run(process.execPath, ["-e", code], { cwd: root });
  const texts = JSON.parse(out.stdout.toString("utf8")) as Record<string, string>;
  assert.deepEqual(Object.keys(texts), ["timeline", "film", "cue-sheet"]);
  for (const [name, text] of Object.entries(texts)) assert.equal(readFileSync(join(root, `schema/${name}.v1.json`), "utf8"), text, name);
});
