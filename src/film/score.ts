/** Film ⇄ song: write the planned cues, let music2 compose or check the song, render it, and bring the song's changes back into the cut. */
import { existsSync } from "node:fs";
import { mkdir } from "node:fs/promises";
import { dirname } from "node:path";
import { locateTools } from "../probe/index.ts";
import { compareSheets, measureScore, music2, parseCueSheet, SILENCE_DBFS, withSeconds } from "../score/index.ts";
import type { CueDifference, CueSheet, Music2Context, ScoreReading } from "../score/index.ts";
import { hashFile, Vid2Error } from "../shared/index.ts";
import { refreshBible } from "./bible.ts";
import { readReceipt, writeReceipt } from "./receipt.ts";
import { filmFromSheet, filmSheet } from "./plan.ts";
import type { ShotChange } from "./plan.ts";
import { editFilm, readJson, writeJson } from "./project.ts";
import type { Project } from "./project.ts";

export interface ScoreResult { engine: "music2" | "file"; composed: boolean; plan: string; cues: string; audio: string; song?: string; reading: ScoreReading; warnings: string[] }

export async function writePlan(project: Project): Promise<{ sheet: CueSheet; path: string }> {
  const { score } = project.film;
  if (score.engine === "none") throw new Vid2Error("E_INPUT", `this film has no score: ${score.reason}`, { fix: 'set score.engine to "music2" or "file" in film.json' });
  const sheet = filmSheet(project.film);
  const path = project.at(score.plan);
  await writeJson(path, sheet);
  return { sheet, path };
}

function mismatch(differences: CueDifference[]): Vid2Error {
  return new Vid2Error("E_INPUT", "the song and the shot list disagree", { details: { differences },
    fix: "vid2 film sync makes the cut follow the song; vid2 film score --recompose writes a new song from the shot list" });
}

async function trustAsset(project: Project, path: string, what: string): Promise<void> {
  if (project.film.assets.some((a) => project.at(a.path) === project.at(path))) return;
  await editFilm(project, (raw) => { raw["assets"] = [...(raw["assets"] as unknown[] | undefined ?? []), { path, what, origin: "music2", license: "own" }]; });
}

export async function scoreFilm(project: Project, opts: { recompose?: boolean; music2?: Music2Context } = {}): Promise<ScoreResult> {
  const { film } = project; const { score } = film;
  const { sheet: plan, path: planPath } = await writePlan(project);
  if (score.engine === "none") throw new Vid2Error("E_INTERNAL", "unreachable: a film without a score has no plan");
  const audio = project.at(score.audio); const cues = project.at(score.cues);
  const warnings: string[] = [];
  let composed = false;
  if (score.engine === "music2") {
    const song = project.at(score.song);
    if (existsSync(audio) && (await readReceipt(audio))?.audio !== await hashFile(audio)) throw new Vid2Error("E_INPUT", `${score.audio} was not made by vid2 film score and would be overwritten`, {
      fix: 'delete it if it is an old render, move it, or set score.engine to "file" to use it as the score' });
    await mkdir(dirname(song), { recursive: true }); await mkdir(dirname(audio), { recursive: true });
    const call = async (args: string[]): Promise<Record<string, unknown>> => { const r = await music2(args, opts.music2); warnings.push(...r.warnings); return r.data; };
    if (opts.recompose || !existsSync(song)) {
      await call(["score", planPath, "--genre", score.genre, ...(score.key ? ["--key", score.key] : []), "--seed", String(score.seed), "--title", film.title.slice(0, 120), "-o", song, "--force"]);
      composed = true;
    }
    await call(["cues", song, "-o", cues, "--force"]);
    const differences = compareSheets(plan, parseCueSheet(await readJson(cues, "cue sheet"), score.cues));
    if (differences.length) throw mismatch(differences);
    await call(["render", song, "-o", audio]);
    await writeReceipt(project);
    await trustAsset(project, score.audio, "Original score composed for this film with music2");
  } else {
    if (!existsSync(audio)) throw new Vid2Error("E_NOT_FOUND", `score audio not found: ${score.audio}`);
    if (!existsSync(cues)) await writeJson(cues, plan);
    const differences = compareSheets(plan, parseCueSheet(await readJson(cues, "cue sheet"), score.cues));
    if (differences.length) throw mismatch(differences);
  }
  await refreshBible(project);
  const reading = await measureScore(audio, plan, locateTools().ffmpeg);
  for (const gap of reading.silences) if (!gap.quiet) warnings.push(`silence ${gap.id} measures ${gap.dbfs} dBFS, needs ${SILENCE_DBFS}`);
  for (const accent of reading.accents) if (!accent.heard) warnings.push(`${accent.kind} ${accent.id} has no attack within 50 ms`);
  return { engine: score.engine, composed, plan: planPath, cues, audio, ...(score.engine === "music2" ? { song: project.at(score.song) } : {}), reading, warnings };
}

export interface SyncResult { changes: ShotChange[]; timeline: ShotChange[]; manual: string[] }

/** The song was edited: re-export its cues and move shots, cue positions and single-scene durations to match. */
export async function syncFilm(project: Project, opts: { dryRun?: boolean; music2?: Music2Context } = {}): Promise<SyncResult> {
  const { score } = project.film;
  if (score.engine === "none") throw new Vid2Error("E_INPUT", "this film has no score to follow");
  let sheet: CueSheet;
  if (score.engine === "music2") {
    const { data } = await music2(["cues", project.at(score.song)], opts.music2);
    sheet = parseCueSheet(data["sheet"], "music2 cues");
  } else sheet = parseCueSheet(await readJson(project.at(score.cues), "cue sheet"), score.cues);
  const { film, changes } = filmFromSheet(project.film, sheet);
  const manual: string[] = []; const moved: ShotChange[] = [];
  const path = project.at(project.film.timeline);
  const timeline = await readJson(path, "timeline") as { scenes?: { id?: string; duration?: unknown }[] };
  for (const change of changes) {
    if (change.field !== "bars") continue;
    const shot = project.film.shots.find((s) => s.id === change.shot)!;
    const ids = shot.scenes ?? [shot.id];
    const scene = ids.length === 1 ? timeline.scenes?.find((s) => s.id === ids[0]) : undefined;
    if (scene?.duration === `${String(change.from)}bar`) { scene.duration = `${String(change.to)}bar`; moved.push({ ...change, field: "duration" }); }
    else manual.push(`shot ${shot.id} is now ${String(change.to)} bars: change the durations of ${ids.join(", ")} yourself`);
  }
  if (opts.dryRun) return { changes, timeline: moved, manual };
  await editFilm(project, (raw) => {
    const authored = raw["score"] as Record<string, unknown>;
    authored["bpm"] = film.score.bpm; authored["meter"] = film.score.meter;
    const shots = raw["shots"] as Record<string, unknown>[];
    film.shots.forEach((shot, i) => { const s = shots[i]!; s["bars"] = shot.bars; s["section"] = shot.section; s["cues"] = shot.cues; s["silences"] = shot.silences; });
  });
  if (moved.length) await writeJson(path, timeline);
  await writeJson(project.at(score.cues), withSeconds(sheet));
  await writeJson(project.at(score.plan), filmSheet(film));
  await refreshBible(project);
  return { changes, timeline: moved, manual };
}
