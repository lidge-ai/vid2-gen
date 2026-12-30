/** What a viewer can read, and when: authored text sampled ten times a second from text layers and stage-family layers. */
import { stageTextSamples } from "../compile/layers/stage-text.ts";
import { missingGlyphs, textLayerBox } from "../compile/layers/text-box.ts";
import { fpsValue, toFrames, parseTimeLiteral } from "../shared/index.ts";
import type { ResolvedTimeline } from "../timeline/index.ts";

export interface ReadableText { sceneId: string; layer: string; text: string; x: number; y: number; width: number; height: number; size: number; font: string }
export interface TextTrack { step: number; frames: Map<number, ReadableText[]>; boxes: string[] }
export interface TextWindow { fromFrame: number; toFrame: number; seconds: number; texts: ReadableText[] }

export function readableText(t: ResolvedTimeline): TextTrack {
  const step = Math.max(1, Math.round(fpsValue(t.fps) / 10));
  const frames = new Map<number, ReadableText[]>();
  // While a scene slides, fades or wipes, its words are not readable yet.
  const steady = new Map(t.scenes.map((s) => [s.id, [s.startFrame + (s.transitionIn?.frames ?? 0), s.startFrame + s.frames - (s.transitionOut?.frames ?? 0)] as const]));
  const add = (frame: number, text: ReadableText): void => {
    const [from, to] = steady.get(text.sceneId)!;
    if (frame < from || frame >= to) return;
    const list = frames.get(frame);
    if (list) list.push(text); else frames.set(frame, [text]);
  };
  for (const sample of stageTextSamples(t, step)) {
    for (const text of sample.texts) if (opaque(text.color)) add(sample.absoluteFrame, { sceneId: sample.sceneId, layer: `${sample.sceneId}/${sample.layerIndex}`, ...text });
  }
  for (const scene of t.scenes) for (const [i, layer] of scene.layers.entries()) {
    if (layer.type !== "text" || !opaque(layer.color)) continue;
    // Entrance animations finish before the words count as readable.
    const settle = layer.animation === "none" ? 0 : toFrames(parseTimeLiteral(layer.animationDuration), { fps: t.fps, ...(t.beat ? { beat: t.beat } : {}) }, "duration");
    const box = textLayerBox(t, scene, layer);
    const from = Math.ceil((layer.absoluteStartFrame + settle) / step) * step;
    for (let f = from; f < layer.absoluteEndFrame; f += step) add(f, { sceneId: scene.id, layer: `${scene.id}/${i}`, text: layer.text, size: layer.size, ...box });
  }
  const seen = new Map<string, string>();
  for (const list of frames.values()) for (const text of list) {
    const key = `${text.font}|${text.text}`;
    if (seen.has(key)) continue;
    const missing = missingGlyphs(text.font, text.text);
    seen.set(key, missing.length ? `${text.sceneId}: the font has no letter for ${missing.slice(0, 6).join(" ")} in "${text.text}"` : "");
  }
  return { step, frames, boxes: [...new Set([...seen.values()].filter(Boolean))] };
}

/** Colours are #RRGGBB or #RRGGBBAA; faint text does not count as written. */
const opaque = (color: string): boolean => color.length < 9 || Number.parseInt(color.slice(7, 9), 16) >= 128;

const squash = (text: string): string => text.normalize("NFC").toLocaleLowerCase("en-US").replace(/[^\p{L}\p{N}×%$€£₩+]/gu, "");
export const words = (text: string): string[] => text.split(/\s+/).map(squash).filter(Boolean);

interface Word { word: string; from: ReadableText; glyphs: boolean }

