/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-return -- tests edit authored JSON freely */
/** One finished film passes the static gates; each rule fails when its one thing is broken. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { writeFileSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { tempDir } from "../../tests/helpers.ts";
import { goodFilm, goodTimeline, writeProject } from "../../tests/film-helpers.ts";
import { loadContext } from "./context.ts";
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
  ["A2", "a non-commercial licence", /does not allow a commercial film/, (f) => { f["assets"].push({ path: "media/other.mp3", what: "x", origin: "public", license: "CC-BY-NC-4.0", url: "https://example.com", credit: "A" }); }],
  ["A2", "a licence nobody knows", /not recognised/, (f) => { f["assets"].push({ path: "media/other.mp3", what: "x", origin: "public", license: "found on the web", url: "https://example.com" }); }],
  ["A2", "attribution without a credit", /needs url and credit/, (f) => { f["assets"].push({ path: "media/other.mp3", what: "x", origin: "public", license: "CC-BY-4.0", url: "https://example.com" }); }],
  ["A2", "generated media without its terms", /generator and terms/, (f) => { f["assets"].push({ path: "media/other.mp3", what: "x", origin: "ai-generated", license: "own" }); }],
  ["A3", "a file swapped after its licence was recorded", /changed since/, (f) => { f["assets"][0].sha256 = "0".repeat(64); }],
  ["A1", "a voice made by a provider", /generated:voice-elevenlabs/, (_f, t) => { t["audio"].voice = [{ tts: { text: "Hello" }, at: 0 }]; }],
  ["A1", "a sound made by a provider", /generated:sfx-elevenlabs/, (_f, t) => { t["audio"].cues = [{ at: 0, sfx: "elevenlabs:boom" }]; }],
  ["A2", "a non-commercial licence with loose spelling", /does not allow a commercial film/, (f) => { f["assets"].push({ path: "media/other.mp3", what: "x", origin: "licensed", license: "cc by-nc 4.0", url: "https://example.com" }); }],
  ["B1", "a placeholder in the manifest", /brief\.audience/, (f) => { f["brief"].audience = "TODO who"; }],
  ["B1", "a placeholder on screen", /timeline text/, (_f, t) => { t["scenes"][0].layers.push({ type: "text", text: "TODO tagline", y: 900, animation: "none" }); }],
  ["B2", "a list of features as the claim", /list of features/, (f) => { f["brief"].claim = "Charts, tables, maps, exports"; }],
  ["B3", "a film too long for its target", /allowed 6-140 s/, (f, t) => { f["shots"][2].bars = 64; f["shots"][1].bars = 64; f["shots"][0].bars = 64; [0, 1, 2].forEach((i) => { t["scenes"][i].duration = "64bar"; }); }],
  ["C1", "a caption that is not on screen", /never appears complete/, (_f, t) => { layer(t, 1).text = "Some table"; }],
  ["C1", "a fully transparent caption", /never appears complete/, (_f, t) => { layer(t, 1).color = "#1D1B1800"; }],
  ["C1", "a word that only looks alike", /never appears complete/, (f, t) => { f["shots"][1].caption = "Your data is safe"; layer(t, 1).text = "Your data is unsafe"; }],
  ["C1", "a caption without words", /never appears complete/, (f, t) => { f["shots"][1].caption = "→"; layer(t, 1).text = "→"; }],
  ["C1", "a caption that only exists while its scene slides in", /never appears complete|needs/, (_f, t) => { t["scenes"][0].duration = "3s"; t["scenes"][0].transition = { type: "slideleft", duration: "1s" }; layer(t, 1).end = "1s"; }],
  ["C2", "a caption that flashes by", /needs 0\.\d s/, (_f, t) => { layer(t, 2).end = "0.5s"; }],
  ["C3", "a caption too small for a phone", /needs 14 pt/, (_f, t) => { layer(t, 1).size = 50; }],
  ["C3", "a caption shrunk by its group", /needs 14 pt/, (_f, t) => { t["scenes"][1].layers[1] = { type: "stage", nodes: [{ kind: "group", key: "g", x: 200, y: 400, scale: 0.2 }, { kind: "text", key: "t", parent: "g", text: "Any table works", size: 110, anchorX: 0, color: "#1D1B18" }] }; }],
  ["C4", "a caption under the platform's buttons", /safe area/, (_f, t) => { layer(t, 1).x = 10; }],
  ["C4", "a long caption that wraps past the bottom", /safe area/, (f, t) => { const long = "Any table with rows and columns works here at once"; f["shots"][1].caption = long; Object.assign(layer(t, 1), { text: long, y: 980, maxWidth: 700 }); }],
  ["C5", "other text under the buttons", /sit where the platform puts buttons/, (_f, t) => { t["scenes"][0].layers.push({ type: "text", text: "edge note", size: 60, x: 5, y: 20, align: "left", animation: "none" }); }],
  ["C7", "letters the font does not have", /no letter for/, (f, t) => { f["shots"][1].caption = "표를 붙여 넣기"; layer(t, 1).text = "표를 붙여 넣기"; }],
  ["C5", "tiny print", /under 9 pt/, (_f, t) => { t["scenes"][0].layers.push({ type: "text", text: "tiny print", size: 20, y: 900, animation: "none" }); }],
  ["D1", "footage called a drawing", /not graphic/, (f, t) => { footage(t, 1); own(f); }],
  ["D1", "a capture without footage", /shows no footage/, (f) => { f["shots"][1].truth = { kind: "capture" }; }],
  ["D1", "footage as a scene background", /not graphic/, (f, t) => { t["sources"].clip = { type: "video", path: "media/clip.mp4" }; t["scenes"][1].background = "clip"; own(f); }],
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
  ["G1", "music in a film without a score", /plays music/, (f, t) => { f["score"] = { engine: "none", bpm: 120, reason: "quiet" }; for (const s of f["shots"]) { s.cues = []; s.silences = []; } t["beat"] = { bpm: 120 }; }],
  ["G2", "a hand-typed grid", /beat\.map/, (_f, t) => { t["beat"] = { bpm: 120 }; }],
  ["G3", "a drop with nothing to see", /drop reveal/, (f) => { f["shots"][2].cues[0].beat = 3; }],
];
for (const [id, name, says, change] of broken) void test(`${id} catches ${name}`, async () => {
  const { of } = await run(change);
  assert.equal(of(id).status, id === "C5" || id === "G3" ? "warn" : "fail", JSON.stringify(of(id)));
  assert.match(of(id).detail.join("\n"), says);
});

void test("the same film with a label on screen passes disclosure", async () => {
  const { of } = await run((f, t) => { footage(t, 1, 4); own(f); f["shots"][1].truth = { kind: "capture", speed: 4, label: "4x speed" };
    t["scenes"][1].layers.push({ type: "text", text: "4x speed", size: 60, x: 1700, y: 940, align: "right", animation: "none" }); });
  assert.deepEqual(["D1", "D2", "D3"].map((id) => of(id).status), ["pass", "pass", "pass"]);
});

void test("G1 names what the song moved, and a missing cue sheet is not run rather than passed", async () => {
  const moved = await run(undefined, (dir) => { const p = join(dir, "music/cues.json"); const s = JSON.parse(readFileSync(p, "utf8")) as Json; s["markers"][0].beat = 2; writeFileSync(p, JSON.stringify(s)); });
  assert.match(moved.of("G1").detail.join(), /markers\.reveal: planned drop at bar 3 beat 1, song has drop at bar 3 beat 2/);
  const none = await run((_f, t) => { t["beat"] = { bpm: 120 }; }, (dir) => { writeFileSync(join(dir, "music/cues.json"), "{}"); });
  assert.equal(none.report.status, "fail");
  assert.match(none.of("E1").detail.join(), /invalid cue sheet/);
});

void test("footage that was sped up before import can be declared", async () => {
  const { of } = await run((f, t) => { footage(t, 1); own(f); f["shots"][1].truth = { kind: "capture", speed: 8, sourceSpeed: 8, label: "8x speed" };
    t["scenes"][1].layers.push({ type: "text", text: "8x speed", size: 60, x: 1700, y: 940, align: "right", animation: "none" }); });
  assert.deepEqual(["D1", "D2", "D3"].map((id) => of(id).status), ["pass", "pass", "pass"]);
});

void test("audio clips inside the song are files of the film", async () => {
  const { of } = await run(undefined, (dir) => { writeFileSync(join(dir, "music/song.json"), JSON.stringify({ tracks: [{ instrument: "kit:kits/a.json" }, { instrument: "lib:strings" }], audioTracks: [{ clips: [{ file: "famous.wav", start: 0, length: 4 }] }] })); });
  assert.deepEqual(of("A1").detail, ["music/kits/a.json is used but not in assets", "music/famous.wav is used but not in assets"]);
});

void test("an edited song or a swapped score is not the score that was checked", async () => {
  const song = await run(undefined, (dir) => { writeFileSync(join(dir, "music/song.json"), "{\"tracks\":[]}"); });
  assert.match(song.of("G1").detail.join(), /song\.json changed after/);
  const wav = await run(undefined, (dir) => { writeFileSync(join(dir, "media/score.wav"), "another file"); });
  assert.match(wav.of("G1").detail.join(), /not the file vid2 film score rendered/);
});

void test("written files cannot land on each other, on sources or outside the project", async () => {
  const cases: [string, unknown][] = [["report", "film.json"], ["output", "media/clip.mp4"], ["signoff", "../signoff.json"], ["output", "/tmp/x.mp4"], ["report", "OUT/film.mp4"], ["output", "timeline.json"]];
  for (const [key, value] of cases) await assert.rejects(run((f) => { own(f); f[key] = value; }), /overwrite|outside/, `${key}=${String(value)}`);
});

void test("a font collection is refused with a way out, not a crash", async () => {
  const { of, report } = await run((_f, t) => { t["fonts"] = { kr: { path: "media/all.ttc" } }; layer(t, 1).font = "kr"; }, (dir) => { writeFileSync(join(dir, "media/all.ttc"), "ttcf0000"); });
  assert.equal(report.status, "fail");
  assert.match(of("E1").detail.join(), /font collections \(\.ttc\) are not supported.*single \.ttf/s);
});

void test("HUD words are part of what is on screen", async () => {
  const film = goodFilm(); const timeline = goodTimeline(film);
  timeline["overlays"] = [{ type: "hud", label: "Any table" }];
  const dir = writeProject(tempDir("hud"), film, timeline);
  const { text } = await loadContext(await loadProject(dir, dir));
  assert.deepEqual(text.frames.get(60)!.filter((t) => t.layer === "hud").map((t) => t.text.toLowerCase()), ["any", "table"]);
});
