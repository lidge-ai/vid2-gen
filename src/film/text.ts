/** What a viewer can read, and when: authored text sampled ten times a second from text layers and stage-family layers. */
import { stageTextSamples } from "../compile/layers/stage-text.ts";
import { textBox } from "../qa/checks.ts";
import { fpsValue, toFrames, parseTimeLiteral } from "../shared/index.ts";
import type { ResolvedTimeline } from "../timeline/index.ts";

export interface ReadableText { sceneId: string; layer: string; text: string; x: number; y: number; width: number; height: number; size: number }
export interface TextTrack { step: number; frames: Map<number, ReadableText[]> }
export interface TextWindow { fromFrame: number; toFrame: number; seconds: number; texts: ReadableText[] }

export function readableText(t: ResolvedTimeline): TextTrack {
  const step = Math.max(1, Math.round(fpsValue(t.fps) / 10));
  const frames = new Map<number, ReadableText[]>();
  const add = (frame: number, text: ReadableText): void => { const list = frames.get(frame); if (list) list.push(text); else frames.set(frame, [text]); };
  for (const sample of stageTextSamples(t, step)) {
    for (const text of sample.texts) add(sample.absoluteFrame, { sceneId: sample.sceneId, layer: `${sample.sceneId}/${sample.layerIndex}`, ...text });
  }
  for (const scene of t.scenes) for (const [i, layer] of scene.layers.entries()) {
    if (layer.type !== "text") continue;
    // Entrance animations finish before the words count as readable.
    const settle = layer.animation === "none" ? 0 : toFrames(parseTimeLiteral(layer.animationDuration), { fps: t.fps, ...(t.beat ? { beat: t.beat } : {}) }, "duration");
    const box = textBox(layer, t.width, t.height, 1);
    const from = Math.ceil((layer.absoluteStartFrame + settle) / step) * step;
    for (let f = from; f < layer.absoluteEndFrame; f += step) {
      add(f, { sceneId: scene.id, layer: `${scene.id}/${i}`, text: layer.text, x: box.x, y: box.y, width: box.w, height: box.h, size: layer.size });
    }
  }
  return { step, frames };
}

const squash = (text: string): string => text.normalize("NFC").toLocaleLowerCase("en-US").replace(/[^\p{L}\p{N}×%$€£₩+]/gu, "");
const words = (text: string): string[] => text.split(/\s+/).map(squash).filter(Boolean);

/** The texts on one frame that carry a word of the caption, or null when a word is missing. Glyph-by-glyph layers join up per layer. */
function carriers(list: ReadableText[], wanted: string[]): ReadableText[] | null {
  const layers = new Map<string, ReadableText[]>();
  for (const text of list) layers.set(text.layer, [...layers.get(text.layer) ?? [], text]);
  const joined = [...layers.values()].map((texts) => ({ texts, all: squash(texts.map((x) => x.text).join("")) }));
  // The layer with most of the caption wins, so "a" is not credited to an axis label.
  const share = (all: string): number => wanted.filter((word) => all.includes(word)).length;
  joined.sort((a, b) => share(b.all) - share(a.all));
  const used = new Set<ReadableText>();
  for (const word of wanted) {
    const layer = joined.find((x) => x.all.includes(word));
    if (!layer) return null;
    const direct = layer.texts.filter((x) => squash(x.text).includes(word));
    for (const text of direct.length ? direct : layer.texts) used.add(text);
  }
  return [...used];
}

/** The longest uninterrupted stretch in which all words are readable inside [fromFrame, toFrame). */
export function captionWindow(track: TextTrack, caption: string, fromFrame: number, toFrame: number, fps: number): TextWindow | null {
  const wanted = words(caption);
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
