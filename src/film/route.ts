/** From a few facts about the film to a target, a story form, a tempo and bar counts. Pure rules: the same facts give the same answer. */
import { Vid2Error } from "../shared/index.ts";
import { formById, targetById } from "./catalog.ts";
import type { Form } from "./catalog.ts";
import { scoreDefaults } from "./choices.ts";

export const PLACES = { x: "x-landscape", "x-phone": "x-vertical", youtube: "youtube-landscape", shorts: "shorts-vertical", reels: "reels-vertical", tiktok: "tiktok-vertical", vertical: "vertical-safe", web: "web-loop" } as const;
export const SUBJECTS = { product: "result-first", change: "before-after", idea: "one-idea", release: "what-changed" } as const;
export const MOODS = { upbeat: "house", calm: "lofi_hiphop", playful: "boom_bap", machine: "techno" } as const;
export interface RouteFacts { place: string; subject: string; mood?: string | undefined; seconds?: number | undefined }
export interface FittedShot { id: string; role: Form["shots"][number]["role"]; bars: number; startS: number; seconds: number }
export interface Route { target: string; form: string; genre: string | null; bpm: number; seconds: number; shots: FittedShot[]; because: string[]; next: string }

/** Stretch or shrink a form to a length in whole bars. The payoff grows first and shrinks last; an end card stays one bar. */
export function fitForm(form: Form, bpm: number, meter: number, seconds: number): number[] {
  const bars = form.shots.map((s) => s.bars);
  const want = Math.max(form.shots.length, Math.round(seconds / (meter * 60 / bpm)));
  const order = (roles: string[]): number[] => roles.flatMap((role) => form.shots.flatMap((s, i) => (s.role === role ? [i] : [])));
  const total = (): number => bars.reduce((a, b) => a + b, 0);
  const grow = order(["payoff", "proof", "setup"]); const shrink = order(["proof", "setup", "hook", "payoff"]);
  for (let k = 0; total() < want; k++) bars[grow[k % grow.length]!]!++;
  for (let k = 0, stuck = 0; total() > want && stuck <= shrink.length; k++) {
    const i = shrink[k % shrink.length]!;
    if (bars[i]! > 1) { bars[i]!--; stuck = 0; } else stuck++;
  }
  return bars;
}

function choose<T extends Record<string, string>>(table: T, key: string, what: string): string {
  const value = Object.hasOwn(table, key) ? table[key] : undefined;
  if (!value) throw new Vid2Error("E_INPUT", `unknown ${what}: ${key}`, { details: { [what]: Object.keys(table) }, fix: `use --${what} ${Object.keys(table).join("|")}` });
  return value;
}

export function routeFilm(facts: RouteFacts): Route {
  const target = targetById(choose(PLACES, facts.place, "place"));
  const form = formById(target.loop ? "silent-loop" : choose(SUBJECTS, facts.subject, "subject"));
  const mood = facts.mood ?? (facts.subject === "idea" ? "calm" : "upbeat");
  const genre = target.sound === "none" ? null : choose(MOODS, mood, "mood");
  const { bpm } = scoreDefaults(genre ?? "none");
  const [low, high] = target.durationS.suggested;
  const seconds = facts.seconds ?? Math.min(high, Math.max(low, 20));
  if (!(seconds >= target.durationS.min && seconds <= target.durationS.max)) throw new Vid2Error("E_INPUT", `${target.id} takes ${target.durationS.min}-${target.durationS.max} s, not ${seconds}`);
  const bars = fitForm(form, bpm, 4, seconds);
  const barS = 240 / bpm;
  let at = 0;
  const shots = form.shots.map((s, i) => { const shot = { id: s.id, role: s.role, bars: bars[i]!, startS: Math.round(at * 100) / 100, seconds: Math.round(bars[i]! * barS * 100) / 100 }; at += bars[i]! * barS; return shot; });
  return { target: target.id, form: form.id, genre, bpm, seconds: Math.round(at * 100) / 100, shots,
    because: [target.useWhen, form.useWhen, genre ? `${genre} at ${bpm} bpm: one bar is ${barS.toFixed(1)} s` : "this place plays without sound",
      ...(seconds < low || seconds > high ? [`${seconds} s is outside the suggested ${low}-${high} s for ${target.id}`] : [])],
    next: `vid2 film init my-film --target ${target.id} --form ${form.id}${genre ? ` --genre ${genre}` : " --genre none"} --seconds ${seconds}` };
}
