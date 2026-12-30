/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-argument, @typescript-eslint/no-unsafe-call -- tests edit authored JSON freely */
/** One finished film from score to sign-off. Runs in the CI films job and on Windows. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { requireFfmpeg, tempDir } from "../helpers.ts";
import { goodFilm, goodTimeline, shipStatus as status, vid2, writeProject } from "../film-helpers.ts";

void test("render, ship and sign off one film", { timeout: 600_000 }, async (t) => {
  if (!requireFfmpeg(t)) return;
  const film = goodFilm(); film["assets"] = [];
  const dir = writeProject(tempDir("ship"), film, goodTimeline(film), { cues: false });
  assert.equal((await vid2(dir, "film", "score")).exit, 0);
  const shipped = await vid2(dir, "film", "ship", "--render");
  assert.equal(shipped.exit, 0, JSON.stringify(shipped.reply["error"]?.details?.report?.checks?.filter((c: { status: string }) => c.status === "fail" || c.status === "not_run")));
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
