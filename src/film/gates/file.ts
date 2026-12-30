/** Gate F: the delivered file. vid2 qa measures it; the target profile sets the limits. */
import type { Target } from "../catalog.ts";
import type { QaCheck, QaReport } from "../../qa/report.ts";
import { check, skipped } from "../report.ts";
import type { FilmCheck } from "../report.ts";

export interface RenderedFile { bytes: number; qa: QaReport; cut: string; video: string; record: { cut?: string | undefined; sha256?: string | undefined; profile?: string | undefined } | null; waived: { check: string; range: [number, number]; reason: string }[] }
/** A black pause may be meant; anything longer is a hole in the film. */
const MEANT_BLACK_S = 1;

const rate = (fps: string): number => { const [n, d] = fps.split("/").map(Number); return n! / (d || 1); };
const from = (qa: QaReport, names: QaCheck[]): string[] => qa.issues.filter((i) => names.includes(i.check)).map((i) => i.message);

export function fileChecks(target: Target, file: RenderedFile | null, wantsSound: boolean): FilmCheck[] {
  const titles: [string, string][] = [["F1", "The file was rendered from this timeline"], ["F2", `Size and length for ${target.id}`], ["F3", "Encoding, length, black frames and sync"],
    ["F4", "Loudness"], ["F5", "Text margins in the picture"]];
  if (!file) return titles.map(([id, title]) => skipped(id, title, "measured", "not_run", "no rendered film", "vid2 film ship --render"));
  const { facts } = file.qa; const { output, durationS, maxFileMb } = target;
  const { record } = file;
  const stale = !record?.cut || !record.sha256 ? ["no render record from this vid2 next to the file (out/film.mp4.render.json)"] :
    [...(record.sha256 !== file.video ? ["the file is not the one vid2 rendered"] : []), ...(record.cut !== file.cut ? ["the timeline or one of its files changed after the render"] : []),
      ...(record.profile !== "final" ? [`rendered with the ${record.profile ?? "unknown"} profile`] : [])];
  const meant = file.qa.issues.filter((i) => i.check === "black" && i.range && i.range[1] - i.range[0] <= MEANT_BLACK_S
    && file.waived.some((w) => w.check === "black" && w.range[0] <= i.range![0] && w.range[1] >= i.range![1]));
  const broken = file.qa.issues.filter((i) => ["format", "duration", "black", "av_sync"].includes(i.check) && i.severity === "fail" && !meant.includes(i)).map((i) => i.message);
  const mb = file.bytes / 1e6;
  const size = [...(facts.width !== output.width || facts.height !== output.height ? [`${facts.width}x${facts.height}, target is ${output.width}x${output.height}`] : []),
    ...(rate(facts.fps) < target.fps[0] - 0.05 || rate(facts.fps) > target.fps[1] + 0.05 ? [`${rate(facts.fps).toFixed(2)} fps, ${target.id} takes ${target.fps.join("-")}`] : []),
    ...(!["mp4", "mov"].includes(facts.container) || !target.codecs.includes(facts.codec as "h264") ? [`${facts.container}/${facts.codec}, ${target.id} takes mp4 with ${target.codecs.join(" or ")}`] : []),
    ...(facts.durationS < durationS.min || facts.durationS > durationS.max ? [`${facts.durationS.toFixed(1)} s, allowed ${durationS.min}-${durationS.max} s`] : []),
    ...(mb > maxFileMb ? [`${mb.toFixed(1)} MB, at most ${maxFileMb} MB`] : [])];
  const sound = facts.audio ? [...from(file.qa, ["loudness"])] : wantsSound || target.sound === "expected" ? ["the film has no sound track"] : [];
  const measured = { width: facts.width, height: facts.height, fps: facts.fps, seconds: facts.durationS, megabytes: Math.round(mb * 100) / 100 };
  return [
    check("F1", titles[0]![1], "measured", stale, "file, timeline and every input match the render record", { fix: "vid2 film ship --render" }),
    check("F2", titles[1]![1], "measured", size, `${facts.width}x${facts.height}, ${facts.durationS.toFixed(1)} s, ${mb.toFixed(1)} MB`, { measured }),
    check("F3", titles[2]![1], "measured", broken, meant.length ? `vid2 qa found no failure; meant black: ${[...new Set(file.waived.filter((w) => w.check === "black").map((w) => w.reason))].join("; ")}` : "vid2 qa found no failure", { fix: "waivers in the timeline cover only black pauses up to 1 s here" }),
    facts.audio || sound.length ? check("F4", titles[3]![1], "measured", sound, `${facts.audio?.integrated} LUFS, ${facts.audio?.truePeak} dBTP`, { measured: { ...facts.audio } })
      : skipped("F4", titles[3]![1], "measured", "not_applicable", "a silent film"),
    check("F5", titles[4]![1], "measured", [...new Set(from(file.qa, ["text_safe"]))], "all text keeps the 5 % margins", { severity: "warn" }),
  ];
}
