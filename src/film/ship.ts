/** vid2 film check (no render needed) and vid2 film ship (measures the delivered file and binds the evidence to its hash). */
import { existsSync, statSync } from "node:fs";
import { copyFile, mkdir, rm } from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import { z } from "zod";
import { decodeMono22k } from "../audio/beats.ts";
import { locateTools } from "../probe/index.ts";
import { frameArgs, mapLimit } from "../qa/artifacts.ts";
import { runQa } from "../qa/run.ts";
import { hashFile, packageVersion, runChecked } from "../shared/index.ts";
import { readScore } from "../score/index.ts";
import { cutHash } from "../pipeline/load.ts";
import { loadTimeline } from "../pipeline/timeline-file.ts";
import { readWords } from "./visible.ts";
import type { WordsReading } from "./visible.ts";
import { refreshBible } from "./bible.ts";
import { loadContext, loadProblem } from "./context.ts";
import type { FilmContext } from "./context.ts";
import { assetChecks } from "./gates/assets.ts";
import { briefChecks } from "./gates/brief.ts";
import { captionChecks, measuredCaptionChecks } from "./gates/captions.ts";
import { disclosureChecks } from "./gates/disclosure.ts";
import { editChecks, measuredEditChecks } from "./gates/edit.ts";
import { fileChecks } from "./gates/file.ts";
import type { RenderedFile } from "./gates/file.ts";
import { grooveChecks, measuredGrooveChecks } from "./gates/groove.ts";
import type { HeardScore } from "./gates/groove.ts";
import { measureVideo } from "./measure.ts";
import { readJson, shown, writeJson } from "./project.ts";
import type { Project } from "./project.ts";
import { gateSummary, NOT_CHECKED, skipped } from "./report.ts";
import type { FilmCheck, GateSummary } from "./report.ts";
import { signoffState } from "./signoff.ts";
import type { SignoffState } from "./signoff.ts";

export type ShipStatus = "pass" | "fail" | "incomplete";
export interface ShipReport {
  version: 1; tool: string; title: string; target: string; status: ShipStatus; at: string;
  evidence: { film: string; timeline: string | null; video: string | null; score: string | null; cues: string | null };
  gates: GateSummary[]; checks: FilmCheck[]; human: SignoffState; notChecked: readonly string[]; artifacts: Record<string, string>;
}

const statusOf = (checks: FilmCheck[]): ShipStatus => (checks.some((c) => c.status === "fail") ? "fail" : checks.some((c) => c.status === "not_run") ? "incomplete" : "pass");

/** Gates A-E and G on the manifest and timeline. A timeline that cannot load fails E1 and leaves the dependent gates not run. */
export async function staticChecks(project: Project): Promise<{ checks: FilmCheck[]; ctx: FilmContext | null }> {
  let ctx: FilmContext | null = null;
  let problem: string[] = [];
  try { ctx = await loadContext(project); } catch (error) { problem = loadProblem(error); }
  if (ctx) {
    const written = [...new Set([...ctx.text.frames.values()].flatMap((list) => list.map((t) => t.text)))];
    return { ctx, checks: [...await assetChecks(project, ctx.loaded.authored), ...briefChecks(project, written), ...captionChecks(ctx), ...disclosureChecks(ctx), ...editChecks(ctx), ...grooveChecks(ctx)] };
  }
  const assets = await loadTimeline(project.at(project.film.timeline), project.dir).then(({ timeline }) => assetChecks(project, timeline), () => [skipped("A1", "Every file in the film is listed", "timeline", "not_run", "the timeline cannot be read")]);
  const waits = ([["C1", "Every shot reads with the sound off"], ["D1", "Each shot says what kind of picture it is"], ["G1", "The song plays the planned cues"]] as const)
    .map(([id, title]) => skipped(id, title, "timeline", "not_run", "the timeline does not resolve yet"));
  const broken: FilmCheck = { id: "E1", gate: "E", title: "The cut follows the shot list", basis: "timeline", status: "fail", detail: problem, fix: "vid2 validate timeline.json; if media/score.wav or the cue sheet is missing, run vid2 film score" };
  return { ctx: null, checks: [...assets, ...briefChecks(project, []), waits[0]!, waits[1]!, broken, waits[2]!] };
}

export async function checkFilm(project: Project): Promise<{ status: ShipStatus; gates: GateSummary[]; checks: FilmCheck[] }> {
  const { checks } = await staticChecks(project);
  return { status: statusOf(checks), gates: gateSummary(checks), checks };
}

