/** Everything the gates look at, loaded once. */
import { existsSync } from "node:fs";
import { loadResolvedTimeline, timelineInputs } from "../pipeline/load.ts";
import type { LoadedTimeline } from "../pipeline/load.ts";
import { isVid2Error } from "../shared/index.ts";
import type { ResolvedScene } from "../timeline/index.ts";
import { parseCueSheet } from "../score/index.ts";
import type { CueSheet } from "../score/index.ts";
import { scoreProblems } from "./receipt.ts";
import { filmSheet, plannedShots } from "./plan.ts";
import type { PlannedShot } from "./plan.ts";
import { readJson, refuseOverwrite } from "./project.ts";
import type { Project } from "./project.ts";
import type { Shot } from "./schema.ts";
import { captionWindow, readableText } from "./text.ts";
import type { TextTrack, TextWindow } from "./text.ts";

export interface ShotView {
  shot: Shot; planned: PlannedShot; scenes: ResolvedScene[]; missing: string[];
  /** Frames the shot's scenes cover on the timeline (planned frames when no scene exists). */
  fromFrame: number; toFrame: number; caption: TextWindow | null; label: TextWindow | null;
}
export interface FilmContext {
  project: Project; loaded: LoadedTimeline; plan: CueSheet; sheet: CueSheet | null; fps: number; text: TextTrack; shots: ShotView[]; scoreProblems: string[];
}

export async function loadContext(project: Project): Promise<FilmContext> {
  const { film } = project;
  const loaded = await loadResolvedTimeline(project.at(film.timeline), project.dir, "require");
  const t = loaded.resolved;
  refuseOverwrite(project, timelineInputs(t));
  const fps = t.fps.num / t.fps.den;
  const cues = film.score.engine === "none" ? null : project.at(film.score.cues);
  const sheet = cues && existsSync(cues) ? parseCueSheet(await readJson(cues, "cue sheet"), film.score.engine === "none" ? "" : film.score.cues) : null;
  const text = readableText(t);
  const planned = plannedShots(film);
  const shots = film.shots.map((shot, i): ShotView => {
    const ids = shot.scenes ?? [shot.id];
    const scenes = t.scenes.filter((s) => ids.includes(s.id));
    const fromFrame = scenes[0]?.startFrame ?? Math.round(planned[i]!.startS * fps);
    const last = scenes.at(-1);
    const toFrame = last ? last.startFrame + last.frames : Math.round(planned[i]!.endS * fps);
    return { shot, planned: planned[i]!, scenes, missing: ids.filter((id) => !scenes.some((s) => s.id === id)), fromFrame, toFrame,
      caption: shot.caption ? captionWindow(text, shot.caption, fromFrame, toFrame, fps) : null,
      label: shot.truth.label ? captionWindow(text, shot.truth.label, fromFrame, toFrame, fps) : null };
  });
  return { project, loaded, plan: filmSheet(film), sheet, fps, text, shots, scoreProblems: sheet ? await scoreProblems(project) : [] };
}

/** A readable reason when the timeline cannot be loaded; other errors are bugs and propagate. */
export function loadProblem(error: unknown): string[] {
  if (!isVid2Error(error)) throw error;
  const issues = error.details?.["issues"];
  return [error.message, ...(Array.isArray(issues) ? issues.slice(0, 8).map((i) => { const x = i as { path?: string; message?: string }; return `${x.path ?? ""}: ${x.message ?? ""}`; }) : []),
    ...(error.fix ? [`Fix: ${error.fix}`] : [])];
}
