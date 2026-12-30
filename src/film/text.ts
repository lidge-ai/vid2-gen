/** What a viewer can read, and when: authored text sampled ten times a second from text layers and stage-family layers. */
import { hudTextSamples, stageTextSamples } from "../compile/layers/stage-text.ts";
import { missingGlyphs, textLayerBox } from "../compile/layers/text-box.ts";
import { fpsValue, toFrames, parseTimeLiteral } from "../shared/index.ts";
import type { ResolvedTimeline } from "../timeline/index.ts";

export interface ReadableText { sceneId: string; layer: string; node: string; text: string; x: number; y: number; width: number; height: number; size: number; font: string;
  /** All nodes of a word drawn letter by letter. */
  nodes?: string[] }
export interface TextTrack { step: number; frames: Map<number, ReadableText[]>; boxes: string[] }
export interface TextWindow { fromFrame: number; toFrame: number; seconds: number; texts: ReadableText[] }

export function readableText(t: ResolvedTimeline): TextTrack {
  const step = Math.max(1, Math.round(fpsValue(t.fps) / 10));
  const frames = new Map<number, ReadableText[]>();
  // While a scene slides, fades or wipes, its words are not readable yet.
  const steady = new Map(t.scenes.map((s) => [s.id, [s.startFrame + (s.transitionIn?.frames ?? 0), s.startFrame + s.frames - (s.transitionOut?.frames ?? 0)] as const]));
  const add = (frame: number, text: ReadableText): void => {
    const [from, to] = steady.get(text.sceneId) ?? [0, Infinity];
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
    const { font, words: placed } = textLayerBox(t, scene, layer);
    const from = Math.ceil((layer.absoluteStartFrame + settle) / step) * step;
    for (let f = from; f < layer.absoluteEndFrame; f += step) for (const word of placed) add(f, { sceneId: scene.id, layer: `${scene.id}/${i}`, node: "", size: layer.size, font, ...word });
  }
  for (const sample of hudTextSamples(t, step)) for (const text of sample.texts) add(sample.absoluteFrame, { sceneId: "hud", layer: "hud", ...text });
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

/** One word, or a run of single-glyph nodes (typed or dropped letters) whose spaces are gone. */
interface Entry { word: string; parts: ReadableText[]; glyphs: boolean }

/** A layer's words in reading order: top to bottom, left to right. */
function readingOrder(texts: ReadableText[]): Entry[] {
  const rows: ReadableText[][] = [];
  for (const t of [...texts].sort((a, b) => a.y + a.height / 2 - (b.y + b.height / 2))) {
    const row = rows.find((r) => Math.abs(r[0]!.y + r[0]!.height / 2 - (t.y + t.height / 2)) < Math.max(r[0]!.size, t.size) * 0.5);
    if (row) row.push(t); else rows.push([t]);
  }
  return rows.flatMap((row) => {
    const out: Entry[] = [];
    let edge = 0;
    for (const part of row.sort((a, b) => a.x - b.x)) {
      const word = squash(part.text); const glyphs = [...part.text].length === 1; const last = out.at(-1);
      if (glyphs && last?.glyphs && part.x - edge < part.size) { if (word) { last.word += word; last.parts.push(part); } }
      else if (word) out.push({ word, parts: [part], glyphs });
      edge = part.x + part.width;
    }
    return out;
  });
}

function span(parts: ReadableText[]): ReadableText {
  const x = Math.min(...parts.map((p) => p.x)); const y = Math.min(...parts.map((p) => p.y));
  return { ...parts[0]!, nodes: parts.map((p) => p.node), text: parts.map((p) => p.text).join(""), x, y, width: Math.max(...parts.map((p) => p.x + p.width)) - x, height: Math.max(...parts.map((p) => p.y + p.height)) - y };
}

/** How many wanted words follow each other from entry i on. A run of letters has to be used from its start. */
function follow(layer: Entry[], i: number, wanted: string[]): { texts: ReadableText[]; next: number } {
  const texts: ReadableText[] = []; let at = i; let offset = 0;
  for (const want of wanted) {
    const entry = layer[at];
    if (!entry || (entry.glyphs ? !entry.word.startsWith(want, offset) : entry.word !== want)) break;
    if (!entry.glyphs) { texts.push(entry.parts[0]!); at++; continue; }
    // One node per letter, so the word's nodes are its letters.
    texts.push(span(entry.parts.slice(offset, offset + want.length)));
    offset += want.length;
    if (offset >= entry.word.length) { at++; offset = 0; }
  }
  // Letters left over in a run mean the last word is part of a longer one.
  return offset > 0 ? { texts: [], next: i } : { texts, next: at };
}

/**
 * The words on one frame that spell the caption, or null. They must follow each other without others between them; a caption may continue
 * in another layer, but not come back to one it left ("here is NOT the chart" does not say "here is the chart").
 */
export function carriers(list: ReadableText[], caption: string): ReadableText[] | null {
  const wanted = words(caption);
  if (!wanted.length) return null;
  const layers = new Map<string, ReadableText[]>();
  for (const text of list) layers.set(text.layer, [...layers.get(text.layer) ?? [], text]);
  const search = (at: number, left: Entry[][]): ReadableText[] | null => {
    if (at === wanted.length) return [];
    // Longest stretch first: the layer that holds the caption wins over an axis label that shares a word with it.
    const found = left.flatMap((layer) => layer.map((_, i) => ({ layer, ...follow(layer, i, wanted.slice(at)) }))).filter((r) => r.texts.length).sort((a, b) => b.texts.length - a.texts.length);
    for (const { layer, texts } of found) {
      const rest = search(at + texts.length, left.filter((l) => l !== layer));
      if (rest) return [...texts, ...rest];
    }
    return null;
  };
  return search(0, [...layers.values()].map(readingOrder));
}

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
