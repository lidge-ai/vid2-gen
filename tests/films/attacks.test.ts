/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-argument, @typescript-eslint/no-unsafe-call -- tests edit authored JSON freely */
/** Bad films that look fine on the timeline: each must fail on the render. Slow, so they run apart (npm run test:films, CI job "films"). */
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { run } from "../../src/shared/exec.ts";
import { requireFfmpeg, tempDir } from "../helpers.ts";
import { goodFilm, goodTimeline, shipStatus, vid2, writeProject } from "../film-helpers.ts";

void test("ship measures what the timeline cannot promise", { timeout: 600_000 }, async (t) => {
  if (!requireFfmpeg(t)) return;
  const film = goodFilm();
  // A still opening, a silence that is not silent and accents that arrive late.
  const timeline = goodTimeline(film); timeline["scenes"][0].layers = [timeline["scenes"][0].layers[1]];
  const dir = writeProject(tempDir("bad"), film, timeline);
  mkdirSync(join(dir, "media"), { recursive: true });
  await run("ffmpeg", ["-y", "-v", "error", "-f", "lavfi", "-i", "sine=frequency=220:duration=10:sample_rate=48000", join(dir, "media/score.wav")]);
  assert.equal((await vid2(dir, "film", "ship", "--render")).exit, 6);
  for (const [id, says] of [["E6", /first 2\.0 s do not move/], ["G4", /breath: -\d+/], ["G5", /reveal/]] as const) {
    assert.equal(shipStatus(dir, id)["status"], "fail", id);
    assert.match(shipStatus(dir, id)["detail"].join(), says);
  }
  assert.match(shipStatus(dir, "G1")["detail"].join(), /not the file vid2 film score rendered/);
});

void test("words nobody can see and black holes fail even when the timeline waives them", { timeout: 600_000 }, async (t) => {
  if (!requireFfmpeg(t)) return;
  const film = goodFilm(); const timeline = goodTimeline(film);
  const cover = { type: "shape", shape: "rect", x: 0, y: 0, width: 1920, height: 600, color: "#F3EFE6" };
  timeline["scenes"][0].layers.push(cover);
  timeline["scenes"][1].layers[1].color = "#EDE8DD";
  // The payoff: black for its four seconds, and nothing to see on the drop beyond that.
  timeline["scenes"][2].layers = [{ type: "shape", shape: "rect", x: 0, y: 0, width: 1920, height: 1080, color: "#000000" }, { ...timeline["scenes"][2].layers[1], color: "#000000" }];
  timeline["qa"] = { waive: ["black", "contrast", "frozen"].map((check) => ({ check, from: 0, to: "10s", reason: "looks fine" })) };
  const dir = writeProject(tempDir("hidden"), film, timeline, { cues: false });
  assert.equal((await vid2(dir, "film", "score")).exit, 0);
  assert.equal((await vid2(dir, "film", "check")).exit, 0, "the timeline alone looks fine");
  assert.equal((await vid2(dir, "film", "ship", "--render")).exit, 6);
  const hidden = shipStatus(dir, "C8")["detail"].join("\n");
  for (const shot of ["open", "ask", "chart"]) assert.match(hidden, new RegExp(`shot ${shot}: caption`));
  assert.doesNotMatch(hidden, /shot end/);
  assert.match(shipStatus(dir, "F3")["detail"].join(), /Black interval 4/);
});

void test("words hidden inside their own layer, in part or in time fail; words on a card and across scenes pass", { timeout: 600_000 }, async (t) => {
  if (!requireFfmpeg(t)) return;
  const film = goodFilm(); const timeline = goodTimeline(film); const scenes = timeline["scenes"];
  const text = (value: string, color: string, x = 200): object => ({ kind: "text", key: `t${x}`, text: value, size: 110, x, y: 400, anchorX: 0, anchorY: 0.5, color });
  const card = (key: string, color: string, x: number, width: number): object => ({ kind: "rect", key, x, y: 400, width, height: 180, anchorX: 0, anchorY: 0.5, fill: color });
  // A pill in the colour of its own words.
  scenes[0].layers[1] = { type: "kinetic", x: 900, y: 400, size: 110, color: "#1D1B18", pill: { fill: "#1D1B18" }, enter: { style: "none" }, states: [{ at: 0, text: "Paste a table" }] };
  // A rectangle over all but the first word, inside the same layer.
  scenes[1].layers[1] = { type: "stage", nodes: [text("Any table works", "#1D1B18"), card("cover", "#F3EFE6", 390, 1200)] };
  // Two scenes, one caption running through both.
  film["shots"][2].scenes = ["chart", "chart-b"];
  scenes[2].duration = "1bar";
  scenes.splice(3, 0, { ...structuredClone(scenes[2]), id: "chart-b" });
  // Light words on a dark card, all in one layer: honest and readable.
  scenes[4].layers[1] = { type: "stage", nodes: [card("card", "#3C3C40", 170, 900), text("Try the page", "#FFFFFF")] };
  const dir = writeProject(tempDir("inside"), film, timeline, { cues: false });
  assert.equal((await vid2(dir, "film", "score")).exit, 0);
  assert.equal((await vid2(dir, "film", "check")).exit, 0, "the timeline alone looks fine");
  assert.equal((await vid2(dir, "film", "ship", "--render")).exit, 6);
  const found = (shipStatus(dir, "C8")["measured"].readings as { shot: string; visible: boolean; seenS: number }[]).map((r) => [r.shot, r.visible]);
  assert.deepEqual(found, [["open", false], ["ask", false], ["chart", true], ["end", true]]);
  assert.ok((shipStatus(dir, "C8")["measured"].readings as { seenS: number }[])[2]!.seenS >= 3.8, "the caption is followed across the cut");
});

