/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access -- tests edit authored JSON freely */
/** A small finished film project that passes every static gate; tests break one thing at a time. */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { run } from "../src/shared/exec.ts";
import { sha256 } from "../src/shared/index.ts";
import { filmSheet, parseFilm } from "../src/film/index.ts";

export const FAKE_MUSIC2 = resolve(import.meta.dirname, "fixtures/film/fake-music2.mjs");
type Json = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

export function goodFilm(): Json {
  const shot = (id: string, role: string, bars: number, section: string, shows: string[], caption: string, extra: Json = {}): Json =>
    ({ id, role, bars, purpose: `${id} purpose`, shows, caption, truth: { kind: "graphic" }, section, cues: [], silences: [], ...extra });
  return { kind: "film", version: 1, title: "Test film", target: "x-landscape", form: "result-first", commercial: true,
    brief: { claim: "Paste a table, get a chart.", audience: "People with a spreadsheet", action: "Try the demo page", proof: "The chart appears" },
    direction: { look: "Ledger paper", type: "One serif", motion: "Cuts on the bar", sound: "Sparse, lifts at the chart" },
    score: { engine: "music2", genre: "house", bpm: 120, seed: 1 },
    shots: [shot("open", "hook", 1, "intro", ["claim"], "Paste a table"), shot("ask", "setup", 1, "build", ["product"], "Any table works", { silences: [{ id: "breath", bar: 1, beat: 4, beats: 1 }] }),
      shot("chart", "payoff", 2, "hook", ["result"], "Here is the chart", { endState: "The finished chart with every bar labelled", cues: [{ id: "reveal", kind: "drop", bar: 1, beat: 1 }] }),
      shot("end", "endcard", 1, "outro", ["brand"], "Try the page", { cues: [{ id: "stamp", kind: "hit", bar: 1, beat: 1 }] })],
    assets: [{ path: "media/score.wav", what: "Score", origin: "music2", license: "own" }] };
}

export function goodTimeline(film: Json): Json {
  return { version: 1, output: { width: 1920, height: 1080, fps: 30, background: "#F3EFE6" }, beat: { map: "music/cues.json" }, sources: { score: { type: "audio", path: "media/score.wav" } },
    scenes: (film["shots"] as Json[]).map((s, i) => ({ id: s["id"], duration: `${s["bars"]}bar`, background: "#F3EFE6", layers: [
      { type: "shape", shape: "rect", x: 200 + i * 300, y: 700, width: 240, height: 200, color: "#C8452D" },
      ...(s["caption"] ? [{ type: "text", text: s["caption"], size: 110, x: 200, y: 400, align: "left", color: "#1D1B18", animation: "none" }] : []),
      { type: "bars", x: 200, y: 950, width: 900, rowHeight: 30, items: [{ label: "A", value: 60 }], size: 60, grow: `${s["bars"]}bar`, theme: "light" }] })),
    audio: { music: { source: "score", fadeOut: "0.2s" }, autoCues: false } };
}

export function writeProject(dir: string, film: Json, timeline: Json, opts: { cues?: boolean } = {}): string {
  for (const sub of ["music", "media"]) mkdirSync(join(dir, sub), { recursive: true });
  writeFileSync(join(dir, "film.json"), JSON.stringify(film, null, 2));
  writeFileSync(join(dir, "timeline.json"), JSON.stringify(timeline, null, 2));
  if (opts.cues !== false && film["score"].engine !== "none") {
    const cues = JSON.stringify(filmSheet(parseFilm(film, "test")), null, 2);
    writeFileSync(join(dir, "music/cues.json"), cues);
    writeFileSync(join(dir, "music/song.json"), "{}");
    writeFileSync(join(dir, "media/score.wav"), "placeholder");
    writeFileSync(join(dir, "media/score.wav.json"), JSON.stringify({ version: 1, song: sha256("{}"), cues: sha256(cues), audio: sha256("placeholder") }));
  }
  return dir;
}

const CLI = resolve(import.meta.dirname, "../src/cli/index.ts");
/** Run the CLI with the stand-in music2 and parse its one JSON reply. */
export async function vid2(cwd: string, ...args: string[]): Promise<{ exit: number | null; reply: Json }> {
  const r = await run(process.execPath, [CLI, ...args, "--json"], { cwd, env: { ...process.env, MUSIC2_BIN: FAKE_MUSIC2 } });
  return { exit: r.code, reply: JSON.parse(r.stdout.toString("utf8")) as Json };
}
export const shipReport = (dir: string): Json => JSON.parse(readFileSync(join(dir, "qa/ship.json"), "utf8")) as Json;
export const shipStatus = (dir: string, id: string): Json => (shipReport(dir)["checks"] as Json[]).find((c) => c["id"] === id)!;
