/** Measurements of the rendered picture that vid2 qa does not make: opening detail, still stretches from 1.5 s, whole-frame flashes. */
import { runChecked } from "../shared/index.ts";

export interface VideoReading { seconds: number; openingDetail: number; stills: [number, number][]; flashes: { max: number; atS: number };
  /** Share of the picture that changes across a frame, and the most it changes over the same span shortly before. */
  changeAt(frame: number): { share: number; before: number } }

const luminance = (y: number): number => { const v = y / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };

/** WCAG 2.3.1 on frame averages: a flash is a pair of opposing changes of at least 10 % relative luminance whose darker side is under 0.8. */
export function countFlashes(levels: number[], fps: number): { max: number; atS: number } {
  const turns: number[] = [];
  let extreme = levels[0] ?? 0; let direction = 0;
  for (const [i, level] of levels.entries()) {
    const delta = level - extreme;
    if (direction >= 0 && level > extreme) { if (direction > 0 || delta >= 0.1) { if (direction === 0) turns.push(i); direction = 1; extreme = level; } continue; }
    if (direction <= 0 && level < extreme) { if (direction < 0 || -delta >= 0.1) { if (direction === 0) turns.push(i); direction = -1; extreme = level; } continue; }
    if (Math.abs(delta) >= 0.1 && Math.min(level, extreme) < 0.8) { turns.push(i); direction = Math.sign(delta); extreme = level; }
  }
  let max = 0; let atS = 0;
  for (const [i, start] of turns.entries()) {
    const inside = turns.slice(i).filter((t) => t < start + fps).length;
    if (Math.floor(inside / 2) > max) { max = Math.floor(inside / 2); atS = start / fps; }
  }
  return { max, atS };
}

/** Longer than this without any cell changing by STILL_LEVEL counts as a still stretch. */
const STILL_S = 1.5;
const STILL_LEVEL = 5;

/** Runs in which no cell of a small grey frame moves away from the run's first frame. A whole-frame average would miss a cursor or a growing bar. */
export function stillRuns(frames: Uint8Array[], fps: number): [number, number][] {
  const runs: [number, number][] = [];
  let start = 0;
  for (let i = 1; i <= frames.length; i++) {
    const moved = i === frames.length || frames[i]!.some((v, k) => Math.abs(v - frames[start]![k]!) >= STILL_LEVEL);
    if (!moved) continue;
    if ((i - start) / fps >= STILL_S) runs.push([start / fps, i / fps]);
    start = i;
  }
  return runs;
}

const CHANGE_LEVEL = 12;
export function changeAt(frames: Uint8Array[], frame: number): { share: number; before: number } {
  const pick = (i: number): Uint8Array => frames[Math.max(0, Math.min(frames.length - 1, i))]!;
  const share = (at: number): number => { const a = pick(at - 2); const b = pick(at + 4); let n = 0; for (let k = 0; k < a.length; k++) if (Math.abs(a[k]! - b[k]!) >= CHANGE_LEVEL) n++; return n / a.length; };
  const round = (v: number): number => Math.round(v * 1000) / 1000;
  return { share: round(share(frame)), before: round(Math.max(...[8, 12, 16, 20].map((d) => share(frame - d)))) };
}

const WIDTH = 160;
export async function measureVideo(video: string, ffmpeg: string, fps: number, facts: { width: number; height: number; durationS: number }): Promise<VideoReading> {
  const height = Math.max(2, Math.round(WIDTH * facts.height / facts.width / 2) * 2);
  const raw = (await runChecked(ffmpeg, ["-v", "error", "-i", video, "-an", "-vf", `scale=${WIDTH}:${height}:flags=area,format=gray`, "-f", "rawvideo", "pipe:1"])).stdout;
  const size = WIDTH * height;
  const frames = Array.from({ length: Math.floor(raw.length / size) }, (_, i): Uint8Array => raw.subarray(i * size, (i + 1) * size));
  const mean = (frame: Uint8Array): number => { let sum = 0; for (const v of frame) sum += v; return sum / size; };
  const first = frames[0] ?? new Uint8Array(size);
  const level = mean(first);
  const openingDetail = Math.sqrt(first.reduce((a, b) => a + (b - level) ** 2, 0) / size);
  return { seconds: facts.durationS, openingDetail, stills: stillRuns(frames, fps), flashes: countFlashes(frames.map((f) => luminance(mean(f))), fps), changeAt: (frame) => changeAt(frames, frame) };
}
