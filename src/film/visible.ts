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
import { cacheDir, hashJson, runChecked } from "../shared/index.ts";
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

/** Share of the letter pixels that differ from the wordless picture, and the contrast of the solid part of the strokes against it. */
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
  return { seen: all ? ratios.length / all : 0, contrast: ratios.length ? ratios[Math.floor(ratios.length * 0.75)]! : 1 };
}

/** Where the caption's letters live: text layers by "scene/index", stage nodes by "scene/index" and node key. */
type Caption = Map<string, Set<string>>;
type MapStage = (spec: StageSpec, layerPath: string | undefined) => StageSpec;

function hide(spec: StageSpec, gone: (node: StageSpec["nodes"][number]) => boolean): StageSpec {
  const keys = new Set(spec.nodes.filter(gone).map((n) => n.key));
  return { ...spec, nodes: spec.nodes.map((n) => (keys.has(n.key) ? { ...n, opacity: 0 } : n)), tracks: spec.tracks.filter((t) => !(keys.has(t.node) && t.prop === "opacity")) };
}
/** Letters-only: just the caption's nodes, white, complete and unclipped, so missing or masked letters show up as missing. */
function lettersOnly(spec: StageSpec, keep: Set<string>): StageSpec {
  const { nodes, tracks } = hide(spec, (n) => n.kind !== "group" && !keep.has(n.key));
  return { ...spec, tracks: tracks.filter((t) => t.prop !== "color" && t.prop !== "reveal"), nodes: nodes.map((n) => {
    if (n.kind === "group") { const open = { ...n }; delete open.clip; return open; }
    if (n.kind !== "text") return n;
    const whole = { ...n, color: "#FFFFFF" };
    delete whole.reveal;
    return whole;
  }) };
}

/** The caption's text layers lose their letters but keep box and shadow; the letters-only film keeps nothing but those letters. */
function strip(t: ResolvedTimeline, caption: Caption, only: boolean): ResolvedTimeline {
  const layer = (l: ResolvedLayer, id: string): ResolvedLayer[] => {
    if (l.type === "text" && caption.has(id)) {
      if (!only) return [{ ...l, color: `${l.color.slice(0, 7)}00` }];
      const letters = { ...l, color: "#FFFFFF" };
      delete letters.box; delete letters.shadow;
      return [letters];
    }
    return only && !caption.has(id) ? [] : [l];
  };
  // Emptied layers leave a gap in the numbering, so stage layers are looked up by the path of this timeline.
  const out: ResolvedTimeline = { ...t, scenes: t.scenes.map((s) => ({ ...s, layers: s.layers.flatMap((l, i) => layer(l, `${s.id}/${i}`)), ...(only ? { background: "#000000", effects: [] } : {}) })) };
  delete out.audio;
  if (only) { delete out.look; delete out.hud; Object.assign(out, { overlays: [], effects: [], output: { ...t.output, background: "#000000" } }); }
  return out;
}

async function smallFilm(ctx: FilmContext, caption: Caption, only: boolean, tools: ToolPaths): Promise<string> {
  const source = ctx.loaded.resolved;
  const t = strip(source, caption, only);
  // "scenes.2.layers.1" of the stripped film → the caption nodes of that layer in the real one.
  const kept = source.scenes.map((s) => s.layers.flatMap((_, i) => (only && !caption.has(`${s.id}/${i}`) ? [] : [`${s.id}/${i}`])));
  const nodesAt = (path: string | undefined): Set<string> => { const m = /^scenes\.(\d+)\.layers\.(\d+)$/.exec(path ?? ""); return (m && caption.get(kept[Number(m[1])]?.[Number(m[2])] ?? "")) || new Set(); };
  const mapStage: MapStage = (spec, path) => (only ? lettersOnly(spec, nodesAt(path)) : hide(spec, (n) => nodesAt(path).has(n.key)));
  const hash = hashJson({ cut: timelineHash(t), nodes: [...caption].map(([id, keys]) => [id, [...keys].sort()]) }); const name = only ? "letters" : "bare";
  const workDir = join(cacheDir("work"), `${hash.slice(0, 16)}-${name}`);
  await mkdir(workDir, { recursive: true });
  const plan = compileTimeline(t, { profile: "proxy", output: applyProfile(timelineOutput(t), "proxy"), workDir, ffmpeg: await probeFfmpeg({ tools }), ffprobe: tools.ffprobe, timelineHash: hash,
    timelinePath: ctx.loaded.path, mapStage });
  const out = join(workDir, `${name}.mp4`);
  await renderPlan(plan, { out });
  return out;
}

