 
/** The measured rules as pure functions: file identity, target limits, stillness, change on a drop, ink and sign-off. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tempDir } from "../../tests/helpers.ts";
import { goodFilm, goodTimeline, writeProject } from "../../tests/film-helpers.ts";
import { sha256 } from "../shared/index.ts";
import type { QaIssue } from "../qa/report.ts";
import { fileChecks } from "./gates/file.ts";
import type { RenderedFile } from "./gates/file.ts";
import { carriers } from "./text.ts";
import type { ReadableText } from "./text.ts";
import { changeAt, stillRuns } from "./measure.ts";
import { loadProject, targetById } from "./index.ts";
import { signoffState } from "./signoff.ts";
import { readInk } from "./visible.ts";

const target = targetById("x-landscape");
const issue = (check: QaIssue["check"], message: string, severity: "fail" | "warn", range?: [number, number]): QaIssue => ({ id: check, check, severity, status: "open", code: "X", message, fix: "", ...(range ? { range } : {}) });
function file(change: Partial<RenderedFile> = {}, facts: Record<string, unknown> = {}, issues: QaIssue[] = []): RenderedFile {
  return { bytes: 5e6, cut: "cut", video: "sha", record: { cut: "cut", sha256: "sha", profile: "final" }, waived: [],
    qa: { version: 1, video: "", status: "pass", checks: {} as never, issues, artifacts: {}, facts: { container: "mp4", codec: "h264", pixFmt: "yuv420p", width: 1920, height: 1080, fps: "30/1", frames: 300, durationS: 10,
      audio: { codec: "aac", durationS: 10, integrated: -14, truePeak: -1 }, ...facts } }, ...change };
}
const of = (f: RenderedFile, id: string) => fileChecks(target, f, true).find((c) => c.id === id)!;

void test("only the file vid2 rendered from this cut counts", () => {
  assert.equal(of(file(), "F1").status, "pass");
  assert.match(of(file({ video: "other" }), "F1").detail.join(), /not the one vid2 rendered/);
  assert.match(of(file({ cut: "new" }), "F1").detail.join(), /changed after the render/);
  assert.match(of(file({ record: null }), "F1").detail.join(), /no render record/);
  assert.match(of(file({ record: { cut: "cut", sha256: "sha", profile: "proxy" } }), "F1").detail.join(), /proxy profile/);
});

void test("size, codec, length and weight follow the target", () => {
  for (const [facts, says] of [[{ width: 1280, height: 720 }, /1280x720/], [{ fps: "60/1" }, /60\.00 fps/], [{ codec: "prores", container: "mov" }, /takes mp4 with h264/], [{ durationS: 200 }, /200\.0 s/]] as const) assert.match(of(file({}, facts), "F2").detail.join(), says);
  assert.match(of(file({ bytes: 600e6 }), "F2").detail.join(), /600\.0 MB/);
  assert.match(of(file({}, { audio: undefined }), "F4").detail.join(), /no sound track/);
});

void test("a waiver covers a short black pause and nothing else", () => {
  const waived = [{ check: "black", range: [0, 60] as [number, number], reason: "a breath before the answer" }, { check: "contrast", range: [0, 60] as [number, number], reason: "x" }];
  assert.equal(of(file({ waived }, {}, [issue("black", "Black 3-3.8", "fail", [3, 3.8])]), "F3").status, "pass");
  assert.match(of(file({ waived }, {}, [issue("black", "Black 3-3.8", "fail", [3, 3.8])]), "F3").detail.join(), /a breath before/);
  assert.equal(of(file({ waived }, {}, [issue("black", "Black 3-7", "fail", [3, 7])]), "F3").status, "fail");
  assert.equal(of(file({ waived }, {}, [issue("text_safe", "low", "warn", [1, 2])]), "F5").status, "warn");
});

const grey = (v: number, spot = 0): Uint8Array => { const f = new Uint8Array(100).fill(v); f[7] = v + spot; return f; };
void test("stillness needs every cell to hold, and slow drift adds up", () => {
  assert.deepEqual(stillRuns(Array.from({ length: 60 }, () => grey(50)), 30), [[0, 2]]);
  assert.deepEqual(stillRuns(Array.from({ length: 60 }, (_, i) => grey(50, i % 20)), 30), []);
  assert.deepEqual(stillRuns([...Array.from({ length: 50 }, () => grey(50)), ...Array.from({ length: 10 }, (_, i) => grey(50 + i * 9))], 30), [[0, 51 / 30]]);
});

void test("a drop that changes the picture differs from one inside steady motion", () => {
  const cut = Array.from({ length: 80 }, (_, i) => grey(i < 40 ? 20 : 200));
  assert.deepEqual(changeAt(cut, 40), { share: 1, before: 0 });
  assert.equal(changeAt(Array.from({ length: 80 }, () => grey(20)), 40).share, 0);
});

void test("letters count where they should be, against what is behind them", () => {
  const paper = new Uint8Array(300).fill(240); const letters = new Uint8Array(300); letters.fill(255, 0, 60);
  const film = (v: number, to = 60): Uint8Array => { const f = paper.slice(); f.fill(v, 0, to); return f; };
  const dark = readInk(film(20), paper, letters);
  assert.equal(dark.seen, 1); assert.ok(dark.contrast > 14);
  assert.deepEqual(readInk(paper, paper, letters), { seen: 0, contrast: 1 });
  assert.equal(readInk(film(20, 15), paper, letters).seen, 0.25, "three quarters of the word are covered");
  assert.ok(readInk(film(170), paper, letters).contrast < 3);
  const elsewhere = paper.slice(); elsewhere.fill(20, 100, 300);
  assert.equal(readInk(elsewhere, paper, letters).seen, 0, "a change beside the letters is not the letters");
});

void test("a sign-off belongs to one exact file", async () => {
  const film = goodFilm(); const dir = writeProject(tempDir("sign"), film, goodTimeline(film)); const project = await loadProject(dir, dir);
  assert.deepEqual(await signoffState(project, sha256("a")), { status: "pending" });
  mkdirSync(join(dir, "qa")); writeFileSync(join(dir, "qa/signoff.json"), JSON.stringify({ version: 1, decision: "approved", by: "Mina", words: "yes", video: sha256("a"), at: "2026-12-30" }));
  assert.equal((await signoffState(project, sha256("a"))).status, "approved");
  assert.equal((await signoffState(project, sha256("b"))).status, "stale");
  assert.equal((await signoffState(project, null)).status, "stale");
});

const at = (layer: string, text: string, x: number, y = 0): ReadableText => ({ sceneId: "a", layer, node: `${text}${x}`, text, x, y, width: text.length * 10, height: 20, size: 20, font: "f" });
void test("a caption is its words in order, with nothing slipped between them", () => {
  const each = (layer: string, text: string, y = 0): ReadableText[] => text.split(" ").map((word, i, all) => at(layer, word, all.slice(0, i).join(" ").length * 10 + (i ? 10 : 0), y));
  const spell = (list: ReadableText[], caption: string): string | undefined => carriers(list, caption)?.map((t) => t.text).join("|");
  assert.equal(spell([at("a/0", "chart", 200), at("a/0", "Here", 0), at("a/0", "is", 60), at("a/0", "the", 100)], "Here is the chart"), "Here|is|the|chart");
  assert.equal(spell(each("a/0", "Here is not the chart"), "Here is the chart"), undefined);
  assert.equal(spell([...each("a/0", "Here is"), ...each("a/1", "the chart", 40)], "Here is the chart"), "Here|is|the|chart");
  assert.equal(spell(each("a/0", "chart is the here"), "Here is the chart"), undefined);
  assert.equal(spell([..."Paste it"].map((c, i) => at("a/0", c, i * 10)).filter((t) => t.text !== " "), "Paste it"), "Paste|it");
  // Typed words sit closer than half an em, so their letters form one run.
  assert.equal(spell([..."Hereisthechart"].map((c, i) => at("a/0", c, i * 10)), "Here is the chart"), "Here|is|the|chart");
  assert.equal(spell([..."unsafe"].map((c, i) => at("a/0", c, i * 10)), "safe"), undefined);
  assert.equal(spell([..."charts"].map((c, i) => at("a/0", c, i * 10)), "chart"), undefined);
  assert.equal(spell([at("a/0", "29", 0, 500), ...each("a/1", "February 29 pays it back")], "February 29 pays it back"), "February|29|pays|it|back");
});
