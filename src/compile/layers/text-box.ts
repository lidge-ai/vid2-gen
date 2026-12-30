/** Where a text layer's ink really lands, in authored pixels: wrapped, measured with the font and anchored like the raster backend. */
import type { ResolvedTimeline } from "../../timeline/index.ts";
import type { LayerOf } from "../ir.ts";
import { resolveFont } from "../text/fonts.ts";
import { renderTextImage } from "../text/raster/image.ts";
import { loadFont } from "../../stage/raster.ts";
import { measureContext } from "./stage-text.ts";
import { anchor } from "./text-raster.ts";

export interface TextLayerBox { x: number; y: number; width: number; height: number; font: string }

export function textLayerBox(t: ResolvedTimeline, scene: ResolvedTimeline["scenes"][number], layer: LayerOf<"text">): TextLayerBox {
  const ctx = measureContext(t, scene, new Map());
  const image = renderTextImage(layer, ctx);
  const at = anchor(layer, ctx, image);
  const top = Math.min(...image.lines.map((l) => l.top)); const bottom = Math.max(...image.lines.map((l) => l.bottom));
  return { x: at.x + image.inkLeft, y: at.y + top, width: image.inkWidth, height: bottom - top, font: resolveFont(layer.font, layer.weight, ctx).path };
}

/** Characters a font would draw as empty boxes. */
export function missingGlyphs(font: string, text: string): string[] {
  const face = loadFont(font);
  return [...new Set([...text].filter((ch) => !/\s/u.test(ch) && (face.charToGlyph(ch) as { index?: number }).index === 0))];
}
