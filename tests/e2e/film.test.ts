/* eslint-disable @typescript-eslint/no-unsafe-member-access -- tests edit authored JSON freely */
/** vid2 film through the CLI up to the render. Rendered films are in tests/films/ (npm run test:films). */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { requireFfmpeg, tempDir } from "../helpers.ts";
import { goodFilm, goodTimeline, shipReport as report, shipStatus as status, vid2, writeProject } from "../film-helpers.ts";

void test("a film is scored and checked, and nothing passes or gets signed before a render", async (t) => {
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
