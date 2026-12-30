/** Gate C: the film works muted, on a phone, at reading speed. */
import { pxPerPt } from "../catalog.ts";
import type { Target } from "../catalog.ts";
import type { FilmContext, ShotView } from "../context.ts";
import { check, skipped } from "../report.ts";
import type { FilmCheck } from "../report.ts";
import { readingSeconds } from "../text.ts";
import type { ReadableText } from "../text.ts";
import type { WordsReading } from "../visible.ts";

/** House rules on top of Apple's 11 pt minimum for app text: the words that carry a shot are larger, small print may be smaller. */
export const CAPTION_PT = 14;
export const SMALL_PT = 9;

/** Share of a text box inside the target's safe rectangles (they do not overlap). */
export function safeShare(box: Pick<ReadableText, "x" | "y" | "width" | "height">, target: Target): number {
  const { width, height } = target.output;
  const area = box.width * box.height;
  if (area <= 0) return 1;
  return target.safe.reduce((sum, r) => {
    const w = Math.min(box.x + box.width, (r.x + r.width) * width) - Math.max(box.x, r.x * width);
    const h = Math.min(box.y + box.height, (r.y + r.height) * height) - Math.max(box.y, r.y * height);
    return sum + (w > 0 && h > 0 ? w * h : 0);
  }, 0) / area;
}

/** Authored pixels to the target's frame. */
export function scaleText(t: ReadableText, ctx: FilmContext): ReadableText {
  const unit = ctx.project.target.output.width / ctx.loaded.resolved.width;
  return { ...t, x: t.x * unit, y: t.y * unit, width: t.width * unit, height: t.height * unit };
}

const name = (view: ShotView): string => `shot ${view.shot.id}`;

export function measuredCaptionChecks(readings: WordsReading[] | null): FilmCheck[] {
  const title = "The words are visible in the picture";
  if (!readings) return [skipped("C8", title, "measured", "not_run", "no rendered film")];
  if (!readings.length) return [skipped("C8", title, "measured", "not_applicable", "no captions or labels")];
  const bad = readings.filter((r) => !r.visible).map((r) => `shot ${r.shot}: ${r.what} "${r.text}" ${r.contrast === 1 ? "cannot be seen: covered, transparent or the colour of its background" : r.contrast < r.needsContrast ? `has contrast ${r.contrast}:1, needs ${r.needsContrast}:1` : `is uncovered for ${r.seenS} s, needs ${r.needsS} s`}`);
  return [check("C8", title, "measured", bad, `${readings.length} captions and labels stand out long enough, lowest contrast ${Math.min(...readings.map((r) => r.contrast))}:1`, { measured: { readings } })];
}

export function captionChecks(ctx: FilmContext): FilmCheck[] {
  const { target } = ctx.project;
  // Authored pixels may differ from the target's frame size while the aspect matches.
  const unit = target.output.width / ctx.loaded.resolved.width;
  const px = pxPerPt(target);
  const pt = (size: number): number => Math.round((size * unit / px) * 10) / 10;
  const scaled = (t: ReadableText): ReadableText => scaleText(t, ctx);
  const missing: string[] = []; const slow: string[] = []; const small: string[] = []; const unsafe: string[] = [];
  for (const view of ctx.shots) {
    const { caption } = view.shot;
    if (!caption) continue;
    if (!view.caption) { missing.push(`${name(view)}: "${caption}" never appears complete in its scenes`); continue; }
    const need = readingSeconds(caption);
    if (view.caption.seconds + 0.05 < need) slow.push(`${name(view)}: "${caption}" is readable for ${view.caption.seconds.toFixed(1)} s, needs ${need.toFixed(1)} s`);
    const least = Math.min(...view.caption.texts.map((t) => pt(t.size)));
    if (least < CAPTION_PT) small.push(`${name(view)}: caption is ${least} pt on a phone, needs ${CAPTION_PT} pt (${Math.ceil(CAPTION_PT * px / unit)} px here)`);
    const out = view.caption.texts.filter((t) => safeShare(scaled(t), target) < 0.98);
    if (out.length) unsafe.push(`${name(view)}: "${out.map((t) => t.text).join(" ")}" leaves the safe area`);
  }
  const fine = new Map<string, number>();
  for (const list of ctx.text.frames.values()) for (const t of list) if (pt(t.size) < SMALL_PT && !fine.has(`${t.sceneId}: "${t.text}"`)) fine.set(`${t.sceneId}: "${t.text}"`, pt(t.size));
  const outside = new Set<string>();
  const carrying = new Set(ctx.shots.flatMap((s) => [...(s.caption?.texts ?? []), ...(s.label?.texts ?? [])].map((t) => `${t.layer}|${t.text}`)));
  for (const list of ctx.text.frames.values()) for (const t of list) if (!carrying.has(`${t.layer}|${t.text}`) && safeShare(scaled(t), target) < 0.5) outside.add(`${t.sceneId}: "${t.text}"`);
  const other = [...[...fine].slice(0, 8).map(([where, size]) => `${where} is ${size} pt, under ${SMALL_PT} pt`),
    ...(outside.size ? [`${outside.size} other texts sit where the platform puts buttons, e.g. ${[...outside].slice(0, 3).join(", ")}`] : [])];
  const voiced = ctx.loaded.resolved.audio?.voice ?? [];
  const silent = voiced.filter((v) => !ctx.shots.some((s) => s.shot.caption && v.frame >= s.fromFrame && v.frame < s.toFrame));
  const captions = ctx.shots.filter((s) => s.shot.caption).length;
  return [
    check("C1", "Every shot reads with the sound off", "timeline", missing, `${captions} captions on screen, ${ctx.shots.length - captions} shots explain why they need none`,
      { fix: "put the caption words in a text, kinetic or component layer of the shot, or change the caption" }),
    check("C2", "Captions stay long enough to read", "timeline", slow, "every caption meets 20 characters a second (12 for Korean, Chinese and Japanese) and 5/6 s"),
    check("C3", "Captions are large enough on a phone", "timeline", small, `every caption is at least ${CAPTION_PT} pt when the film is ${target.phoneWidthPt} pt wide`),
    check("C4", "Captions stay clear of the platform's buttons", "timeline", unsafe, `inside the safe area of ${target.id}`),
    check("C5", "Other text is legible and uncovered", "timeline", other, "no text under 9 pt or under the platform's buttons", { severity: "warn" }),
    check("C7", "The fonts have every letter", "timeline", ctx.text.boxes, "no empty boxes", { fix: "add a font file with that script under fonts in the timeline and use its id" }),
    voiced.length ? check("C6", "Spoken lines are also written", "timeline", silent.map((v) => `voice at ${v.seconds.toFixed(1)} s has no caption in its shot`), `${voiced.length} voice lines over captioned shots`)
      : skipped("C6", "Spoken lines are also written", "timeline", "not_applicable", "no voice"),
  ];
}
