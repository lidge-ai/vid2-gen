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

/** Whole words of a layer, plus runs of single-glyph nodes (typed and dropped letters), where spaces are gone. */
function vocabulary(texts: ReadableText[]): (word: string) => boolean {
  const whole = new Set<string>(); const runs: string[] = []; let run = "";
  for (const { text } of texts) {
    if ([...text.trim()].length === 1) { run += squash(text); whole.add(squash(text)); continue; }
    if (run) runs.push(run);
    run = "";
    for (const word of words(text)) whole.add(word);
  }
  if (run) runs.push(run);
  return (word) => whole.has(word) || (word.length > 1 && runs.some((r) => r.includes(word)));
}

/** The texts on one frame that carry a word of the caption, or null when a word is missing. Glyph-by-glyph layers join up per layer. */
function carriers(list: ReadableText[], wanted: string[]): ReadableText[] | null {
  const layers = new Map<string, ReadableText[]>();
  for (const text of list) layers.set(text.layer, [...layers.get(text.layer) ?? [], text]);
  const joined = [...layers.values()].map((texts) => ({ texts, has: vocabulary(texts) }));
  // The layer with most of the caption wins, so "a" is not credited to an axis label.
  const share = (has: (word: string) => boolean): number => wanted.filter(has).length;
  joined.sort((a, b) => share(b.has) - share(a.has));
  const used = new Set<ReadableText>();
  // A drawn "29" next to the caption is not the caption: among several matches, the size most of the caption is set in wins.
  const sizes = new Map<number, number>();
  for (const t of joined[0]?.texts ?? []) if (wanted.some((w) => words(t.text).includes(w))) sizes.set(t.size, (sizes.get(t.size) ?? 0) + 1);
  const usual = [...sizes].sort((a, b) => b[1] - a[1])[0]?.[0];
  for (const word of wanted) {
    const layer = joined.find((x) => x.has(word));
    if (!layer) return null;
    const direct = layer.texts.filter((x) => words(x.text).includes(word));
    const same = direct.filter((x) => x.size === usual);
    for (const text of same.length ? same : direct.length ? direct : layer.texts) used.add(text);
  }
  return [...used];
}

/** The longest uninterrupted stretch in which all words are readable inside [fromFrame, toFrame). */
export function captionWindow(track: TextTrack, caption: string, fromFrame: number, toFrame: number, fps: number): TextWindow | null {
  const wanted = words(caption);
  if (!wanted.length) return null;
  let best: TextWindow | null = null;
  let open: { from: number; texts: ReadableText[] } | null = null;
  const first = Math.ceil(fromFrame / track.step) * track.step;
  for (let f = first; f <= toFrame + track.step; f += track.step) {
    const texts = f < toFrame ? carriers(track.frames.get(f) ?? [], wanted) : null;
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
