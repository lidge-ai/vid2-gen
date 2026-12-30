import assert from "node:assert/strict";
import { mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { requireFfmpeg, tempDir } from "../../tests/helpers.ts";
import { run, Vid2Error } from "../shared/index.ts";
import { mapEventFrame } from "./session.ts";
import { finalizeFrames, jpegDimensions, quantize } from "./quantize.ts";

test("quantizer and event clock share rounded CFR slots", () => {
  const fps = { num: 10, den: 1 };
  assert.deepEqual(quantize([{ n: 0, tMs: 0 }, { n: 1, tMs: 250 }, { n: 2, tMs: 500 }], 700, fps),
    [0, 0, 0, 1, 1, 2, 2]);
  assert.equal(mapEventFrame(250, fps), 3);
  assert.equal(mapEventFrame(-10, fps), 0);
});

test("invalid screencast JPEG is a capability failure", () => {
  assert.throws(() => jpegDimensions(Buffer.from("not a jpeg")),
    (error: unknown) => error instanceof Vid2Error && error.code === "E_CAPABILITY");
});

test("a second take into the same folder leaves its raw frames intact", async (t) => {
  if (!requireFfmpeg(t)) return;
  const dir = tempDir("takes"); mkdirSync(join(dir, "raw"));
  await run("ffmpeg", ["-v", "error", "-f", "lavfi", "-i", "testsrc=s=64x64:r=4:d=1", "-start_number", "0", join(dir, "raw/%d.jpg")]);
  const file = (n: number): string => join(dir, `raw/${n}.jpg`);
  const take = (times: number[]) => finalizeFrames({ dir, frames: times.map((tMs, n) => ({ n, tMs, file: file(n) })), actions: [], fps: { num: 10, den: 1 }, endMs: 600, ffmpeg: "ffmpeg" });
  const before = [0, 1, 2, 3].map((n) => readFileSync(file(n)));
  await take([0, 100, 200, 300]);
  await take([0, 300, 400, 500]);
  assert.deepEqual([0, 1, 2, 3].map((n) => readFileSync(file(n)).equals(before[n]!)), [true, true, true, true]);
});
