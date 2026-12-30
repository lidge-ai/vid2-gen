import { test } from "node:test";
import assert from "node:assert/strict";
import { readScore, rmsDb } from "./measure.ts";
import { parseCueSheet } from "./cue-sheet.ts";

const RATE = 22050;
/** 120 bpm: a bar is 2 s. Drop on bar 2, one silent beat at the end of bar 3, hit on bar 4. */
const sheet = parseCueSheet({ kind: "cue-sheet", version: 1, bpm: 120, bars: 4, sections: [{ id: "all", role: "groove", bar: 1, bars: 4 }],
  markers: [{ id: "drop", kind: "drop", bar: 2 }, { id: "end", kind: "hit", bar: 4 }], silences: [{ id: "gap", bar: 3, beat: 4, beats: 1 }] }, "test");

/** Rising noise into a low thump: the case broadband spectral flux misses. */
function song(shift = 0, leak = 0): Float32Array {
  const out = new Float32Array(8 * RATE);
  let seed = 7;
  const noise = (): number => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 1073741824 - 1; };
  for (let i = 0; i < 2 * RATE; i++) out[i] = noise() * 0.2 * (i / (2 * RATE));
  const thump = (at: number): void => { for (let i = 0; i < 0.3 * RATE; i++) out[Math.round(at * RATE) + i]! += 0.8 * Math.sin(2 * Math.PI * 55 * i / RATE) * Math.exp(-i / (0.08 * RATE)); };
  for (let t = 2; t < 5.5; t += 0.5) thump(t + shift);
  thump(6 + shift);
  for (let i = Math.round(5.7 * RATE); i < 5.8 * RATE; i++) out[i]! += leak * Math.sin(i / 9);
  return out;
}

void test("a drop under a noise riser and a hit after a silence are heard on time", () => {
  const { accents, silences } = readScore(song(), sheet);
  assert.deepEqual(accents.map((a) => [a.id, a.heard]), [["drop", true], ["end", true]]);
  assert.ok(accents[0]!.liftDb! > 1.5, String(accents[0]!.liftDb));
  assert.equal(silences[0]!.quiet, true);
  assert.ok(readScore(song(), sheet).endDbfs < -100);
});
void test("music that comes 120 ms late is not heard at the marker", () => {
  assert.deepEqual(readScore(song(0.12), sheet).accents.map((a) => a.heard), [false, false]);
});
void test("a note leaking into a silence fails it", () => {
  const [gap] = readScore(song(0, 0.05), sheet).silences;
  assert.equal(gap!.quiet, false);
  assert.ok(gap!.dbfs > -50);
});
void test("a level drone has no accents", () => {
  const drone = Float32Array.from({ length: 8 * RATE }, (_, i) => 0.3 * Math.sin(2 * Math.PI * 220 * i / RATE));
  assert.deepEqual(readScore(drone, sheet).accents.map((a) => a.heard), [false, false]);
  assert.ok(readScore(drone, sheet).endDbfs > -20, "a drone that stops at full level is cut off");
  assert.ok(Math.abs(rmsDb(drone, 1, 2) + 13.5) < 0.2);
});
