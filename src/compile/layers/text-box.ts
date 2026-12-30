/** Where a text layer's ink really lands, in authored pixels: wrapped, measured with the font and anchored like the raster backend. */
import type { ResolvedTimeline } from "../../timeline/index.ts";
import type { LayerOf } from "../ir.ts";
import { resolveFont } from "../text/fonts.ts";
import { renderTextImage } from "../text/raster/image.ts";
import { layoutText } from "../text/raster/glyphs.ts";
import { loadFont } from "../../stage/raster.ts";
import { wordSpans } from "../../stage/settle.ts";
import { measureContext } from "./stage-text.ts";
import { anchor } from "./text-raster.ts";

export interface TextLayerBox { x: number; y: number; width: number; height: number; font: string; words: { text: string; x: number; y: number; width: number; height: number }[] }

export function textLayerBox(t: ResolvedTimeline, scene: ResolvedTimeline["scenes"][number], layer: LayerOf<"text">): TextLayerBox {
  const ctx = measureContext(t, scene, new Map());
  const image = renderTextImage(layer, ctx);
  const at = anchor(layer, ctx, image);
  const top = Math.min(...image.lines.map((l) => l.top)); const bottom = Math.max(...image.lines.map((l) => l.bottom));
  return { x: at.x + image.inkLeft, y: at.y + top, width: image.inkWidth, height: bottom - top, font: resolveFont(layer.font, layer.weight, ctx).path,
    words: layoutText(layer, ctx).lines.flatMap((text, i) => {
      const line = image.lines[i]!;
      return wordSpans([...text]).map((w) => ({ text: w.text, x: at.x + line.left + line.boundaries[w.from]!, y: at.y + line.top, width: line.boundaries[w.to]! - line.boundaries[w.from]!, height: line.bottom - line.top }));
    }) };
}

/** Characters a font would draw as empty boxes. */
export function missingGlyphs(font: string, text: string): string[] {
  const face = loadFont(font);
  return [...new Set([...text].filter((ch) => !/\s/u.test(ch) && (face.charToGlyph(ch) as { index?: number }).index === 0))];
}
