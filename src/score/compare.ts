/** Structural comparison of two cue sheets: the plan a film asks for and the sheet a song really plays. */
import type { CueSheet } from "./cue-sheet.ts";

export interface CueDifference { path: string; planned: string | null; actual: string | null }

const place = (cue: { bar: number; beat: number }): string => `bar ${cue.bar} beat ${cue.beat}`;

/** Cues the song adds on its own are not differences; anything the plan asks for must be there. */
export function compareSheets(plan: CueSheet, actual: CueSheet): CueDifference[] {
  const out: CueDifference[] = [];
  const add = (path: string, planned: string | null, got: string | null): void => { if (planned !== got) out.push({ path, planned, actual: got }); };
  add("bpm", String(plan.bpm), String(actual.bpm));
  add("meter", String(plan.meter), String(actual.meter));
  add("offset", String(plan.offset), String(actual.offset));
  add("bars", String(plan.bars), String(actual.bars));
  const section = (s: CueSheet["sections"][number] | undefined): string | null => (s ? `${s.role}, bar ${s.bar}, ${s.bars} bars` : null);
  for (const id of new Set([...plan.sections, ...actual.sections].map((s) => s.id))) {
    add(`sections.${id}`, section(plan.sections.find((s) => s.id === id)), section(actual.sections.find((s) => s.id === id)));
  }
  for (const marker of plan.markers) {
    const got = actual.markers.find((m) => m.id === marker.id);
    add(`markers.${marker.id}`, `${marker.kind} at ${place(marker)}`, got ? `${got.kind} at ${place(got)}` : null);
  }
  for (const gap of plan.silences) {
    const got = actual.silences.find((g) => g.id === gap.id);
    add(`silences.${gap.id}`, `${gap.beats} beats from ${place(gap)}`, got ? `${got.beats} beats from ${place(got)}` : null);
  }
  return out;
}
