/** Build one ASS document for one consecutive run of text layers. */
import { parseTimeLiteral, toSeconds } from "../../shared/time.ts";
import type { BuildContext, LayerOf } from "../ir.ts";
import { animationOverride, escapeAssText, karaokeText } from "./animations.ts";
import { cjkFontWarning, resolveFont } from "./fonts.ts";

type TextLayer = LayerOf<"text">;
interface Prepared { layer: TextLayer; style: string; family: string; x: number; y: number; size: number; soften: number }
export interface AssDocument { content: string; fontFiles: string[]; fontsDir: string }

/** CSS #RRGGBB[AA] to ASS &HAABBGGRR (ASS alpha is inverted). */
export function assColor(color: string): string {
  const rgb = color.slice(1, 7);
  const alpha = color.length === 9 ? 255 - Number.parseInt(color.slice(7, 9), 16) : 0;
  const hex = (n: number): string => n.toString(16).toUpperCase().padStart(2, "0");
  return `&H${hex(alpha)}${rgb.slice(4, 6)}${rgb.slice(2, 4)}${rgb.slice(0, 2)}&`;
}

function timestamp(seconds: number): string {
  const cs = Math.max(0, Math.round(seconds * 100));
  const hh = Math.floor(cs / 360000);
  const mm = Math.floor(cs / 6000) % 60;
  const ss = Math.floor(cs / 100) % 60;
  return `${hh}:${String(mm).padStart(2, "0")}:${String(ss).padStart(2, "0")}.${String(cs % 100).padStart(2, "0")}`;
}

function anchor(layer: TextLayer, ctx: BuildContext): { x: number; y: number } {
  return { x: layer.x === "center" ? ctx.width / 2 : layer.x * ctx.scale,
    y: layer.y === "center" ? ctx.height / 2 : layer.y * ctx.scale };
}

function alignNumber(align: TextLayer["align"]): number { return align === "left" ? 4 : align === "right" ? 6 : 5; }

function durationMs(layer: TextLayer, ctx: BuildContext): number {
  return Math.max(1, Math.round(toSeconds(parseTimeLiteral(layer.animationDuration), ctx) * 1000));
}

function styleKey(layer: TextLayer, family: string, size: number): string {
  return JSON.stringify([family, layer.weight, size, layer.color, layer.align, layer.box]);
}

function styleLine(name: string, p: Prepared): string {
  const { layer, family, size } = p;
  const box = layer.box;
  const back = assColor(box ? box.color : "#00000000");
  const bold = ["semibold", "bold", "black"].includes(layer.weight) ? -1 : 0;
  const italic = layer.weight === "italic" ? -1 : 0;
  const border = box ? 3 : 1;
  const outline = box ? Math.max(0, Math.round(box.padding * size / layer.size)) : 0;
  return `Style: ${name},${family.replaceAll(",", " ")},${Math.round(size)},${assColor(layer.color)},&HFF000000&,&H00000000&,${back},${bold},${italic},0,0,100,100,0,0,${border},${outline},0,${alignNumber(layer.align)},0,0,0,1`;
}

function dialogue(p: Prepared, ctx: BuildContext): string {
  const { layer, style, x, y } = p;
  const ms = durationMs(layer, ctx);
  const width = layer.maxWidth ? layer.maxWidth * ctx.scale : [...layer.text].length * p.size * 0.6;
  const motion = animationOverride(layer, x, y, ctx.scale, ms, width);
  const position = layer.animation === "rise" ? "" : `\\pos(${Math.round(x)},${Math.round(y)})`;
  const soften = p.soften ? `\\blur${Math.round(p.soften * 10) / 10}` : "";
  const tags = `{\\an${alignNumber(layer.align)}${position}${motion}${soften}}`;
  const text = layer.animation === "type" ? karaokeText(layer.text, ms) : escapeAssText(layer.text);
  return `Dialogue: 0,${timestamp(layer.startSeconds)},${timestamp(layer.endSeconds)},${style},,0,0,0,,${tags}${text}`;
}

/**
 * libass blurs an event as a whole, so a shadow made with \\shad and \\blur smears the letters too. The shadow is an event of its own, drawn first:
 * the same words in its colour, moved down and blurred.
 */
function withShadows(layers: TextLayer[]): { layer: TextLayer; dy: number; blur: number }[] {
  return layers.flatMap((layer) => {
    const { shadow } = layer;
    if (!shadow) return [{ layer, dy: 0, blur: 0 }];
    const rest = { ...layer };
    delete rest.shadow; delete rest.box;
    // The blur entrance ends by setting blur and opacity itself, which would undo the shadow's own.
    const animation = layer.animation === "blur" ? "fade" as const : layer.animation;
    return [{ layer: { ...rest, color: shadow.color, animation }, dy: shadow.y, blur: shadow.blur }, { layer, dy: 0, blur: 0 }];
  });
}

export function buildAss(layers: TextLayer[], ctx: BuildContext): AssDocument {
  const fontFiles = new Set<string>();
  const styles = new Map<string, string>();
  let fontsDir = "";
  const prepared: Prepared[] = withShadows(layers).map(({ layer, dy, blur }) => {
    const font = resolveFont(layer.font, layer.weight, ctx);
    fontFiles.add(font.path);
    fontsDir = font.fontsDir;
    const warning = cjkFontWarning(layer.text, layer.font);
    if (warning && !blur) process.stderr.write(`vid2 warn: ${warning}\n`);
    const size = layer.size * ctx.scale;
    const at = anchor(layer, ctx);
    const key = styleKey(layer, font.family, size);
    if (!styles.has(key)) styles.set(key, `T${styles.size + 1}`);
    return { layer, style: styles.get(key)!, family: font.family, size, x: at.x, y: at.y + dy * ctx.scale,
      // The built-in engine averages over `blur` px to each side; this Gaussian looks the same.
      soften: blur * 0.55 * ctx.scale };
  });
  const firstByStyle = new Map(prepared.map(p => [p.style, p]));
  const header = ["[Script Info]", "ScriptType: v4.00+", `PlayResX: ${ctx.width}`, `PlayResY: ${ctx.height}`,
    "ScaledBorderAndShadow: yes", "WrapStyle: 2", "", "[V4+ Styles]",
    "Format: Name,Fontname,Fontsize,PrimaryColour,SecondaryColour,OutlineColour,BackColour,Bold,Italic,Underline,StrikeOut,ScaleX,ScaleY,Spacing,Angle,BorderStyle,Outline,Shadow,Alignment,MarginL,MarginR,MarginV,Encoding"];
  const styleLines = [...firstByStyle].map(([name, p]) => styleLine(name, p));
  const events = ["", "[Events]", "Format: Layer,Start,End,Style,Name,MarginL,MarginR,MarginV,Effect,Text", ...prepared.map(p => dialogue(p, ctx))];
  return { content: [...header, ...styleLines, ...events, ""].join("\n"), fontFiles: [...fontFiles], fontsDir };
}
