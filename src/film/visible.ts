/**
 * Are the words really in the picture, and for how long? Two small renders answer it: the film without its words, and only its words in white
 * on black. The second says where the letters should be; at those pixels the delivered film must differ from the first. A cover, a transparent
 * or matching colour leaves no difference; a card behind the words stays in both and does not count.
 */
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { compileTimeline, timelineHash, timelineOutput } from "../compile/index.ts";
import { probeFfmpeg } from "../probe/index.ts";
import type { ToolPaths } from "../probe/index.ts";
import { frameSeekArgs } from "../qa/artifacts.ts";
import { applyProfile, renderPlan } from "../render/index.ts";
import { cacheDir, runChecked } from "../shared/index.ts";
import type { StageSpec } from "../stage/types.ts";
import type { ResolvedLayer, ResolvedTimeline } from "../timeline/index.ts";
import { pxPerPt } from "./catalog.ts";
import type { FilmContext } from "./context.ts";
import { carriers, readingSeconds } from "./text.ts";
import type { ReadableText } from "./text.ts";

export interface WordsReading { shot: string; what: "caption" | "label"; text: string; seenS: number; needsS: number; contrast: number; needsContrast: number; visible: boolean }
/** Letters count as there when this share of their pixels stands out. Below it, part of a word is covered. */
const SEEN = 0.6;
const LEVEL = 24;
export const LABEL_S = 1;