/** Another text lying across a word makes both unreadable, whatever the pixels say. */
function overlapped(word: ReadableText, list: ReadableText[], caption: Caption): boolean {
  return list.some((t) => {
    if (caption.get(t.layer)?.has(t.node)) return false;
    // Text boxes carry line spacing above and below; compare the middle, where the letters are.
    const top = (b: ReadableText): number => b.y + b.height * 0.25; const bottom = (b: ReadableText): number => b.y + b.height * 0.8;
    const w = Math.min(t.x + t.width, word.x + word.width) - Math.max(t.x, word.x); const h = Math.min(bottom(t), bottom(word)) - Math.max(top(t), top(word));
    return w > 0 && h > 0 && w * h > 0.1 * word.width * (bottom(word) - top(word));
  });
}

interface Box { x: number; y: number; w: number; h: number }
const SIDE = 960;
/** libass and the built-in rasterizer space letters slightly differently; the small renders use the film's own engine, the word boxes do not. */
const slack = (word: ReadableText): number => word.size * 0.08;

export async function readWords(ctx: FilmContext, video: string, frames: number, tools: ToolPaths): Promise<WordsReading[]> {
  const wanted = ctx.shots.flatMap((view) => ([["caption", view.shot.caption, view.caption], ["label", view.shot.truth.label, view.label]] as const)
    .flatMap(([what, text, window]) => (text && window ? [{ view, what, text }] : [])));
  if (!wanted.length) return [];
  const caption: Caption = new Map();
  const spelled = wanted.map(({ view, text }) => {
    const at: { frame: number; texts: ReadableText[] }[] = []; const { step } = ctx.text;
    for (let f = Math.ceil(view.fromFrame / step) * step; f < Math.min(view.toFrame, frames); f += step) at.push({ frame: f, texts: carriers(ctx.text.frames.get(f) ?? [], text) ?? [] });
    for (const t of at.flatMap((a) => a.texts)) for (const node of t.nodes ?? [t.node]) (caption.get(t.layer) ?? caption.set(t.layer, new Set()).get(t.layer)!).add(node);
    return at;
  });
  const [bare, letters] = await Promise.all([smallFilm(ctx, caption, false, tools), smallFilm(ctx, caption, true, tools)]);
  const t = ctx.loaded.resolved;
  // Long side 960 px: half of a 1920 film, the size of the small renders.
  const k = Math.min(1, SIDE / Math.max(t.width, t.height)); const W = Math.round(t.width * k / 2) * 2; const H = Math.round(t.height * k / 2) * 2;
  const { step } = ctx.text; const unit = pxPerPt(ctx.project.target) * t.width / ctx.project.target.output.width;
  const readings: WordsReading[] = [];
  for (const [n, { view, what, text }] of wanted.entries()) {
    const at = spelled[n]!; const start = at[0]?.frame ?? 0;
    const used = at.flatMap((a) => a.texts);
    const pad = 2 + Math.ceil(Math.max(0, ...used.map(slack)) * k);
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
      const x0 = Math.max(0, Math.floor((b.x - slack(b)) * k) - area.x); const x1 = Math.min(area.w, Math.ceil((b.x + b.width + slack(b)) * k) - area.x); const y0 = Math.max(0, Math.floor(b.y * k) - area.y); const y1 = Math.min(area.h, Math.ceil((b.y + b.height) * k) - area.y);
      const row = Math.max(0, x1 - x0) * 3; const out = new Uint8Array(row * Math.max(0, y1 - y0));
      for (let y = y0; y < y1; y++) { const from = i * size + (y * area.w + x0) * 3; out.set(data.subarray(from, from + row), (y - y0) * row); }
      return out;
    };
    let run = 0; let longest = 0; const contrasts: number[] = [];
    at.forEach(({ texts }, i) => {
      const crowded = texts.some((word) => overlapped(word, ctx.text.frames.get(at[i]!.frame) ?? [], caption));
      const parts = texts.map((b) => readInk(cut(film, i, b), cut(clean, i, b), cut(mask, i, b)));
      // The weakest word decides.
      const contrast = Math.min(...parts.map((p) => p.contrast));
      const there = parts.length > 0 && !crowded && parts.every((p) => p.seen >= SEEN);
      if (there) contrasts.push(contrast);
      run = there && contrast >= needsContrast ? run + 1 : 0; longest = Math.max(longest, run);
    });
    contrasts.sort((a, b) => a - b);
    const seenS = Math.round(longest * step / ctx.fps * 100) / 100; const needsS = what === "label" ? LABEL_S : readingSeconds(text);
    readings.push({ shot: view.shot.id, what, text, seenS, needsS: Math.round(needsS * 100) / 100, contrast: Math.round((contrasts[contrasts.length >> 1] ?? 1) * 10) / 10, needsContrast, visible: seenS + step / ctx.fps >= needsS });
  }
  return readings;
}
