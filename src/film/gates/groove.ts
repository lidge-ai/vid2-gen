/** Gate G: the song and the cut share one grid, and the audio really does what the cue sheet says. */
import { existsSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { compareSheets, cueSeconds, DROP_LIFT_DB, SILENCE_DBFS } from "../../score/index.ts";
import type { ScoreReading } from "../../score/index.ts";
import type { FilmContext } from "../context.ts";
import type { VideoReading } from "../measure.ts";
import { check, skipped } from "../report.ts";
import type { CheckStatus, FilmCheck } from "../report.ts";

const NONE = "the film has no score";

function onGrid(ctx: FilmContext): string[] {
  const { film } = ctx.project;
  if (film.score.engine === "none") return [];
  const { authored, path } = ctx.loaded;
  const out: string[] = [];
  const base = dirname(path);
  const map = authored.beat && "map" in authored.beat ? resolve(base, authored.beat.map) : null;
  if (map !== ctx.project.at(film.score.cues)) out.push(`the timeline's beat.map is not ${film.score.cues}`);
  const music = authored.audio?.music;
  const source = music && "source" in music ? authored.sources[music.source] : undefined;
  if (!source || !("path" in source) || resolve(base, source.path) !== ctx.project.at(film.score.audio)) out.push(`the timeline's music is not ${film.score.audio}`);
  return out;
}

/** Frames where the picture changes: cuts, layers arriving, camera and stage states, typed cues. */
function changeFrames(ctx: FilmContext): number[] {
  return ctx.loaded.resolved.scenes.flatMap((s) => [s.startFrame, s.startFrame + (s.transitionIn?.frames ?? 0), ...s.layers.map((l) => l.absoluteStartFrame),
    ...s.effects.flatMap((e) => (e.absoluteAtFrame === undefined ? [] : [e.absoluteAtFrame]))]);
}

export function grooveChecks(ctx: FilmContext): FilmCheck[] {
  const titles = { G1: "The song plays the planned cues", G2: "Picture and music share one grid", G3: "Drops and hits land on a change of picture" };
  if (ctx.project.film.score.engine === "none" && ctx.loaded.authored.audio?.music) return [check("G1", titles.G1, "timeline", ["the timeline plays music, but film.json says the film has none"], "", { fix: "set score.engine, or remove audio.music" })];
  if (ctx.project.film.score.engine === "none") return Object.entries(titles).map(([id, title]) => skipped(id, title, "timeline", "not_applicable", NONE));
  const { sheet, plan } = ctx;
  if (!sheet) return Object.entries(titles).map(([id, title]) => skipped(id, title, "timeline", "not_run", "no cue sheet from the song yet", "vid2 film score"));
  const differences = compareSheets(plan, sheet).map((d) => `${d.path}: planned ${d.planned ?? "nothing"}, song has ${d.actual ?? "nothing"}`).concat(ctx.scoreProblems);
  const changes = changeFrames(ctx);
  const late = sheet.markers.filter((m) => m.kind !== "riser").flatMap((m) => {
    const frame = cueSeconds(sheet, m.bar, m.beat) * ctx.fps;
    const near = Math.min(...changes.map((f) => Math.abs(f - frame)));
    return near <= 2 ? [] : [{ kind: m.kind, text: `${m.kind} ${m.id} at ${(frame / ctx.fps).toFixed(2)} s: nearest change is ${(near / ctx.fps).toFixed(2)} s away` }];
  });
  const status: CheckStatus = late.some((l) => l.kind === "drop") ? "fail" : late.length ? "warn" : "pass";
  return [
    check("G1", titles.G1, "timeline", differences, `${sheet.sections.length} sections, ${sheet.markers.length} markers, ${sheet.silences.length} silences`,
      { fix: "vid2 film sync follows the song; vid2 film score --recompose rewrites the song from the shot list" }),
    check("G2", titles.G2, "timeline", onGrid(ctx), `${sheet.bpm} bpm from one cue sheet`),
    { id: "G3", gate: "G", title: titles.G3, basis: "timeline", status, detail: late.length ? late.map((l) => l.text) : ["every accent has a cut, an arriving layer or a flash within two frames"],
      ...(late.length ? { fix: "start a scene or layer on the marker's bar, or move the marker" } : {}) },
  ];
}

export interface HeardScore { score: ScoreReading | null; film: ScoreReading | null }
/** Under this share of the picture nothing a viewer would notice has changed. */
const SEEN_SHARE = 0.01;

export function measuredGrooveChecks(ctx: FilmContext, heard: HeardScore, video: VideoReading | null): FilmCheck[] {
  const titles = { G4: "Silences are silent in the music", G5: "Drops and hits can be heard in the film", G6: "Drops can be seen in the film" };
  const { film } = ctx.project;
  if (film.score.engine === "none") return Object.entries(titles).map(([id, title]) => skipped(id, title, "measured", "not_applicable", NONE));
  if (!heard.score || !heard.film || !video) {
    const why = existsSync(ctx.project.at(film.score.audio)) ? "no rendered film with sound" : `${film.score.audio} is missing`;
    return Object.entries(titles).map(([id, title]) => skipped(id, title, "measured", "not_run", why, "vid2 film score, then render"));
  }
  const loud = heard.score.silences.filter((s) => !s.quiet).map((s) => `${s.id}: ${s.dbfs} dBFS in the music between ${s.startS.toFixed(2)} and ${s.endS.toFixed(2)} s, needs ${SILENCE_DBFS}`);
  const faint = heard.film.accents.filter((a) => !a.heard).map((a) => `${a.kind} ${a.id} at ${a.atS.toFixed(2)} s: ${a.offsetMs === null ? "no attack found" : `nearest attack is ${Math.abs(a.offsetMs)} ms ${a.offsetMs < 0 ? "early" : "late"}`}`);
  const flat = heard.film.accents.filter((a) => a.kind === "drop" && a.liftDb !== undefined && a.liftDb < DROP_LIFT_DB)
    .map((a) => `drop ${a.id}: only ${a.liftDb} dB louder than the bar before, aim for ${DROP_LIFT_DB} dB`);
  const seen = heard.film.accents.filter((a) => a.kind === "drop").map((a) => ({ id: a.id, atS: a.atS, ...video.changeAt(Math.round(a.atS * ctx.fps)) }));
  const unseen = seen.filter((s) => s.share < SEEN_SHARE).map((s) => `drop ${s.id} at ${s.atS.toFixed(2)} s: the picture does not change`);
  const even = seen.filter((s) => s.share >= SEEN_SHARE && s.share < s.before * 1.2).map((s) => `drop ${s.id} at ${s.atS.toFixed(2)} s: the picture changes no more than just before it`);
  const accents = heard.film.accents.length;
  const five = check("G5", titles.G5, "measured", [...faint, ...flat], `${accents} accents within 50 ms`, { measured: { accents: heard.film.accents } });
  return [
    heard.score.silences.length ? check("G4", titles.G4, "measured", loud, `${heard.score.silences.length} silences at or under ${SILENCE_DBFS} dBFS`, { measured: { silences: heard.score.silences } })
      : skipped("G4", titles.G4, "measured", "not_applicable", "the plan has no silence"),
    accents ? { ...five, status: faint.length ? "fail" : flat.length ? "warn" : "pass" } : skipped("G5", titles.G5, "measured", "not_applicable", "the plan has no drop or hit"),
    seen.length ? { ...check("G6", titles.G6, "measured", [...unseen, ...even], `${seen.length} drops change the picture`, { measured: { seen } }), status: unseen.length ? "fail" : even.length ? "warn" : "pass" }
      : skipped("G6", titles.G6, "measured", "not_applicable", "the plan has no drop"),
  ];
}
