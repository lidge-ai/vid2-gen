/** Gate F: the delivered file. vid2 qa measures it; the target profile sets the limits. */
import type { Target } from "../catalog.ts";
import type { QaCheck, QaReport } from "../../qa/report.ts";
import { check, skipped } from "../report.ts";
import type { FilmCheck } from "../report.ts";

export interface RenderedFile { bytes: number; qa: QaReport; renderedHash: string | null; profile: string | null; currentHash: string }

const rate = (fps: string): number => { const [n, d] = fps.split("/").map(Number); return n! / (d || 1); };
const from = (qa: QaReport, names: QaCheck[], severity?: "fail" | "warn"): string[] =>
  qa.issues.filter((i) => names.includes(i.check) && i.status === "open" && (!severity || i.severity === severity)).map((i) => i.message);

export function fileChecks(target: Target, file: RenderedFile | null, wantsSound: boolean): FilmCheck[] {
  const titles: [string, string][] = [["F1", "The file was rendered from this timeline"], ["F2", `Size and length for ${target.id}`], ["F3", "Encoding, length, black frames and sync"],
    ["F4", "Loudness"], ["F5", "Text contrast and margins in the picture"]];
  if (!file) return titles.map(([id, title]) => skipped(id, title, "measured", "not_run", "no rendered film", "vid2 film ship --render"));
  const { facts } = file.qa; const { output, durationS, maxFileMb } = target;
  const stale = file.renderedHash === null ? ["no render record next to the file (out/film.mp4.render.json)"] : file.renderedHash !== file.currentHash ? ["the timeline or its sources changed after the render"] :
    file.profile !== "final" ? [`rendered with the ${file.profile} profile`] : [];
  const mb = file.bytes / 1e6;
  const size = [...(facts.width !== output.width || facts.height !== output.height ? [`${facts.width}x${facts.height}, target is ${output.width}x${output.height}`] : []),
    ...(Math.abs(rate(facts.fps) - output.fps) > 0.1 ? [`${rate(facts.fps).toFixed(2)} fps, target is ${output.fps}`] : []),
    ...(facts.durationS < durationS.min || facts.durationS > durationS.max ? [`${facts.durationS.toFixed(1)} s, allowed ${durationS.min}-${durationS.max} s`] : []),
    ...(mb > maxFileMb ? [`${mb.toFixed(1)} MB, at most ${maxFileMb} MB`] : [])];
  const sound = facts.audio ? [...from(file.qa, ["loudness"])] : wantsSound || target.sound === "expected" ? ["the film has no sound track"] : [];
  const measured = { width: facts.width, height: facts.height, fps: facts.fps, seconds: facts.durationS, megabytes: Math.round(mb * 100) / 100 };
  return [
    check("F1", titles[0]![1], "measured", stale, "timeline hash matches the render record", { fix: "vid2 film ship --render" }),
    check("F2", titles[1]![1], "measured", size, `${facts.width}x${facts.height}, ${facts.durationS.toFixed(1)} s, ${mb.toFixed(1)} MB`, { measured }),
    check("F3", titles[2]![1], "measured", from(file.qa, ["format", "duration", "black", "av_sync"], "fail"), "vid2 qa found no failure"),
    facts.audio || sound.length ? check("F4", titles[3]![1], "measured", sound, `${facts.audio?.integrated} LUFS, ${facts.audio?.truePeak} dBTP`, { measured: { ...facts.audio } })
      : skipped("F4", titles[3]![1], "measured", "not_applicable", "a silent film"),
    check("F5", titles[4]![1], "measured", [...new Set(from(file.qa, ["contrast", "text_safe"]))], "contrast samples and 5 % margins are fine", { severity: "warn" }),
  ];
}