/** Phone-size stills: the exact pixels a feed shows, for a person to judge what no rule can. */
async function phoneStills(ctx: FilmContext, video: string, ffmpeg: string, frames: number, out: string): Promise<string> {
  const dir = join(out, "phone");
  await rm(dir, { recursive: true, force: true });
  await mkdir(dir, { recursive: true });
  const width = Math.round(ctx.project.target.phoneWidthPt / 2) * 2;
  await mapLimit(ctx.shots, 4, async (view, i) => {
    const frame = Math.min(frames - 1, Math.max(0, Math.round(view.caption ? (view.caption.fromFrame + view.caption.toFrame) / 2 : (view.fromFrame + view.toFrame) / 2)));
    await runChecked(ffmpeg, ["-v", "error", "-y", ...frameArgs(video, frame, ctx.fps, `scale=${width}:-2:flags=area`), "-update", "1", join(dir, `${String(i + 1).padStart(2, "0")}-${view.shot.id}.png`)]);
  });
  return dir;
}

const RenderRecord = z.looseObject({ cutHash: z.string().optional(), outputSha256: z.string().optional(), profile: z.string().optional() });

async function renderedFile(ctx: FilmContext, video: string, out: string): Promise<RenderedFile> {
  const tools = locateTools();
  // Waivers are for vid2 qa; here they are shown, not obeyed.
  const { resolved } = ctx.loaded; const { lufs, truePeak } = ctx.project.target.loudness;
  // The delivery target sets the loudness, not the timeline that is being judged.
  const timeline = { ...resolved, qa: { waivers: [] }, ...(resolved.audio ? { audio: { ...resolved.audio, loudness: { target: lufs, truePeak } } } : {}) };
  const qa = await runQa({ video, timeline, out, ffmpeg: tools.ffmpeg, ffprobe: tools.ffprobe });
  const record = existsSync(`${video}.render.json`) ? RenderRecord.safeParse(await readJson(`${video}.render.json`, "render record")).data ?? null : null;
  return { bytes: statSync(video).size, qa, cut: await cutHash(ctx.loaded), video: await hashFile(video), record: record && { cut: record.cutHash, sha256: record.outputSha256, profile: record.profile },
    waived: ctx.loaded.resolved.qa.waivers.map((w) => ({ check: w.check, range: [w.fromS, w.toS], reason: w.reason })) };
}

export async function shipFilm(project: Project): Promise<ShipReport> {
  const { film } = project;
  const { ctx, checks } = await staticChecks(project);
  const video = project.at(film.output);
  const report = project.at(film.report);
  // A run that dies half way must not leave the last result standing.
  await rm(report, { force: true });
  const evidence = join(dirname(report), basename(video).replace(/\.\w+$/, ""));
  const ready = ctx !== null && existsSync(video);
  const artifacts: Record<string, string> = {};
  let file: RenderedFile | null = null; let picture = null;
  let words: WordsReading[] | null = null;
  const heard: HeardScore = { score: null, film: null };
  const audio = film.score.engine === "none" ? null : project.at(film.score.audio);
  if (ready) {
    const { ffmpeg } = locateTools();
    file = await renderedFile(ctx, video, evidence);
    picture = await measureVideo(video, ffmpeg, ctx.fps, file.qa.facts);
    words = await readWords(ctx, video, file.qa.facts.frames, locateTools());
    artifacts["contact"] = shown(project, join(evidence, "contact.png"));
    artifacts["phone"] = shown(project, await phoneStills(ctx, video, ffmpeg, file.qa.facts.frames, evidence));
    if (ctx.sheet && audio && existsSync(audio) && file.qa.facts.audio) {
      heard.score = readScore(await decodeMono22k(audio, ffmpeg), ctx.sheet);
      heard.film = readScore(await decodeMono22k(video, ffmpeg), ctx.sheet);
    }
  }
  if (ctx) checks.push(...measuredEditChecks(ctx, picture), ...measuredGrooveChecks(ctx, heard, picture), ...measuredCaptionChecks(words));
  checks.push(...fileChecks(project.target, file, film.score.engine !== "none"));
  checks.sort((a, b) => a.id.localeCompare(b.id));
  const hash = async (path: string | null): Promise<string | null> => (path && existsSync(path) ? hashFile(path) : null);
  const videoHash = await hash(video);
  const human = await signoffState(project, videoHash);
  const result: ShipReport = { version: 1, tool: `vid2 ${packageVersion()}`, title: film.title, target: film.target, status: statusOf(checks), at: new Date().toISOString(),
    evidence: { film: (await hash(project.path))!, timeline: file?.cut ?? null, video: videoHash, score: await hash(audio), cues: await hash(film.score.engine === "none" ? null : project.at(film.score.cues)) },
    gates: gateSummary(checks), checks, human, notChecked: NOT_CHECKED, artifacts };
  await refreshBible(project);
  await writeJson(report, result);
  if (ready) await copyFile(report, join(evidence, "ship.json"));
  return result;
}
