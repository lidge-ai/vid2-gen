/** vid2 film init: a draft project that plays, with every decision still to make marked TODO so vid2 film ship cannot pass it. */
import { existsSync } from "node:fs";
import { mkdir, readdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { Vid2Error } from "../shared/index.ts";
import { formById, pxPerPt, targetById } from "./catalog.ts";
import type { Form, Target } from "./catalog.ts";
import { lookById, scoreDefaults } from "./choices.ts";
import type { Look } from "./choices.ts";
import { FILM_FILE, parseFilm, writeJson } from "./project.ts";
import { fitForm } from "./route.ts";
import { PLACEHOLDER } from "./schema.ts";
import { renderBible } from "./bible.ts";

export interface InitOptions { target: string; form: string; genre?: string | undefined; bpm?: number | undefined; seconds?: number | undefined; title: string; look?: string | undefined; claim?: string | undefined; force?: boolean }
const CAPTION_PT = 21;

function shotsOf(form: Form, bars: number[]): Record<string, unknown>[] {
  let riser: string | null = null;
  return form.shots.map((s, i) => {
    const cues: unknown[] = [];
    // A riser ends where the next shot begins, so it is written there.
    if (riser) cues.push({ id: `${riser}-rise`, kind: "riser", bar: 1, beat: 1 });
    riser = s.riser ? s.id : null;
    if (s.drop) cues.push({ id: `${s.id}-drop`, kind: "drop", bar: 1, beat: 1 });
    if (s.hit) cues.push({ id: `${s.id}-hit`, kind: "hit", bar: 1, beat: 1 });
    const silences = s.silenceBeats ? [{ id: `${s.id}-breath`, bar: bars[i]!, beat: 5 - s.silenceBeats, beats: s.silenceBeats }] : [];
    return { id: s.id, role: s.role, bars: bars[i]!, purpose: s.purpose, shows: s.shows, caption: `${PLACEHOLDER} ${s.id} caption`,
      ...(s.role === "payoff" ? { endState: `${PLACEHOLDER} what is finished on screen` } : {}), truth: { kind: "graphic" }, section: s.section, cues, silences };
  });
}

function timelineOf(shots: Record<string, unknown>[], target: Target, look: Look, scored: boolean, bpm: number): Record<string, unknown> {
  const safe = target.safe[0]!; const { width, height, fps } = target.output;
  const box = { x: safe.x * width, y: safe.y * height, w: safe.width * width, h: safe.height * height };
  const size = Math.round(CAPTION_PT * pxPerPt(target));
  return { $schema: "https://raw.githubusercontent.com/lidge-ai/vid2-gen/main/schema/timeline.v1.json", version: 1, output: { width, height, fps, background: look.background },
    beat: scored ? { map: "music/cues.json" } : { bpm }, sources: scored ? { score: { type: "audio", path: "media/score.wav" } } : {},
    scenes: shots.map((s) => ({ id: s["id"], duration: `${String(s["bars"])}bar`, background: look.background, notes: s["purpose"], layers: [
      { type: "text", text: s["caption"], x: Math.round(box.x + box.w / 2), y: Math.round(box.y + box.h / 2), align: "center", maxWidth: Math.round(box.w), size, font: look.font, weight: look.weight, color: look.ink, animation: "none" }] })),
    ...(scored ? { audio: { music: { source: "score", fadeOut: "0.2s" }, autoCues: false } } : {}) };
}

export async function initFilm(dir: string, opts: InitOptions): Promise<{ dir: string; files: string[]; film: Record<string, unknown> }> {
  const target = targetById(opts.target); const form = formById(opts.form);
  const lookId = opts.look ?? "paper"; const look = lookById(lookId);
  const genre = opts.genre ?? (target.sound === "none" ? "none" : "house");
  const defaults = scoreDefaults(genre); const bpm = opts.bpm ?? defaults.bpm;
  if (existsSync(dir) && (await readdir(dir)).length && !opts.force) throw new Vid2Error("E_INPUT", `destination is not empty: ${dir}`, { fix: "choose an empty folder or pass --force" });
  const taken = [FILM_FILE, "timeline.json"].find((file) => existsSync(join(dir, file)));
  if (taken) throw new Vid2Error("E_INPUT", `${taken} already exists in ${dir}`, { fix: "work on that project, or choose another folder" });
  const bars = opts.seconds === undefined ? form.shots.map((s) => s.bars) : fitForm(form, bpm, 4, opts.seconds);
  const shots = shotsOf(form, bars);
  const scored = genre !== "none";
  const film: Record<string, unknown> = { $schema: "https://raw.githubusercontent.com/lidge-ai/vid2-gen/main/schema/film.v1.json", kind: "film", version: 1, title: opts.title, target: target.id, form: form.id, commercial: true,
    brief: { claim: opts.claim ?? `${PLACEHOLDER} one sentence the viewer can repeat`, audience: `${PLACEHOLDER} who, and what they already know`, action: `${PLACEHOLDER} what they do next`, proof: `${PLACEHOLDER} what they see that makes it believable` },
    direction: { look: `${lookId}: ${PLACEHOLDER} why it fits this subject`, type: `${PLACEHOLDER} typeface roles and sizes`, motion: `${PLACEHOLDER} how things enter, hold and leave`, sound: scored ? `${genre}: ${PLACEHOLDER} what the music does at the payoff` : "No music.", rejected: [] },
    score: scored ? { engine: "music2", genre, bpm, key: defaults.key, seed: 1 } : { engine: "none", bpm, reason: `${PLACEHOLDER} why silence is right here` }, shots, assets: [] };
  parseFilm(film, FILM_FILE);
  await mkdir(join(dir, "media"), { recursive: true }); await mkdir(join(dir, "music"), { recursive: true });
  await writeJson(join(dir, FILM_FILE), film);
  await writeJson(join(dir, "timeline.json"), timelineOf(shots, target, look, scored, bpm));
  const extra: [string, string][] = [["BIBLE.md", renderBible(parseFilm(film, FILM_FILE), target)], [".gitignore", "out/\nqa/\nmedia/score.wav\nmedia/score.wav.json\n"]];
  const written = extra.filter(([file]) => !existsSync(join(dir, file)));
  for (const [file, text] of written) await writeFile(join(dir, file), text);
  return { dir, files: [FILM_FILE, "timeline.json", ...written.map(([file]) => file)], film };
}
