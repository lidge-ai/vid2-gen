/** Shot list ⇄ cue sheet. A shot is one section of whole bars; its cues are bar positions inside the shot. */
import { packageVersion, Vid2Error } from "../shared/index.ts";
import { cueSeconds, parseCueSheet, withSeconds } from "../score/index.ts";
import type { CueSheet } from "../score/index.ts";
import type { Film } from "./schema.ts";

export interface PlannedShot { id: string; bar: number; startS: number; endS: number }

export function filmSheet(film: Film): CueSheet {
  const { bpm, meter } = film.score;
  let bar = 1;
  const sheet = { kind: "cue-sheet", version: 1, bpm, meter, offset: 0, bars: film.shots.reduce((sum, shot) => sum + shot.bars, 0),
    sections: [] as unknown[], markers: [] as unknown[], silences: [] as unknown[], source: { tool: "vid2", version: packageVersion(), file: "film.json" } };
  for (const shot of film.shots) {
    sheet.sections.push({ id: shot.id, role: shot.section, bar, bars: shot.bars });
    for (const cue of shot.cues) sheet.markers.push({ ...cue, bar: bar + cue.bar - 1 });
    for (const gap of shot.silences) sheet.silences.push({ ...gap, bar: bar + gap.bar - 1 });
    bar += shot.bars;
  }
  return withSeconds(parseCueSheet(sheet, "film.json shots"));
}

export function plannedShots(film: Film): PlannedShot[] {
  const sheet = filmSheet(film);
  return sheet.sections.map((s) => ({ id: s.id, bar: s.bar, startS: cueSeconds(sheet, s.bar), endS: cueSeconds(sheet, s.bar + s.bars) }));
}

export interface ShotChange { shot: string; field: string; from: unknown; to: unknown }

/** The shot list that follows a song: same shots in the same order, with the song's tempo, bars and cue positions. */
export function filmFromSheet(film: Film, sheet: CueSheet): { film: Film; changes: ShotChange[] } {
  const ids = sheet.sections.map((s) => s.id);
  if (ids.join() !== film.shots.map((s) => s.id).join()) {
    throw new Vid2Error("E_INPUT", "the song's sections are not the film's shots in the same order", {
      details: { shots: film.shots.map((s) => s.id), sections: ids }, fix: "name the song's sections after the shots, or change the shot list first" });
  }
  const changes: ShotChange[] = [];
  const note = (shot: string, field: string, from: unknown, to: unknown): void => { if (JSON.stringify(from) !== JSON.stringify(to)) changes.push({ shot, field, from, to }); };
  note("score", "bpm", film.score.bpm, sheet.bpm);
  note("score", "meter", film.score.meter, sheet.meter);
  const known = new Set(film.shots.flatMap((s) => [...s.cues, ...s.silences].map((c) => c.id)));
  const shots = film.shots.map((shot, i) => {
    const section = sheet.sections[i]!;
    const inside = (cue: { bar: number }): boolean => cue.bar >= section.bar && cue.bar < section.bar + section.bars;
    const local = <T extends { id: string; bar: number; beat: number }>(cue: T): T => ({ ...cue, bar: cue.bar - section.bar + 1 });
    const cues = sheet.markers.filter((m) => known.has(m.id) && inside(m)).map((m) => local({ id: m.id, kind: m.kind, bar: m.bar, beat: m.beat }));
    const silences = sheet.silences.filter((g) => known.has(g.id) && inside(g)).map((g) => local({ id: g.id, bar: g.bar, beat: g.beat, beats: g.beats }));
    note(shot.id, "bars", shot.bars, section.bars); note(shot.id, "section", shot.section, section.role);
    note(shot.id, "cues", shot.cues, cues); note(shot.id, "silences", shot.silences, silences);
    return { ...shot, bars: section.bars, section: section.role, cues, silences };
  });
  return { film: { ...film, score: { ...film.score, bpm: sheet.bpm, meter: sheet.meter }, shots }, changes };
}
