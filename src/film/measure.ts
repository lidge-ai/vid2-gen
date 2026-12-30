/** Measurements of the rendered picture that vid2 qa does not make: opening detail, still stretches from 1.5 s, whole-frame flashes. */
import { runChecked } from "../shared/index.ts";

export interface VideoReading { seconds: number; openingDetail: number; stills: [number, number][]; flashes: { max: number; atS: number } }

const luminance = (y: number): number => { const v = Math.min(1, Math.max(0, (y - 16) / 219)); return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };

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

export async function measureVideo(video: string, ffmpeg: string, fps: number, seconds: number): Promise<VideoReading> {
  const log = (await runChecked(ffmpeg, ["-hide_banner", "-i", video, "-an", "-vf",
    "scale=320:-2,signalstats,metadata=mode=print:key=lavfi.signalstats.YAVG,freezedetect=n=-60dB:d=1.5", "-f", "null", "-"])).stderr;
  const levels = [...log.matchAll(/signalstats\.YAVG=([\d.]+)/g)].map((m) => luminance(Number(m[1])));
  const starts = [...log.matchAll(/freeze_start:\s*([\d.]+)/g)].map((m) => Number(m[1]));
  const ends = [...log.matchAll(/freeze_end:\s*([\d.]+)/g)].map((m) => Number(m[1]));
  const first = await runChecked(ffmpeg, ["-v", "error", "-i", video, "-frames:v", "1", "-vf", "scale=160:-2,format=gray", "-f", "rawvideo", "pipe:1"]);
  const px = [...first.stdout];
  const mean = px.reduce((a, b) => a + b, 0) / Math.max(1, px.length);
  const openingDetail = Math.sqrt(px.reduce((a, b) => a + (b - mean) ** 2, 0) / Math.max(1, px.length));
  return { seconds, openingDetail, stills: starts.map((s, i) => [s, ends[i] ?? seconds]), flashes: countFlashes(levels, fps) };
}
