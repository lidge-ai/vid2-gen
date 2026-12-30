/**
 * Cue sheet v1: the one timing file vid2 and music2 exchange (structure/film.md). vid2 writes a planned sheet from the shot
 * list; music2 fits a song to it and exports the sheet the song really plays. Bars and beats are one-based and authoritative;
 * the *S fields are derived seconds. `bpm`, `offset` (seconds) and `meter` make every sheet a valid timeline `beat.map`.
 */
import { z } from "zod";
import { Vid2Error } from "../shared/errors.ts";

const Id = z.string().regex(/^[a-z][a-z0-9_-]{0,31}$/);
/** Sixteenth-note grid: 1, 1.25, 1.5 … inside the bar. */
const Beat = z.number().min(1).max(12.75).multipleOf(0.25);
const Seconds = z.number().min(0);

/** Same vocabulary as music2 `sections[].role`. */
export const SECTION_ROLES = ["intro", "verse", "hook", "build", "breakdown", "groove", "outro", "bridge"] as const;
/** drop: the song's main lift; hit: one accented event; riser: a build-up that ENDS at the position. */
export const MARKER_KINDS = ["drop", "hit", "riser"] as const;

export const CueSection = z.strictObject({ id: Id, role: z.enum(SECTION_ROLES), bar: z.number().int().min(1), bars: z.number().int().min(1).max(256),
  startS: Seconds.optional(), endS: Seconds.optional() });
export const CueMarker = z.strictObject({ id: Id, kind: z.enum(MARKER_KINDS), bar: z.number().int().min(1), beat: Beat.default(1),
  atS: Seconds.optional() });
export const CueSilence = z.strictObject({ id: Id, bar: z.number().int().min(1), beat: Beat.default(1), beats: z.number().min(0.25).max(64).multipleOf(0.25),
  startS: Seconds.optional(), endS: Seconds.optional() });
export const CueSheetSchema = z.strictObject({
  $schema: z.string().optional(), kind: z.literal("cue-sheet"), version: z.literal(1),
  bpm: z.number().min(40).max(240), meter: z.number().int().min(2).max(12).default(4),
  offset: Seconds.default(0), bars: z.number().int().min(1).max(1024), durationS: z.number().positive().optional(),
  sections: z.array(CueSection).min(1).max(64), markers: z.array(CueMarker).max(256).default([]), silences: z.array(CueSilence).max(64).default([]),
  source: z.strictObject({ tool: z.enum(["vid2", "music2"]), version: z.string().min(1), file: z.string().optional(),
    sha256: z.string().regex(/^[0-9a-f]{64}$/).optional() }).optional(),
});
export type CueSheet = z.infer<typeof CueSheetSchema>;

export interface CueIssue { path: string; message: string }

/** Seconds of a one-based bar/beat position. */
export function cueSeconds(sheet: Pick<CueSheet, "bpm" | "meter" | "offset">, bar: number, beat = 1): number {
  return sheet.offset + ((bar - 1) * sheet.meter + (beat - 1)) * 60 / sheet.bpm;
}

/** Relational rules JSON Schema cannot express: sections tile 1..bars, positions exist, names are unique. */
export function cueSheetIssues(sheet: CueSheet): CueIssue[] {
  const issues: CueIssue[] = [];
  let next = 1;
  sheet.sections.forEach((section, i) => {
    if (section.bar !== next) issues.push({ path: `sections.${i}.bar`, message: `expected bar ${next}: sections must follow each other without gaps` });
    next = section.bar + section.bars;
  });
  if (next !== sheet.bars + 1) issues.push({ path: "bars", message: `sections end at bar ${next - 1}, the sheet has ${sheet.bars}` });
  const seen = new Set<string>();
  const place = (path: string, id: string, bar: number, beat: number): void => {
    if (seen.has(id)) issues.push({ path: `${path}.id`, message: `duplicate cue id: ${id}` });
    seen.add(id);
    if (beat >= sheet.meter + 1) issues.push({ path: `${path}.beat`, message: `beat ${beat} is outside a ${sheet.meter}-beat bar` });
    // A marker may sit on the downbeat right after the last bar (a riser or hit that lands on the end).
    if (bar > sheet.bars + 1 || (bar === sheet.bars + 1 && beat > 1)) issues.push({ path: `${path}.bar`, message: `bar ${bar} is after the end` });
  };
  sheet.markers.forEach((marker, i) => place(`markers.${i}`, marker.id, marker.bar, marker.beat));
  sheet.silences.forEach((gap, i) => {
    place(`silences.${i}`, gap.id, gap.bar, gap.beat);
    if ((gap.bar - 1) * sheet.meter + (gap.beat - 1) + gap.beats > sheet.bars * sheet.meter) {
      issues.push({ path: `silences.${i}.beats`, message: "silence runs past the last bar" });
    }
  });
  return issues;
}

/** Fill the derived second fields from the bar grid (rounded to a microsecond, so sheets compare and hash stably). */
export function withSeconds(sheet: CueSheet): CueSheet {
  const at = (bar: number, beat = 1): number => Math.round(cueSeconds(sheet, bar, beat) * 1e6) / 1e6;
  const gapEnd = (gap: CueSheet["silences"][number]): number =>
    Math.round((cueSeconds(sheet, gap.bar, gap.beat) + gap.beats * 60 / sheet.bpm) * 1e6) / 1e6;
  return { ...sheet, durationS: at(sheet.bars + 1),
    sections: sheet.sections.map((s) => ({ ...s, startS: at(s.bar), endS: at(s.bar + s.bars) })),
    markers: sheet.markers.map((m) => ({ ...m, atS: at(m.bar, m.beat) })),
    silences: sheet.silences.map((g) => ({ ...g, startS: at(g.bar, g.beat), endS: gapEnd(g) })) };
}

export function parseCueSheet(value: unknown, label: string): CueSheet {
  const parsed = CueSheetSchema.safeParse(value);
  if (!parsed.success) throw new Vid2Error("E_SCHEMA", `invalid cue sheet: ${label}`, {
    details: { issues: parsed.error.issues.map(({ path, message }) => ({ path: path.join("."), message })) } });
  const issues = cueSheetIssues(parsed.data);
  if (issues.length) throw new Vid2Error("E_SCHEMA", `invalid cue sheet: ${label}`, { details: { issues } });
  return parsed.data;
}
