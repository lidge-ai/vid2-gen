/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-argument, @typescript-eslint/no-unsafe-call -- tests edit authored JSON freely */
/** vid2 film from an empty folder to a shipped, signed film through the CLI, then the failures only a rendered file can show. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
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

void test("score, check, ship and sign off one film", { timeout: 170_000 }, async (t) => {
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

  // Checks never approve; a person does, for this file only.
  assert.equal((await vid2(dir, "film", "ship", "--signed")).exit, 6);
  assert.equal((await vid2(dir, "film", "signoff")).exit, 2);
  assert.equal((await vid2(dir, "film", "signoff", "--by", "Mina", "--words", "Good to post")).exit, 0);
  assert.equal((await vid2(dir, "film", "ship", "--signed")).exit, 0);

  // Any edit after the render is caught, and a new render makes the approval stale.
  const timeline = goodTimeline(film); timeline["scenes"][0].layers[0].color = "#0B7A53";
  writeFileSync(join(dir, "timeline.json"), JSON.stringify(timeline));
  assert.equal((await vid2(dir, "film", "ship")).exit, 6);
  assert.match(status(dir, "F1")["detail"].join(), /changed after the render/);
  assert.equal((await vid2(dir, "film", "signoff", "--by", "Mina", "--words", "yes")).exit, 6, "a failed film cannot be approved");
  await vid2(dir, "film", "ship", "--render");
  assert.equal(report(dir)["human"].status, "stale");
});

void test("ship measures what the timeline cannot promise", { timeout: 170_000 }, async (t) => {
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
  // The same failures are not visible to the check that runs before a render.
  assert.equal((await vid2(dir, "film", "check")).exit, 0);
});
