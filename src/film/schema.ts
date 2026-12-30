/** film.json v1: the one manifest of a film project, from the claim to the licence of every file (structure/film.md). */
import { z } from "zod";
import { SECTION_ROLES } from "../score/cue-sheet.ts";

export const PLACEHOLDER = "TODO";
const Id = z.string().regex(/^[a-z][a-z0-9_-]{0,31}$/);
const Text = z.string().min(1);

export const SHOT_ROLES = ["hook", "setup", "proof", "payoff", "endcard"] as const;
/** What a viewer can recognise in the shot. */
export const SHOWS = ["claim", "product", "result", "problem", "brand"] as const;
/**
 * capture: recorded from the running product. live: filmed with a camera. graphic: type and drawings that nobody could take for the
 * product. recreated: the product's interface rebuilt. simulated: behaviour that did not happen like this. generated: made by an AI model.
 */
export const TRUTH_KINDS = ["capture", "live", "graphic", "recreated", "simulated", "generated"] as const;

export const Brief = z.strictObject({ claim: Text, audience: Text, action: Text, proof: Text });
export const Direction = z.strictObject({ look: Text, type: Text, motion: Text, sound: Text, rejected: z.array(Text).default([]) });
export const Score = z.discriminatedUnion("engine", [
  z.strictObject({ engine: z.literal("music2"), genre: Text, bpm: z.number().min(40).max(240), meter: z.number().int().min(2).max(12).default(4),
    key: z.string().regex(/^[A-G](#|b)? (major|minor)$/).optional(), seed: z.number().int().min(0).default(1), song: Text.default("music/song.json"),
    plan: Text.default("music/cues.plan.json"), cues: Text.default("music/cues.json"), audio: Text.default("media/score.wav") }),
  /** Existing music with a hand-made or measured cue sheet; the same checks run, no song is generated. */
  z.strictObject({ engine: z.literal("file"), bpm: z.number().min(40).max(240), meter: z.number().int().min(2).max(12).default(4),
    plan: Text.default("music/cues.plan.json"), cues: Text.default("music/cues.json"), audio: Text }),
  z.strictObject({ engine: z.literal("none"), bpm: z.number().min(40).max(240).default(120), meter: z.number().int().min(2).max(12).default(4), reason: Text }),
]);
const Beat = z.number().min(1).max(12.75).multipleOf(0.25);
export const ShotCue = z.strictObject({ id: Id, kind: z.enum(["drop", "hit", "riser"]), bar: z.number().int().min(1).default(1), beat: Beat.default(1) });
export const ShotSilence = z.strictObject({ id: Id, bar: z.number().int().min(1).default(1), beat: Beat.default(1), beats: z.number().min(0.25).max(16).multipleOf(0.25) });
export const Shot = z.strictObject({
  id: Id, role: z.enum(SHOT_ROLES), bars: z.number().int().min(1).max(64),
  purpose: Text, shows: z.array(z.enum(SHOWS)).min(1),
  /** The words that carry the shot with the sound off. A shot without words says why the picture is enough. */
  caption: Text.optional(), captionless: Text.optional(),
  /** Payoff shots: what is finished on screen at the end of the shot. */
  endState: Text.optional(),
  truth: z.strictObject({ kind: z.enum(TRUTH_KINDS), speed: z.number().positive().default(1),
    /** How much the file itself was sped up before it was imported; speed is what the viewer sees in total. */
    sourceSpeed: z.number().positive().default(1), label: Text.optional() }),
  /** Timeline scenes that make up the shot; default: the scene with the shot's id. */
  scenes: z.array(Text).min(1).optional(),
  section: z.enum(SECTION_ROLES).default("groove"), cues: z.array(ShotCue).default([]), silences: z.array(ShotSilence).default([]),
}).refine((shot) => Boolean(shot.caption) !== Boolean(shot.captionless), { message: "a shot has exactly one of caption or captionless" });
export const ASSET_ORIGINS = ["own", "commissioned", "licensed", "public", "ai-generated", "music2"] as const;
export const Asset = z.strictObject({ path: Text, what: Text, origin: z.enum(ASSET_ORIGINS), license: Text, url: Text.optional(), author: Text.optional(),
  credit: Text.optional(), generator: Text.optional(), terms: Text.optional(), sha256: z.string().regex(/^[0-9a-f]{64}$/).optional() });
export const FilmSchema = z.strictObject({
  $schema: z.string().optional(), kind: z.literal("film"), version: z.literal(1), title: Text, language: z.string().regex(/^[a-z]{2}(-[A-Z]{2})?$/).default("en"),
  target: Text, form: Text, commercial: z.boolean().default(true), brief: Brief, direction: Direction, score: Score,
  shots: z.array(Shot).min(1).max(64), assets: z.array(Asset).default([]),
  timeline: Text.default("timeline.json"), output: Text.default("out/film.mp4"), report: Text.default("qa/ship.json"), signoff: Text.default("qa/signoff.json"),
});
export type Film = z.infer<typeof FilmSchema>;
export type Shot = z.infer<typeof Shot>;
export type FilmAsset = z.infer<typeof Asset>;
export type Truth = Shot["truth"];
