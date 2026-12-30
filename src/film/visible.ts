/**
 * Are the words really in the picture? The delivered frame is compared with the same frame rendered without those words. A caption that is
 * covered, transparent or the colour of its background changes nothing; one that is there leaves ink whose contrast can be read off.
 */
import { join } from "node:path";
import { compileTimeline, timelineHash, timelineOutput } from "../compile/index.ts";
import { probeFfmpeg } from "../probe/index.ts";
import type { ToolPaths } from "../probe/index.ts";
import { frameArgs } from "../qa/artifacts.ts";
import { preview } from "../qa/preview.ts";
import { applyProfile } from "../render/index.ts";
import { cacheDir, runChecked } from "../shared/index.ts";
import type { ResolvedLayer, ResolvedTimeline } from "../timeline/index.ts";
import { pxPerPt } from "./catalog.ts";
import type { FilmContext } from "./context.ts";
import type { ReadableText, TextWindow } from "./text.ts";

export interface WordsReading { shot: string; what: "caption" | "label"; text: string; atS: number; ink: number; contrast: number; needs: number; visible: boolean }
/** Share of the text's box that changes when the words are removed; thin type at small sizes still covers a few percent. */
const MIN_INK = 0.02;
const INK_LEVEL = 40;

const linear = (c: number): number => { const v = c / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
const luminance = (px: Uint8Array, i: number): number => 0.2126 * linear(px[i]!) + 0.7152 * linear(px[i + 1]!) + 0.0722 * linear(px[i + 2]!);

export function readInk(withWords: Uint8Array, without: Uint8Array): { ink: number; contrast: number } {
  const ratios: number[] = [];
  for (let i = 0; i + 2 < withWords.length; i += 3) {
    if (Math.max(Math.abs(withWords[i]! - without[i]!), Math.abs(withWords[i + 1]! - without[i + 1]!), Math.abs(withWords[i + 2]! - without[i + 2]!)) < INK_LEVEL) continue;
    const a = luminance(withWords, i); const b = luminance(without, i);
    ratios.push((Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05));
  }
  ratios.sort((a, b) => a - b);
  // The upper quartile is the body of the strokes; the rest are soft edges.
  return { ink: ratios.length / Math.max(1, withWords.length / 3), contrast: ratios.length ? Math.round(ratios[Math.floor(ratios.length * 0.75)]! * 10) / 10 : 1 };
}

/** The film without the given layers; a backing box stays, so the words are judged against what they sit on. */
function withoutWords(t: ResolvedTimeline, layers: Set<string>): ResolvedTimeline {
  return { ...t, scenes: t.scenes.map((scene) => ({ ...scene, layers: scene.layers.flatMap((layer, i): ResolvedLayer[] =>
    !layers.has(`${scene.id}/${i}`) ? [layer] : layer.type === "text" && layer.box ? [{ ...layer, color: layer.box.color }] : []) })) };
}

interface Wanted { shot: string; what: "caption" | "label"; text: string; window: TextWindow; frame: number }

export async function readWords(ctx: FilmContext, video: string, frames: number, tools: ToolPaths): Promise<WordsReading[]> {
  const wanted = ctx.shots.flatMap((view) => ([["caption", view.shot.caption, view.caption], ["label", view.shot.truth.label, view.label]] as const).flatMap(([what, text, window]): Wanted[] =>
    text && window ? [0.3, 0.75].map((at) => ({ shot: view.shot.id, what, text, window, frame: Math.min(frames - 1, Math.round(window.fromFrame + (window.toFrame - window.fromFrame) * at)) })) : []));
  if (!wanted.length) return [];
  const t = withoutWords(ctx.loaded.resolved, new Set(wanted.flatMap((w) => w.window.texts.map((x) => x.layer))));
  const hash = timelineHash(t); const workDir = join(cacheDir("work"), `${hash.slice(0, 16)}-words`);
  const plan = compileTimeline(t, { profile: "final", output: applyProfile(timelineOutput(t), "final"), workDir, ffmpeg: await probeFfmpeg({ tools }), ffprobe: tools.ffprobe, timelineHash: hash, timelinePath: ctx.loaded.path });
  const stills = new Map((await preview(plan, [...new Set(wanted.map((w) => w.frame))], { out: join(workDir, "stills") })).map((f) => [f.frame, f.path]));
  const unit = pxPerPt(ctx.project.target); const scale = ctx.project.target.output.width / ctx.loaded.resolved.width;
  const crop = async (args: string[], box: ReadableText): Promise<Uint8Array> => {
    const x = Math.max(0, Math.floor(box.x)); const y = Math.max(0, Math.floor(box.y));
    const w = Math.min(ctx.loaded.resolved.width - x, Math.ceil(box.width)); const h = Math.min(ctx.loaded.resolved.height - y, Math.ceil(box.height));
    if (w <= 0 || h <= 0) return new Uint8Array();
    const last = args.at(-1)!;
    return (await runChecked(tools.ffmpeg, ["-v", "error", ...args.slice(0, -1), `${last}crop=${w}:${h}:${x}:${y},format=rgb24`, "-frames:v", "1", "-f", "rawvideo", "pipe:1"])).stdout;
  };
  const readings: WordsReading[] = [];
  for (const w of wanted) {
    const parts = await Promise.all(w.window.texts.map(async (box) => {
      const film = frameArgs(video, w.frame, ctx.fps, "").filter((a, i, all) => !(a === "-frames:v" || all[i - 1] === "-frames:v"));
      const [has, bare] = await Promise.all([crop([...film, "-vf", ""], box), crop(["-i", stills.get(w.frame)!, "-vf", ""], box)]);
      return has.length === bare.length ? readInk(has, bare) : { ink: 0, contrast: 1 };
    }));
    // The weakest word decides.
    const ink = Math.min(...parts.map((p) => p.ink)); const contrast = Math.min(...parts.map((p) => p.contrast));
    const size = Math.min(...w.window.texts.map((x) => x.size)) * scale / unit;
    const needs = size >= 18 ? 3 : 4.5;
    readings.push({ shot: w.shot, what: w.what, text: w.text, atS: Math.round(w.frame / ctx.fps * 100) / 100, ink: Math.round(ink * 1000) / 1000, contrast, needs, visible: ink >= MIN_INK && contrast >= needs });
  }
  return readings;
}