const linear = (c: number): number => { const v = c / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
const luminance = (px: Uint8Array, i: number): number => 0.2126 * linear(px[i]!) + 0.7152 * linear(px[i + 1]!) + 0.0722 * linear(px[i + 2]!);

/** Share of the letter pixels that differ from the wordless picture, and their median contrast against it. */
export function readInk(film: Uint8Array, bare: Uint8Array, letters: Uint8Array): { seen: number; contrast: number } {
  const ratios: number[] = []; let all = 0;
  for (let i = 0; i + 2 < letters.length; i += 3) {
    if (letters[i]! < 200) continue;
    all++;
    if (Math.max(Math.abs(film[i]! - bare[i]!), Math.abs(film[i + 1]! - bare[i + 1]!), Math.abs(film[i + 2]! - bare[i + 2]!)) < LEVEL) continue;
    const a = luminance(film, i); const b = luminance(bare, i);
    ratios.push((Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05));
  }
  ratios.sort((a, b) => a - b);
  return { seen: all ? ratios.length / all : 0, contrast: ratios.length ? ratios[ratios.length >> 1]! : 1 };
}

const hide = (spec: StageSpec, gone: (kind: string) => boolean): Pick<StageSpec, "nodes" | "tracks"> => {
  const keys = new Set(spec.nodes.filter((n) => gone(n.kind)).map((n) => n.key));
  return { nodes: spec.nodes.map((n) => (keys.has(n.key) ? { ...n, opacity: 0 } : n)), tracks: spec.tracks.filter((t) => !(keys.has(t.node) && t.prop === "opacity")) };
};
const withoutWords = (spec: StageSpec): StageSpec => ({ ...spec, ...hide(spec, (kind) => kind === "text") });
function onlyWords(spec: StageSpec): StageSpec {
  const { nodes, tracks } = hide(spec, (kind) => kind !== "text" && kind !== "group");
  return { ...spec, nodes: nodes.map((n) => (n.kind === "text" ? { ...n, color: "#FFFFFF" } : n)), tracks: tracks.filter((t) => t.prop !== "color") };
}

/** Text layers lose their letters but keep a backing box; the letters-only film keeps nothing else at all. */
function strip(t: ResolvedTimeline, only: boolean): ResolvedTimeline {
  const layer = (l: ResolvedLayer): ResolvedLayer[] => {
    if (l.type === "text") {
      if (!only) return l.box ? [{ ...l, color: l.box.color }] : [];
      const letters = { ...l, color: "#FFFFFF" };
      delete letters.box; delete letters.shadow;
      return [letters];
    }
    return only && (l.type === "media" || l.type === "shape" || l.type === "overlay") ? [] : [l];
  };
  const out: ResolvedTimeline = { ...t, scenes: t.scenes.map((s) => ({ ...s, layers: s.layers.flatMap(layer), ...(only ? { background: "#000000", effects: [] } : {}) })) };
  delete out.audio;
  if (only) { delete out.look; delete out.hud; Object.assign(out, { overlays: [], effects: [], output: { ...t.output, background: "#000000" } }); }
  return out;
}

async function smallFilm(ctx: FilmContext, only: boolean, tools: ToolPaths): Promise<string> {
  const t = strip(ctx.loaded.resolved, only);
  const hash = timelineHash(t); const name = only ? "letters" : "bare";
  const workDir = join(cacheDir("work"), `${hash.slice(0, 16)}-${name}`);
  await mkdir(workDir, { recursive: true });
  const plan = compileTimeline(t, { profile: "proxy", output: applyProfile(timelineOutput(t), "proxy"), workDir, ffmpeg: await probeFfmpeg({ tools }), ffprobe: tools.ffprobe, timelineHash: hash,
    timelinePath: ctx.loaded.path, textBackend: "raster", mapStage: only ? onlyWords : withoutWords });
  const out = join(workDir, `${name}.mp4`);
  await renderPlan(plan, { out });
  return out;
}

interface Box { x: number; y: number; w: number; h: number }
const SIDE = 960;

export async function readWords(ctx: FilmContext, video: string, frames: number, tools: ToolPaths): Promise<WordsReading[]> {
  const wanted = ctx.shots.flatMap((view) => ([["caption", view.shot.caption, view.caption], ["label", view.shot.truth.label, view.label]] as const)
    .flatMap(([what, text, window]) => (text && window ? [{ view, what, text }] : [])));
  if (!wanted.length) return [];
  const [bare, letters] = await Promise.all([smallFilm(ctx, false, tools), smallFilm(ctx, true, tools)]);
  const t = ctx.loaded.resolved;
  // Long side 960 px: half of a 1920 film, the size of the small renders.
  const k = Math.min(1, SIDE / Math.max(t.width, t.height)); const W = Math.round(t.width * k / 2) * 2; const H = Math.round(t.height * k / 2) * 2;
  const { step } = ctx.text; const unit = pxPerPt(ctx.project.target) * t.width / ctx.project.target.output.width;
  const readings: WordsReading[] = [];
  for (const { view, what, text } of wanted) {
    const start = Math.ceil(view.fromFrame / step) * step; const end = Math.min(view.toFrame, frames);
    const at: { frame: number; texts: ReadableText[] }[] = [];
    for (let f = start; f < end; f += step) at.push({ frame: f, texts: carriers(ctx.text.frames.get(f) ?? [], text) ?? [] });
    const used = at.flatMap((a) => a.texts);
    const pad = 2;
    const area: Box = { x: Math.max(0, Math.floor(Math.min(...used.map((b) => b.x)) * k) - pad), y: Math.max(0, Math.floor(Math.min(...used.map((b) => b.y)) * k) - pad), w: 0, h: 0 };
    area.w = Math.min(W - area.x, Math.ceil(Math.max(...used.map((b) => b.x + b.width)) * k) + pad - area.x); area.h = Math.min(H - area.y, Math.ceil(Math.max(...used.map((b) => b.y + b.height)) * k) + pad - area.y);
    if (area.w <= 0 || area.h <= 0) { readings.push({ shot: view.shot.id, what, text, seenS: 0, needsS: readingSeconds(text), contrast: 1, needsContrast: 3, visible: false }); continue; }
    const read = async (file: string): Promise<Uint8Array> => (await runChecked(tools.ffmpeg, ["-v", "error", ...frameSeekArgs(start, ctx.fps), "-i", file, "-an", "-vf",
      `select='not(mod(n\\,${step}))',scale=${W}:${H}:flags=area,crop=${area.w}:${area.h}:${area.x}:${area.y},format=rgb24`, "-fps_mode", "passthrough", "-frames:v", String(at.length), "-f", "rawvideo", "pipe:1"])).stdout;
    const [film, clean, mask] = await Promise.all([read(video), read(bare), read(letters)]);
    const size = area.w * area.h * 3;
    const small = Math.min(...used.map((b) => b.size)) / unit;
    const needsContrast = small >= 18 ? 3 : 4.5;
    const cut = (data: Uint8Array, i: number, b: ReadableText): Uint8Array => {
      const x0 = Math.max(0, Math.floor(b.x * k) - area.x); const x1 = Math.min(area.w, Math.ceil((b.x + b.width) * k) - area.x); const y0 = Math.max(0, Math.floor(b.y * k) - area.y); const y1 = Math.min(area.h, Math.ceil((b.y + b.height) * k) - area.y);
      const row = Math.max(0, x1 - x0) * 3; const out = new Uint8Array(row * Math.max(0, y1 - y0));
      for (let y = y0; y < y1; y++) { const from = i * size + (y * area.w + x0) * 3; out.set(data.subarray(from, from + row), (y - y0) * row); }
      return out;
    };
    let run = 0; let longest = 0; const contrasts: number[] = [];
    at.forEach(({ texts }, i) => {
      const parts = texts.map((b) => readInk(cut(film, i, b), cut(clean, i, b), cut(mask, i, b)));
      // The weakest word decides.
      const contrast = Math.min(...parts.map((p) => p.contrast));
      const there = parts.length > 0 && parts.every((p) => p.seen >= SEEN);
      if (there) contrasts.push(contrast);
      run = there && contrast >= needsContrast ? run + 1 : 0; longest = Math.max(longest, run);
    });
    contrasts.sort((a, b) => a - b);
    const seenS = Math.round(longest * step / ctx.fps * 100) / 100; const needsS = what === "label" ? LABEL_S : readingSeconds(text);
    readings.push({ shot: view.shot.id, what, text, seenS, needsS: Math.round(needsS * 100) / 100, contrast: Math.round((contrasts[contrasts.length >> 1] ?? 1) * 10) / 10, needsContrast, visible: seenS + step / ctx.fps >= needsS });
  }
  return readings;
}
