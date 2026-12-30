/**
 * Settled text boxes of a stage spec (030 QA contrast): each text node at the first moment it has been fully visible for 0.4 s and its
 * colour animation (accent decay, reading highlight) has finished — transitional colours are intentional and not measured.
 */
import { fpsValue } from "../shared/index.ts";
import { measureText } from "./raster.ts";
import { evaluateTextNode, frameItems } from "./scene.ts";
import type { DrawItem } from "./scene.ts";
import { SpriteCache } from "./sprites.ts";
import { indexTracks, nodeAt } from "./tracks.ts";
import type { StageSpec } from "./types.ts";

export interface TextBox { frame: number; x: number; y: number; width: number; height: number; color: string; size: number }

export function settledTextBoxes(spec: StageSpec): TextBox[] {
  const index = indexTracks(spec.tracks);
  const sprites = new SpriteCache();
  const texts = new Map(spec.nodes.filter((n) => n.kind === "text").map((n) => [n.key, n]));
  const colorEnd = (key: string) => Math.max(0, ...(index.get(key)?.get("color") ?? []).map((k) => k.frame));
  const firstOpaque = new Map<string, number>();
  const hold = Math.round(0.4 * fpsValue(spec.fps));
  const found = new Map<string, TextBox>();
  const step = Math.max(1, Math.round(fpsValue(spec.fps) / 10));
  for (let f = 0; f < spec.frames && found.size < texts.size; f += step) {
    for (const item of frameItems(spec, index, f, sprites)) {
      const node = texts.get(item.key);
      if (!node || found.has(item.key) || !item.rect) continue;
      if (item.opacity < 0.99) { firstOpaque.delete(item.key); continue; }
      const since = firstOpaque.get(item.key) ?? f;
      firstOpaque.set(item.key, since);
      if (f - since < hold) continue;
      if (f < colorEnd(item.key)) continue;
      const evaluated = nodeAt(node, index, f, spec.fps);
      if (evaluated.kind !== "text") continue;
      found.set(item.key, { frame: f, x: item.rect.x0, y: item.rect.y0, width: item.rect.x1 - item.rect.x0, height: item.rect.y1 - item.rect.y0,
        color: evaluated.color, size: evaluated.size });
    }
  }
  return [...found.values()];
}

export interface VisibleText { node: string; text: string; x: number; y: number; width: number; height: number; size: number; color: string; font: string }

/** How large a node is drawn after every group and its own squash; 0 when mirrored, which nobody reads. */
function drawnScale(item: DrawItem): number {
  const v = item.layers[0]?.variants[0];
  if (!v) return 0;
  const [a, b, c, d] = v.matrix;
  return a * d - b * c <= 0 ? 0 : Math.min(Math.hypot(a, b), Math.hypot(c, d)) * v.sprite.scale;
}

/** Every word of the visible text nodes (opacity >= 0.9) at the given stage frames, with only the letters revealed so far. */
export function visibleTexts(spec: StageSpec, frames: readonly number[]): Map<number, VisibleText[]> {
  const index = indexTracks(spec.tracks);
  const sprites = new SpriteCache();
  const texts = spec.nodes.filter((n) => n.kind === "text");
  const out = new Map<number, VisibleText[]>();
  for (const f of frames) {
    const items = new Map(frameItems(spec, index, f, sprites).map((item) => [item.key, item]));
    out.set(f, texts.flatMap((node) => {
      const item = items.get(node.key);
      if (!item?.rect || item.opacity < 0.9) return [];
      const now = evaluateTextNode(nodeAt(node, index, f, spec.fps), f);
      const scale = drawnScale(item);
      if (now.kind !== "text" || scale === 0) return [];
      const glyphs = [...now.text]; const shown = glyphs.slice(0, now.reveal === undefined ? undefined : Math.max(0, Math.floor(now.reveal)));
      const { advances } = measureText(now.font, now.text, now.size, now.letterSpacing);
      const total = advances.at(-1) || 1; const r = item.rect; const width = r.x1 - r.x0;
      return wordSpans(shown).map(({ text, from, to }) => ({ node: node.key, text, x: r.x0 + width * advances[from]! / total, y: r.y0, width: width * (advances[to]! - advances[from]!) / total, height: r.y1 - r.y0,
        size: now.size * scale, color: now.color, font: now.font }));
    }));
  }
  return out;
}

/** Words of a line with their glyph range [from, to). */
export function wordSpans(glyphs: string[]): { text: string; from: number; to: number }[] {
  const out: { text: string; from: number; to: number }[] = [];
  let from = -1;
  for (let i = 0; i <= glyphs.length; i++) {
    const blank = i === glyphs.length || /^\s$/u.test(glyphs[i]!);
    if (!blank && from < 0) from = i;
    if (blank && from >= 0) { out.push({ text: glyphs.slice(from, i).join(""), from, to: i }); from = -1; }
  }
  return out;
}