/** A layer's words in reading order: top to bottom, left to right, with single-glyph nodes (typed or dropped letters) joined into runs. */
function readingOrder(texts: ReadableText[]): Word[] {
  const rows: ReadableText[][] = [];
  for (const t of [...texts].sort((a, b) => a.y + a.height / 2 - (b.y + b.height / 2))) {
    const row = rows.find((r) => Math.abs(r[0]!.y + r[0]!.height / 2 - (t.y + t.height / 2)) < Math.max(r[0]!.size, t.size) * 0.5);
    if (row) row.push(t); else rows.push([t]);
  }
  return rows.flatMap((row) => {
    const out: Word[] = [];
    for (const from of row.sort((a, b) => a.x - b.x)) {
      const last = out.at(-1);
      if ([...from.text.trim()].length === 1 && last?.glyphs && from.x - (last.from.x + last.from.width) < from.size * 0.5) { last.word += squash(from.text); last.from = span(last.from, from); continue; }
      const glyph = [...from.text.trim()].length === 1;
      for (const word of words(from.text)) out.push({ word, from, glyphs: glyph });
    }
    return out;
  });
}

function span(a: ReadableText, b: ReadableText): ReadableText {
  const x = Math.min(a.x, b.x); const y = Math.min(a.y, b.y);
  return { ...a, text: a.text + b.text, x, y, width: Math.max(a.x + a.width, b.x + b.width) - x, height: Math.max(a.y + a.height, b.y + b.height) - y };
}

/**
 * The texts on one frame that spell the caption, or null. Its words must follow each other without others between them; a caption may continue
 * in another layer, but not come back to one it left ("here is NOT the chart" does not say "here is the chart").
 */
export function carriers(list: ReadableText[], caption: string): ReadableText[] | null {
  const wanted = words(caption);
  if (!wanted.length) return null;
  const layers = new Map<string, ReadableText[]>();
  for (const text of list) layers.set(text.layer, [...layers.get(text.layer) ?? [], text]);
  const open = [...layers.values()].map(readingOrder);
  const from = (at: number, left: Word[][]): ReadableText[] | null => {
    if (at === wanted.length) return [];
    // Longest run first: the layer that holds the caption wins over an axis label that shares a word with it.
    const runs = left.flatMap((layer) => layer.map((_, i) => { let n = 0; while (at + n < wanted.length && matches(layer[i + n], wanted[at + n]!)) n++; return { layer, i, n }; })).filter((r) => r.n > 0).sort((a, b) => b.n - a.n);
    for (const { layer, i, n } of runs) {
      const rest = from(at + n, left.filter((l) => l !== layer));
      if (rest) return [...new Set([...layer.slice(i, i + n).map((w) => w.from), ...rest])];
    }
    return null;
  };
  return from(0, open);
}
/** Dropped letters may run into one word ("Pasteatable"); whole words must be equal. */
const matches = (have: Word | undefined, want: string): boolean => have !== undefined && (have.word === want || (have.glyphs && want.length > 1 && have.word.includes(want)));

/** The longest uninterrupted stretch in which all words are readable inside [fromFrame, toFrame). */
export function captionWindow(track: TextTrack, caption: string, fromFrame: number, toFrame: number, fps: number): TextWindow | null {
  let best: TextWindow | null = null;
  let open: { from: number; texts: ReadableText[] } | null = null;
  const first = Math.ceil(fromFrame / track.step) * track.step;
  for (let f = first; f <= toFrame + track.step; f += track.step) {
    const texts = f < toFrame ? carriers(track.frames.get(f) ?? [], caption) : null;
    if (texts) { open ??= { from: f, texts }; open.texts = texts; continue; }
    if (open) {
      const end = Math.min(f, toFrame);
      if (!best || end - open.from > best.toFrame - best.fromFrame) best = { fromFrame: open.from, toFrame: end, seconds: (end - open.from) / fps, texts: open.texts };
    }
    open = null;
  }
  return best;
}

const CJK = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u;
/** Netflix: 20 characters a second for adults in English, 12 for Korean; never under 5/6 s. */
export function readingSeconds(caption: string): number {
  const chars = [...caption.trim()].length;
  return Math.max(5 / 6, chars / (CJK.test(caption) ? 12 : 20));
}
