/** Does the audio do what the cue sheet says? Levels in the silences, an attack at each accent, a lift across each drop. */
import { decodeMono22k, onsetTimes, ONSET_SAMPLE_RATE } from "../audio/beats.ts";
import { cueSeconds } from "./cue-sheet.ts";
import type { CueSheet } from "./cue-sheet.ts";

export const SILENCE_DBFS = -50;
export const ACCENT_TOLERANCE_S = 0.05;
/** A drop must be at least this much louder, or this much brighter, than the bar before it. */
export const DROP_LIFT_DB = 1.5;

export interface SilenceReading { id: string; startS: number; endS: number; dbfs: number; quiet: boolean }
export interface AccentReading { id: string; kind: "drop" | "hit"; atS: number; nearestS: number | null; offsetMs: number | null; heard: boolean; liftDb?: number }
export interface ScoreReading { durationS: number; silences: SilenceReading[]; accents: AccentReading[];
  /** Level of the last 50 ms: high means the sound is cut off rather than finished. */
  endDbfs: number }

const db = (rms: number): number => (rms <= 1e-6 ? -120 : Math.round(200 * Math.log10(rms)) / 10);

export function rmsDb(samples: Float32Array, fromS: number, toS: number): number {
  const from = Math.max(0, Math.round(fromS * ONSET_SAMPLE_RATE)); const to = Math.min(samples.length, Math.round(toS * ONSET_SAMPLE_RATE));
  if (to <= from) return -120;
  let sum = 0;
  for (let i = from; i < to; i++) sum += samples[i]! ** 2;
  return db(Math.sqrt(sum / (to - from)));
}

/** Loudest 50 ms block, so one leaked note cannot hide in an average. */
function loudestBlock(samples: Float32Array, fromS: number, toS: number): number {
  let peak = -120;
  for (let at = fromS; at < toS - 0.01; at += 0.05) peak = Math.max(peak, rmsDb(samples, at, Math.min(toS, at + 0.05)));
  return peak;
}

/** Everything under about 150 Hz: a kick or bass entry stays visible there while a noise riser fills the rest of the spectrum. */
function lowBand(samples: Float32Array): Float32Array {
  const out = new Float32Array(samples.length);
  const k = 1 - Math.exp(-2 * Math.PI * 150 / ONSET_SAMPLE_RATE);
  let a = 0; let b = 0;
  for (let i = 0; i < samples.length; i++) { a += k * (samples[i]! - a); b += k * (a - b); out[i] = b; }
  return out;
}

/** An attack: at least this much louder in the 30 ms after than in the 50 ms before, and loud enough not to be noise wandering inside a narrow band. */
const JUMP_DB = 10;
const JUMP_FLOOR_DBFS = -32;
/** Spectral flux also peaks inside steady noise, so an onset over dense music counts only with a rise in the full band or above it (first difference). */
const RISE_DB = 2;
const riseAt = (band: Float32Array, t: number): number => rmsDb(band, t, t + 0.03) - Math.max(-60, rmsDb(band, t - 0.05, t));
const difference = (samples: Float32Array): Float32Array => samples.map((v, i) => v - (samples[i - 1] ?? 0));

/** The strongest level jump within the tolerance, in either band; spectral flux alone misses a drop that follows a riser. */
function jumpNear(bands: Float32Array[], atS: number): number | null {
  let best: { t: number; rise: number } | null = null;
  for (let k = -5; k <= 5; k++) for (const band of bands) {
    const t = atS + k * ACCENT_TOLERANCE_S / 5;
    const after = rmsDb(band, t, t + 0.03);
    const rise = riseAt(band, t);
    if (after > JUMP_FLOOR_DBFS && rise >= JUMP_DB && (!best || rise > best.rise)) best = { t, rise };
  }
  return best?.t ?? null;
}

export function readScore(samples: Float32Array, sheet: CueSheet): ScoreReading {
  const onsets = onsetTimes(samples, 0.5);
  const bands = [samples, lowBand(samples)];
  const high = difference(samples);
  const real = (t: number): boolean => [-0.01, 0, 0.01].some((d) => riseAt(samples, t + d) >= RISE_DB || riseAt(high, t + d) >= RISE_DB);
  const beat = 60 / sheet.bpm;
  const silences = sheet.silences.map((gap) => {
    const startS = cueSeconds(sheet, gap.bar, gap.beat); const endS = startS + gap.beats * beat;
    // The fade sits inside the window and codecs smear a little; measure the middle.
    const edge = Math.min(0.06, gap.beats * beat / 6);
    const dbfs = loudestBlock(samples, startS + edge, endS - edge);
    return { id: gap.id, startS, endS, dbfs, quiet: dbfs <= SILENCE_DBFS };
  });
  const accents = sheet.markers.filter((m) => m.kind !== "riser").map((marker): AccentReading => {
    const atS = cueSeconds(sheet, marker.bar, marker.beat);
    const onset = onsets.reduce<number | null>((best, t) => (best === null || Math.abs(t - atS) < Math.abs(best - atS) ? t : best), null);
    const near = onset !== null && Math.abs(onset - atS) <= ACCENT_TOLERANCE_S && real(onset);
    const jump = near ? null : jumpNear(bands, atS);
    const nearestS = jump ?? onset;
    // An accent on the very first sample has no earlier frame to rise from.
    const heard = atS < 0.03 ? rmsDb(samples, 0, 0.1) > SILENCE_DBFS : near || jump !== null;
    const bar = beat * sheet.meter;
    return { id: marker.id, kind: marker.kind as "drop" | "hit", atS, nearestS, offsetMs: nearestS === null ? null : Math.round((nearestS - atS) * 1000), heard,
      ...(marker.kind === "drop" && atS >= bar ? { liftDb: Math.round((rmsDb(samples, atS, atS + bar) - rmsDb(samples, atS - bar, atS)) * 10) / 10 } : {}) };
  });
  const durationS = samples.length / ONSET_SAMPLE_RATE;
  return { durationS, silences, accents, endDbfs: rmsDb(samples, durationS - 0.05, durationS) };
}

export async function measureScore(path: string, sheet: CueSheet, ffmpeg: string): Promise<ScoreReading> {
  return readScore(await decodeMono22k(path, ffmpeg), sheet);
}
