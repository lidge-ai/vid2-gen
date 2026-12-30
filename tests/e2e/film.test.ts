/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-argument, @typescript-eslint/no-unsafe-call -- tests edit authored JSON freely */
/** vid2 film from an empty folder to a shipped, signed film through the CLI, then the failures only a rendered file can show. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { run } from "../../src/shared/exec.ts";
import { requireFfmpeg, tempDir } from "../helpers.ts";
import { FAKE_MUSIC2, goodFilm, goodTimeline, writeProject } from "../film-helpers.ts";

const cli = resolve(import.meta.dirname, "../../src/cli/index.ts");
type Json = ReturnType<typeof goodFilm>;
async function vid2(cwd: string, ...args: string[]): Promise<{ exit: number | null; reply: Json }> {
  const r = await run(process.execPath, [cli, ...args, "--json"], { cwd, env: { ...process.env, MUSIC2_BIN: FAKE_MUSIC2 } });
  return { exit: r.code, reply: JSON.parse(r.stdout.toString("utf8")) as Json };
}
const report = (dir: string): Json => JSON.parse(readFileSync(join(dir, "qa/ship.json"), "utf8")) as Json;
const status = (dir: string, id: string): Json => (report(dir)["checks"] as Json[]).find((c) => c["id"] === id)!;

void test("score, check, ship and sign off one film", { timeout: 600_000 }, async (t) => {
  if (!requireFfmpeg(t)) return;
  const film = goodFilm(); film["assets"] = [];
  const dir = writeProject(tempDir("ship"), film, goodTimeline(film), { cues: false });
  assert.equal((await vid2(dir, "film", "check")).exit, 6, "no cue sheet yet");
  assert.equal((await vid2(dir, "film", "score")).exit, 0);
  assert.equal((await vid2(dir, "film", "check")).exit, 0);

  const unrendered = await vid2(dir, "film", "ship");
  assert.deepEqual([unrendered.exit, unrendered.reply["error"].code, report(dir)["status"]], [3, "E_CAPABILITY", "incomplete"]);
  assert.equal(status(dir, "F1")["status"], "not_run");
  assert.equal((await vid2(dir, "film", "signoff", "--by", "A", "--words", "yes")).exit, 2, "nothing to sign yet");

  const shipped = await vid2(dir, "film", "ship", "--render");
  assert.equal(shipped.exit, 0, JSON.stringify(shipped.reply["error"]?.details?.report?.checks?.filter((c: Json) => c["status"] === "fail" || c["status"] === "not_run")));
  const data = shipped.reply["data"];
  assert.deepEqual([data.status, data.human.status], ["pass", "pending"]);
  assert.ok(data.notChecked.length >= 4);
  assert.match(data.evidence.video, /^[0-9a-f]{64}$/);
  assert.ok(existsSync(join(dir, "qa/film/contact.png")) && existsSync(join(dir, "qa/film/phone/03-chart.png")));
  assert.equal(status(dir, "G5")["status"], "pass");

  // Checks never approve; a person does, for this file only. The project may move.
  assert.equal((await vid2(dir, "film", "signoff")).exit, 2);
  assert.equal((await vid2(dir, "film", "signoff", "--by", "Mina", "--words", "Good to post")).exit, 0);
  const moved = `${dir}-moved`; renameSync(dir, moved);
  assert.equal((await vid2(moved, "film", "ship", "--signed")).exit, 0, "a moved project keeps its result");

  // An edit after the render is caught, and a failed film cannot be approved.
  const timeline = goodTimeline(film); timeline["scenes"][0].layers[0].color = "#0B7A53";
  writeFileSync(join(moved, "timeline.json"), JSON.stringify(timeline));
  assert.equal((await vid2(moved, "film", "ship", "--signed")).exit, 6);
  assert.match(status(moved, "F1")["detail"].join(), /changed after the render/);
  assert.equal((await vid2(moved, "film", "signoff", "--by", "Mina", "--words", "yes")).exit, 6);
});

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
    assert.equal(status(dir, id)["status"], "fail", id);
    assert.match(status(dir, id)["detail"].join(), says);
  }
  assert.match(status(dir, "G1")["detail"].join(), /not the file vid2 film score rendered/);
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
  const hidden = status(dir, "C8")["detail"].join("\n");
  for (const shot of ["open", "ask", "chart"]) assert.match(hidden, new RegExp(`shot ${shot}: caption`));
  assert.doesNotMatch(hidden, /shot end/);
  assert.match(status(dir, "F3")["detail"].join(), /Black interval 4/);
});

void test("a score vid2 did not make is never overwritten", async (t) => {
  if (!requireFfmpeg(t)) return;
  const film = goodFilm();
  const dir = writeProject(tempDir("mine"), film, goodTimeline(film), { cues: false });
  writeFileSync(join(dir, "media/score.wav"), "my own recording");
  assert.equal((await vid2(dir, "film", "score")).exit, 2);
  assert.equal(readFileSync(join(dir, "media/score.wav"), "utf8"), "my own recording");
  assert.equal((await vid2(dir, "film", "init", ".", "--force")).exit, 2, "an existing film is never scaffolded over");
});
