/**
 * Settled text boxes of a stage spec (030 QA contrast): each text node at the first moment it has been fully visible for 0.4 s and its
 * colour animation (accent decay, reading highlight) has finished — transitional colours are intentional and not measured.
 */
import { fpsValue } from "../shared/index.ts";
import { frameItems } from "./scene.ts";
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

export interface VisibleText { text: string; x: number; y: number; width: number; height: number; size: number; color: string; font: string }

/** Every fully visible text node (opacity >= 0.9) at one stage frame, in declaration order. */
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
      const now = nodeAt(node, index, f, spec.fps);
      if (now.kind !== "text") return [];
      const r = item.rect;
      return [{ text: now.text, x: r.x0, y: r.y0, width: r.x1 - r.x0, height: r.y1 - r.y0, size: now.size * now.scale, color: now.color, font: now.font }];
    }));
  }
  return out;
}