void test("a covered last word, text over text, clipped text and tiny groups fail; shadowed text on footage and typing pass", { timeout: 600_000 }, async (t) => {
  if (!requireFfmpeg(t)) return;
  const film = goodFilm(); const timeline = goodTimeline(film); const scenes = timeline["scenes"];
  // Covers the last word but for its first letters.
  scenes[0].layers.push({ type: "shape", shape: "rect", x: 610, y: 300, width: 900, height: 200, color: "#F3EFE6" });
  scenes[1].layers.push({ ...scenes[1].layers[1], text: "Overlapping words here", x: 220 });
  scenes[2].layers[1] = { type: "stage", nodes: [{ kind: "group", key: "g", clip: { x: 0, y: 200, width: 460, height: 400 } }, { kind: "text", key: "t", parent: "g", text: "Here is the chart", size: 110, x: 200, y: 400, anchorX: 0, color: "#1D1B18" }] };
  // White type with a dark shadow over bright, moving footage.
  timeline["sources"].clip = { type: "video", path: "media/clip.mp4" };
  film["assets"].push({ path: "media/clip.mp4", what: "Test pattern", origin: "own", license: "own" }); film["shots"][3].truth = { kind: "live" };
  scenes[3].layers = [{ type: "media", source: "clip" }, { ...scenes[3].layers[1], color: "#FFFFFF", weight: "black", shadow: { color: "#000000FF", blur: 14, y: 2 } }];
  const dir = writeProject(tempDir("words"), film, timeline, { cues: false });
  await run("ffmpeg", ["-y", "-v", "error", "-f", "lavfi", "-i", "testsrc2=s=640x360:d=3,lutyuv=y=val/3+150", join(dir, "media/clip.mp4")]);
  await vid2(dir, "film", "score");
  assert.equal((await vid2(dir, "film", "ship", "--render")).exit, 6);
  assert.deepEqual((shipStatus(dir, "C8")["measured"].readings as { shot: string; visible: boolean }[]).map((r) => [r.shot, r.visible]), [["open", false], ["ask", false], ["chart", false], ["end", true]], JSON.stringify(shipStatus(dir, "C8")));

  const typed = goodFilm(); const honest = goodTimeline(typed);
  for (const [i, style] of ["type", "drop", "rise"].entries()) honest["scenes"][i].layers[1] = { type: "kinetic", x: 200, y: 400, align: "left", size: 110, color: "#1D1B18", enter: { style, glyphStagger: "0.01s", stagger: "0.02s" }, states: [{ at: 0, text: typed["shots"][i].caption }] };
  honest["scenes"][3].layers.push({ type: "text", text: "small", size: 60, x: 1500, y: 700, animation: "none", color: "#1D1B18" });
  const other = writeProject(tempDir("typed"), typed, honest, { cues: false });
  await vid2(other, "film", "score");
  const shipped = await vid2(other, "film", "ship", "--render");
  assert.equal(shipped.exit, 0, JSON.stringify((shipped.reply["error"]?.details?.report?.checks ?? []).filter((c: { status: string }) => c.status === "fail")));
});

void test("words that flicker into view are measured by how long they stay", { timeout: 600_000 }, async (t) => {
  if (!requireFfmpeg(t)) return;
  const film = goodFilm(); const timeline = goodTimeline(film);
  const cover = (start: string, end: string): object => ({ type: "shape", shape: "rect", x: 0, y: 250, width: 1920, height: 300, color: "#F3EFE6", start, end });
  timeline["scenes"][2].layers.push(cover("0s", "1s"), cover("1.4s", "2.8s"), cover("3.2s", "4s"));
  const dir = writeProject(tempDir("flicker"), film, timeline, { cues: false });
  await vid2(dir, "film", "score");
  assert.equal((await vid2(dir, "film", "ship", "--render")).exit, 6);
  assert.match(shipStatus(dir, "C8")["detail"].join(), /shot chart: caption "Here is the chart" is uncovered for 0\.[345]/);
  assert.equal(shipStatus(dir, "C8")["detail"].length, 1);
});

void test("ship refuses to render over a source nobody listed, or into a capture folder", async (t) => {
  if (!requireFfmpeg(t)) return;
  const film = goodFilm(); film["output"] = "media/clip.mp4"; const timeline = goodTimeline(film);
  timeline["sources"].clip = { type: "video", path: "media/clip.mp4" }; timeline["scenes"][1].layers.unshift({ type: "media", source: "clip" });
  const dir = writeProject(tempDir("clash"), film, timeline);
  await run("ffmpeg", ["-y", "-v", "error", "-f", "lavfi", "-i", "testsrc=s=320x180:d=3", join(dir, "media/clip.mp4")]);
  const reply = await vid2(dir, "film", "ship", "--render");
  assert.equal(reply.exit, 2);
  assert.match(reply.reply["error"].message, /would be overwritten/);
  film["output"] = "take.vid2cap/footage.mp4"; film["assets"].push({ path: "take.vid2cap", what: "Recording", origin: "own", license: "own" });
  const inside = await vid2(writeProject(tempDir("clash"), film, goodTimeline(film)), "film", "ship", "--render");
  assert.deepEqual([inside.exit, /would be overwritten/.test(inside.reply["error"].message)], [2, true]);
});
