/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-return -- tests edit authored JSON freely */
/** One finished film passes the static gates; each rule fails when its one thing is broken. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { writeFileSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { tempDir } from "../../tests/helpers.ts";
import { goodFilm, goodTimeline, writeProject } from "../../tests/film-helpers.ts";
import { checkFilm, loadProject } from "./index.ts";

type Json = ReturnType<typeof goodFilm>;
async function run(change: (film: Json, timeline: Json) => void = () => {}, after: (dir: string) => void = () => {}) {
  const film = goodFilm(); const timeline = goodTimeline(film);
  change(film, timeline);
  const dir = writeProject(tempDir("film"), film, timeline);
  after(dir);
  const report = await checkFilm(await loadProject(dir, dir));
  return { report, of: (id: string) => report.checks.find((c) => c.id === id)! };
}

void test("a finished film passes, and nothing measured is claimed before a render", async () => {
  const { report } = await run();
  assert.deepEqual(report.checks.filter((c) => c.status !== "pass" && c.status !== "not_applicable"), []);
  assert.equal(report.status, "pass");
  assert.equal(report.checks.some((c) => c.id.startsWith("F") || c.id === "E6" || c.id === "G5"), false);
});

const layer = (t: Json, scene: number, i = 1): Json => t["scenes"][scene].layers[i];
const footage = (t: Json, scene: number, speed = 1): void => { t["sources"].clip = { type: "video", path: "media/clip.mp4" }; t["scenes"][scene].layers.unshift({ type: "media", source: "clip", speed }); };
const own = (f: Json): void => { f["assets"].push({ path: "media/clip.mp4", what: "Recording", origin: "own", license: "own" }); };

const broken: [string, string, RegExp, (f: Json, t: Json) => void][] = [
  ["A1", "an unlisted file", /score\.wav is used but not in assets/, (f) => { f["assets"] = []; }],
  ["A2", "a non-commercial licence", /does not allow a commercial film/, (f) => { f["assets"].push({ path: "media/score.wav", what: "x", origin: "public", license: "CC-BY-NC-4.0", url: "https://example.com", credit: "A" }); }],
  ["A2", "a licence nobody knows", /not recognised/, (f) => { f["assets"].push({ path: "media/score.wav", what: "x", origin: "public", license: "found on the web", url: "https://example.com" }); }],
  ["A2", "attribution without a credit", /needs url and credit/, (f) => { f["assets"].push({ path: "media/score.wav", what: "x", origin: "public", license: "CC-BY-4.0", url: "https://example.com" }); }],
  ["A2", "generated media without its terms", /generator and terms/, (f) => { f["assets"].push({ path: "media/score.wav", what: "x", origin: "ai-generated", license: "own" }); }],
  ["A3", "a file swapped after its licence was recorded", /changed since/, (f) => { f["assets"][0].sha256 = "0".repeat(64); }],
  ["B1", "a placeholder in the manifest", /brief\.audience/, (f) => { f["brief"].audience = "TODO who"; }],
  ["B1", "a placeholder on screen", /timeline text/, (_f, t) => { t["scenes"][0].layers.push({ type: "text", text: "TODO tagline", y: 900, animation: "none" }); }],
  ["B2", "a list of features as the claim", /list of features/, (f) => { f["brief"].claim = "Charts, tables, maps, exports"; }],
  ["B3", "a film too long for its target", /allowed 6-140 s/, (f, t) => { f["shots"][2].bars = 64; f["shots"][1].bars = 64; f["shots"][0].bars = 64; [0, 1, 2].forEach((i) => { t["scenes"][i].duration = "64bar"; }); }],
  ["C1", "a caption that is not on screen", /never appears complete/, (_f, t) => { layer(t, 1).text = "Some table"; }],
  ["C2", "a caption that flashes by", /needs 0\.\d s/, (_f, t) => { layer(t, 2).end = "0.5s"; }],
  ["C3", "a caption too small for a phone", /needs 14 pt/, (_f, t) => { layer(t, 1).size = 50; }],
  ["C4", "a caption under the platform's buttons", /safe area/, (_f, t) => { layer(t, 1).x = 10; }],
  ["C5", "tiny print", /under 9 pt/, (_f, t) => { t["scenes"][0].layers.push({ type: "text", text: "tiny print", size: 20, y: 900, animation: "none" }); }],
  ["D1", "footage called a drawing", /not graphic/, (f, t) => { footage(t, 1); own(f); }],
  ["D1", "a capture without footage", /shows no footage/, (f) => { f["shots"][1].truth = { kind: "capture" }; }],
  ["D2", "undeclared fast footage", /plays at 4x/, (f, t) => { footage(t, 1, 4); own(f); f["shots"][1].truth = { kind: "capture" }; }],
  ["D3", "fast footage without a label", /needs truth\.label/, (f, t) => { footage(t, 1, 4); own(f); f["shots"][1].truth = { kind: "capture", speed: 4 }; }],
  ["D3", "a label that is not shown", /not on screen/, (f) => { f["shots"][1].truth = { kind: "simulated", label: "Simulated screen" }; }],
  ["D3", "a label that says nothing", /does not say/, (f) => { f["shots"][1].truth = { kind: "simulated", label: "Any table works" }; }],
  ["E1", "a scene of the wrong length", /planned/, (_f, t) => { t["scenes"][1].duration = "2bar"; }],
  ["E1", "a scene nobody planned", /belongs to no shot/, (_f, t) => { t["scenes"].push({ id: "extra", duration: "1bar" }); }],
  ["E2", "eight seconds before the point", /first appears at 8\.0 s/, (f, t) => { f["shots"][0] = { ...f["shots"][0], shows: ["problem"], bars: 4 }; t["scenes"][0].duration = "4bar"; }],
  ["E3", "a result still in progress", /still running/, (f) => { f["shots"][2].endState = "The agent is working"; }],
  ["E3", "no payoff", /no shot has the role payoff/, (f) => { f["shots"][2].role = "proof"; }],
  ["E4", "a long logo ending", /end card holds 4\.0 s/, (f, t) => { f["shots"][3].bars = 2; t["scenes"][3].duration = "2bar"; }],
  ["G2", "a hand-typed grid", /beat\.map/, (_f, t) => { t["beat"] = { bpm: 120 }; }],
  ["G3", "a drop with nothing to see", /drop reveal/, (f) => { f["shots"][2].cues[0].beat = 3; }],
];
for (const [id, name, says, change] of broken) void test(`${id} catches ${name}`, async () => {
  const { of } = await run(change);
  assert.equal(of(id).status, id === "C5" ? "warn" : "fail", JSON.stringify(of(id)));
  assert.match(of(id).detail.join("\n"), says);
});

void test("the same film with a label on screen passes disclosure", async () => {
  const { of } = await run((f, t) => { footage(t, 1, 4); own(f); f["shots"][1].truth = { kind: "capture", speed: 4, label: "4x speed" };
    t["scenes"][1].layers.push({ type: "text", text: "4x speed", size: 60, x: 1700, y: 1000, align: "right", animation: "none" }); });
  assert.deepEqual(["D1", "D2", "D3"].map((id) => of(id).status), ["pass", "pass", "pass"]);
});

void test("G1 names what the song moved, and a missing cue sheet is not run rather than passed", async () => {
  const moved = await run(undefined, (dir) => { const p = join(dir, "music/cues.json"); const s = JSON.parse(readFileSync(p, "utf8")) as Json; s["markers"][0].beat = 2; writeFileSync(p, JSON.stringify(s)); });
  assert.match(moved.of("G1").detail.join(), /markers\.reveal: planned drop at bar 3 beat 1, song has drop at bar 3 beat 2/);
  const none = await run((_f, t) => { t["beat"] = { bpm: 120 }; }, (dir) => { writeFileSync(join(dir, "music/cues.json"), "{}"); });
  assert.equal(none.report.status, "fail");
  assert.match(none.of("E1").detail.join(), /invalid cue sheet/);
});
