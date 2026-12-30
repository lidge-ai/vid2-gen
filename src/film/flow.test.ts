/* eslint-disable @typescript-eslint/no-unsafe-member-access -- tests edit authored JSON freely */
/** Planning, routing, scaffolding and the two-way link with the song, using the stand-in music2. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { requireFfmpeg, tempDir } from "../../tests/helpers.ts";
import { FAKE_MUSIC2, goodFilm, goodTimeline, writeProject } from "../../tests/film-helpers.ts";
import { compareSheets, music2Status, parseCueSheet } from "../score/index.ts";
import { TimelineSchema, resolveTimeline } from "../timeline/index.ts";
import { countFlashes } from "./measure.ts";
import { fitForm } from "./route.ts";
import { readingSeconds } from "./text.ts";
import { checkFilm, choices, filmSheet, formById, forms, initFilm, loadProject, MOODS, parseFilm, PLACES, recipeById, RECIPES, renderBible, routeFilm, scoreFilm, SUBJECTS, syncFilm, targets } from "./index.ts";

type Json = ReturnType<typeof goodFilm>;
const engine = { env: { ...process.env, MUSIC2_BIN: FAKE_MUSIC2 } };
const json = (path: string): Json => JSON.parse(readFileSync(path, "utf8")) as Json;
const code = (c: string) => (e: unknown) => (e as { code?: string }).code === c;

void test("shots become sections, with cues and silences on the song's bars", () => {
  const sheet = filmSheet(parseFilm(goodFilm(), "t"));
  assert.deepEqual(sheet.sections.map((s) => [s.id, s.bar, s.bars, s.startS]), [["open", 1, 1, 0], ["ask", 2, 1, 2], ["chart", 3, 2, 4], ["end", 5, 1, 8]]);
  assert.deepEqual(sheet.markers.map((m) => [m.id, m.bar, m.atS]), [["reveal", 3, 4], ["stamp", 5, 8]]);
  assert.deepEqual(sheet.silences.map((s) => [s.bar, s.beat, s.startS, s.endS]), [[2, 4, 3.5, 4]]);
  assert.equal(sheet.durationS, 10);
});

void test("a cue sheet is a beat map whose markers the timeline can name", () => {
  const dir = writeProject(tempDir("grid"), goodFilm(), {});
  const parse = (extra: Json) => TimelineSchema.parse({ version: 1, output: { fps: 30 }, beat: { map: "music/cues.json" }, scenes: [{ id: "a", duration: "5bar" }], audio: { cues: [{ at: { marker: "reveal" }, sfx: "preset:click" }] }, ...extra });
  const t = resolveTimeline(parse({}), { baseDir: dir });
  assert.deepEqual([t.markers["reveal"]!.frame, t.markers["breath"]!.frame, t.audio!.cues[0]!.frame, t.totalFrames], [120, 105, 120, 300]);
  assert.throws(() => resolveTimeline(parse({ markers: { reveal: "1s" } }), { baseDir: dir }), /defined in the timeline and in the cue sheet/);
});

void test("cue sheets with gaps, clashes or positions past the end are refused", () => {
  const base = { kind: "cue-sheet", version: 1, bpm: 120, bars: 2, sections: [{ id: "a", role: "hook", bar: 1, bars: 2 }] };
  const bad: Json[] = [{ sections: [{ id: "a", role: "hook", bar: 2, bars: 1 }] }, { bars: 3 }, { markers: [{ id: "x", kind: "hit", bar: 4 }] }, { markers: [{ id: "x", kind: "hit", bar: 1, beat: 5 }] },
    { markers: [{ id: "x", kind: "hit", bar: 1 }, { id: "x", kind: "hit", bar: 2 }] }, { silences: [{ id: "s", bar: 2, beat: 4, beats: 2 }] }, { bpm: 10 }, { extra: 1 }];
  for (const change of bad) assert.throws(() => parseCueSheet({ ...base, ...change }, "t"), code("E_SCHEMA"), JSON.stringify(change));
});

void test("every route leads to a project whose shots fit the target", () => {
  for (const place of Object.keys(PLACES)) for (const subject of Object.keys(SUBJECTS)) for (const mood of Object.keys(MOODS)) {
    const route = routeFilm({ place, subject, mood });
    const target = targets().find((t) => t.id === route.target)!;
    assert.ok(route.seconds >= target.durationS.min && route.seconds <= target.durationS.max, `${place} ${subject} ${mood}: ${route.seconds}`);
    assert.equal(route.genre === null, target.sound === "none");
  }
  assert.throws(() => routeFilm({ place: "cinema", subject: "product" }), code("E_INPUT"));
  assert.throws(() => routeFilm({ place: "x", subject: "product", seconds: 600 }), code("E_INPUT"));
  assert.deepEqual(fitForm(formById("result-first"), 120, 4, 8), [1, 1, 1, 1, 1, 1]);
  assert.equal(fitForm(formById("result-first"), 120, 4, 40).reduce((a, b) => a + b), 20);
});

void test("every form scaffolds a valid draft that the check refuses only for what is still open", async () => {
  for (const form of forms()) {
    const dir = join(tempDir("init"), "film");
    await initFilm(dir, { target: form.id === "silent-loop" ? "web-loop" : "vertical-safe", form: form.id, genre: "none", title: "Draft", seconds: 12 });
    const report = await checkFilm(await loadProject(dir, dir));
    assert.deepEqual(report.checks.filter((c) => c.status === "fail").map((c) => c.id), ["B1"], form.id);
    await assert.rejects(initFilm(dir, { target: "x-landscape", form: form.id, title: "Again" }), /not empty/);
  }
});

void test("choices and recipes are complete, and recipe fragments validate", () => {
  for (const c of choices()) assert.ok(c.options.length >= 3 && c.options.every((o) => o.use && o.avoid), c.topic);
  const known = new Set("A1 A2 A3 B1 B2 B3 C1 C2 C3 C4 C5 C6 D1 D2 D3 E1 E2 E3 E4 E5 E6 E7 F1 F2 F3 F4 F5 G1 G2 G3 G4 G5 G6 G7 C7 C8".split(" "));
  for (const r of RECIPES) {
    assert.ok(r.checks.every((c) => known.has(c)), r.id);
    if (r.layers) TimelineSchema.parse({ version: 1, scenes: [{ id: "a", duration: 1, layers: r.layers }] });
    if (r.film) { const film = goodFilm(); film["shots"][1].silences = []; Object.assign(film["shots"][2], r.film); parseFilm(film, r.id); }
  }
  assert.throws(() => recipeById("nope"), code("E_INPUT"));
});

void test("score composes once, keeps an edited song, and refuses a song that no longer fits", async (t) => {
  if (!requireFfmpeg(t)) return;
  const film = goodFilm(); film["assets"] = [];
  const dir = writeProject(tempDir("score"), film, goodTimeline(film), { cues: false });
  const load = () => loadProject(dir, dir);
  const first = await scoreFilm(await load(), { music2: engine });
  assert.equal(first.composed, true);
  assert.deepEqual(first.warnings, []);
  assert.ok(first.reading.accents.every((a) => a.heard) && first.reading.silences.every((s) => s.quiet));
  assert.equal(json(join(dir, "film.json"))["assets"][0].origin, "music2");
  assert.equal((await scoreFilm(await load(), { music2: engine })).composed, false);

  // The composer makes the payoff a bar longer: the cut follows, then everything agrees again.
  const song = join(dir, "music/song.json"); const s = json(song);
  s["sheet"].bars = 6; s["sheet"].sections[2].bars = 3; s["sheet"].sections[3].bar = 6; s["sheet"].markers[1].bar = 6;
  writeFileSync(song, JSON.stringify(s));
  await assert.rejects(scoreFilm(await load(), { music2: engine }), /disagree/);
  const dry = await syncFilm(await load(), { dryRun: true, music2: engine });
  assert.deepEqual(dry.changes.map((c) => [c.shot, c.field, c.from, c.to]), [["chart", "bars", 2, 3]]);
  assert.equal(json(join(dir, "film.json"))["shots"][2].bars, 2);
  assert.deepEqual((await syncFilm(await load(), { music2: engine })).manual, []);
  assert.equal(json(join(dir, "timeline.json"))["scenes"][2].duration, "3bar");
  await scoreFilm(await load(), { music2: engine });
  assert.equal((await checkFilm(await load())).status, "pass");

  // A shot cut into several scenes is reported, not guessed.
  const t2 = json(join(dir, "timeline.json")); t2["scenes"][2].duration = "6s"; writeFileSync(join(dir, "timeline.json"), JSON.stringify(t2));
  s["sheet"].bars = 5; s["sheet"].sections[2].bars = 2; s["sheet"].sections[3].bar = 5; s["sheet"].markers[1].bar = 5; writeFileSync(song, JSON.stringify(s));
  assert.match((await syncFilm(await load(), { music2: engine })).manual.join(), /chart is now 2 bars/);
  s["sheet"].sections[0].id = "intro"; writeFileSync(song, JSON.stringify(s));
  await assert.rejects(syncFilm(await load(), { music2: engine }), /not the film's shots/);
});

void test("music2 problems keep their meaning", async () => {
  assert.deepEqual(await music2Status({ env: { PATH: "" } }).then((s) => [s.available, s.scores]), [false, false]);
  const old = await music2Status({ env: { ...engine.env, FAKE_MUSIC2_OLD: "1" } });
  assert.deepEqual([old.available, old.scores], [true, false]);
  assert.match(old.reason!, /update music2-gen/);
  const film = goodFilm(); film["score"].genre = "polka";
  const dir = writeProject(tempDir("polka"), film, goodTimeline(film), { cues: false });
  await assert.rejects(scoreFilm(await loadProject(dir, dir), { music2: engine }), (e: unknown) => code("E_INPUT")(e) && /unknown genre/.test((e as Error).message));
  await assert.rejects(scoreFilm(await loadProject(dir, dir), { music2: { env: { PATH: "" } } }), code("E_CAPABILITY"));
});

void test("comparison ignores extra song cues and names missing ones", () => {
  const plan = filmSheet(parseFilm(goodFilm(), "t"));
  assert.deepEqual(compareSheets(plan, { ...plan, markers: [...plan.markers, { id: "fill", kind: "hit", bar: 1, beat: 2 }] }), []);
  assert.deepEqual(compareSheets(plan, { ...plan, bpm: 122, silences: [] }).map((d) => d.path), ["bpm", "silences.breath"]);
});

void test("flashes count pairs of opposing changes inside one second", () => {
  const steps = (n: number) => Array.from({ length: 60 }, (_, i) => (Math.floor(i / n) % 2 ? 0.9 : 0.1));
  assert.ok(countFlashes(steps(3), 30).max > 3);
  assert.ok(countFlashes(steps(10), 30).max <= 3);
  assert.equal(countFlashes(Array.from({ length: 60 }, (_, i) => i / 60), 30).max, 0);
  assert.equal(countFlashes(Array.from({ length: 60 }, (_, i) => 0.5 + 0.03 * (i % 2)), 30).max, 0);
});

void test("reading time follows the script", () => {
  assert.equal(readingSeconds("Go"), 5 / 6);
  assert.equal(readingSeconds("a".repeat(40)), 2);
  assert.equal(readingSeconds("가".repeat(24)), 2);
});

void test("the bible shows what film.json says", () => {
  const text = renderBible(parseFilm(goodFilm(), "t"), targets().find((t) => t.id === "x-landscape")!);
  for (const needle of ["Paste a table, get a chart.", "| chart | 4.0-8.0 | payoff |", "drop at 1.1", "1 beat silent from 1.4", "media/score.wav"]) assert.ok(text.includes(needle), needle);
});
