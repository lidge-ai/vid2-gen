/** Delivery targets (profiles/*.json) and story forms (forms/*.json): packaged data, validated when read. */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import { SECTION_ROLES } from "../score/cue-sheet.ts";
import { packageRoot, Vid2Error } from "../shared/index.ts";
import { SHOT_ROLES, SHOWS } from "./schema.ts";

const Text = z.string().min(1);
const Fraction = z.number().min(0).max(1);
export const TargetSchema = z.strictObject({
  id: Text, name: Text, useWhen: Text, output: z.strictObject({ width: z.number().int(), height: z.number().int(), fps: z.number().int() }),
  /** Frame rates the place takes; output.fps is the default. */
  fps: z.tuple([z.number(), z.number()]),
  loudness: z.strictObject({ lufs: z.number(), truePeak: z.number() }),
  durationS: z.strictObject({ min: z.number(), max: z.number(), suggested: z.tuple([z.number(), z.number()]) }), maxFileMb: z.number().positive(),
  codecs: z.array(z.enum(["h264", "hevc"])).min(1),
  /** How wide the film appears on a phone, in points; turns authored pixels into reading size. */
  phoneWidthPt: z.number().positive(),
  /** Rectangles (fractions of the frame) that stay free of platform buttons; text must sit inside one of them or span them. */
  safe: z.array(z.strictObject({ x: Fraction, y: Fraction, width: Fraction, height: Fraction })).min(1),
  sound: z.enum(["none", "optional", "expected"]), loop: z.boolean(),
  limits: z.array(z.strictObject({ rule: Text, source: Text })), notes: z.array(Text),
});
export const FormSchema = z.strictObject({ id: Text, name: Text, useWhen: Text, avoidWhen: Text, arc: Text,
  shots: z.array(z.strictObject({ id: Text, role: z.enum(SHOT_ROLES), bars: z.number().int().min(1), section: z.enum(SECTION_ROLES), shows: z.array(z.enum(SHOWS)).min(1),
    purpose: Text, drop: z.boolean().optional(), hit: z.boolean().optional(), riser: z.boolean().optional(), silenceBeats: z.number().optional() })).min(1) });
export type Target = z.infer<typeof TargetSchema>;
export type Form = z.infer<typeof FormSchema>;

function load<T extends { id: string }>(folder: string, schema: z.ZodType<T>): T[] {
  const dir = join(packageRoot(), folder);
  return readdirSync(dir).filter((name) => name.endsWith(".json")).sort().map((name) => {
    const parsed = schema.safeParse(JSON.parse(readFileSync(join(dir, name), "utf8")));
    if (!parsed.success || parsed.data.id !== name.slice(0, -5)) throw new Vid2Error("E_INTERNAL", `packaged ${folder}/${name} is invalid`, {
      details: { issues: parsed.success ? ["id must equal the file name"] : parsed.error.issues } });
    return parsed.data;
  });
}

export const targets = (): Target[] => load("profiles", TargetSchema);
export const forms = (): Form[] => load("forms", FormSchema);

function pick<T extends { id: string }>(all: T[], id: string, what: string): T {
  const found = all.find((item) => item.id === id);
  if (!found) throw new Vid2Error("E_INPUT", `unknown film ${what}: ${id}`, { details: { [`${what}s`]: all.map((item) => item.id) }, fix: `run vid2 film choices ${what}` });
  return found;
}
export const targetById = (id: string): Target => pick(targets(), id, "target");
export const formById = (id: string): Form => pick(forms(), id, "form");
/** Authored pixels per phone point for a target. */
export const pxPerPt = (target: Target): number => target.output.width / target.phoneWidthPt;
