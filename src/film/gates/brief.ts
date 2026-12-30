/** Gate B: one claim, no placeholders, a length the target takes. */
import type { Project } from "../project.ts";
import { check } from "../report.ts";
import type { FilmCheck } from "../report.ts";
import { PLACEHOLDER } from "../schema.ts";
import { filmSheet } from "../plan.ts";

/** House rule: a claim people can repeat after one viewing. */
const MAX_WORDS = 14;
const MAX_CJK_CHARS = 32;

function placeholders(value: unknown, path: string): string[] {
  if (typeof value === "string") return value.includes(PLACEHOLDER) ? [path] : [];
  if (Array.isArray(value)) return value.flatMap((v, i) => placeholders(v, `${path}[${i}]`));
  return value && typeof value === "object" ? Object.entries(value).flatMap(([k, v]) => placeholders(v, path ? `${path}.${k}` : k)) : [];
}

export function claimProblems(claim: string): string[] {
  const text = claim.trim();
  const out: string[] = [];
  const sentences = text.split(/[.!?。]+(?:\s|$)/).filter((s) => s.trim());
  if (sentences.length > 2) out.push(`${sentences.length} sentences: keep one thought (two short halves are fine)`);
  const count = text.split(/\s+/).length;
  const cjk = [...text].filter((c) => /[\p{Script=Han}\p{Script=Hangul}\p{Script=Hiragana}\p{Script=Katakana}]/u.test(c)).length;
  if (cjk > MAX_CJK_CHARS || (cjk === 0 && count > MAX_WORDS)) out.push(`${count} words: at most ${MAX_WORDS} (or ${MAX_CJK_CHARS} Korean, Chinese or Japanese characters)`);
  if ((text.match(/[,;、]/g) ?? []).length >= 2) out.push("reads like a list of features: pick the one the film proves");
  return out;
}

export function briefChecks({ film, target }: Project, timelineText: string[]): FilmCheck[] {
  const seconds = filmSheet(film).durationS!;
  const { min, max, suggested } = target.durationS;
  const open = [...placeholders(film, ""), ...timelineText.filter((t) => t.includes(PLACEHOLDER)).map((t) => `timeline text "${t}"`)];
  return [
    check("B1", "Nothing is left to fill in", "declared", open.map((p) => `${p} still says ${PLACEHOLDER}`), "no placeholders"),
    check("B2", "One claim a viewer can repeat", "declared", claimProblems(film.brief.claim), `"${film.brief.claim}"`, { fix: "move the other points to other films" }),
    check("B3", `Length fits ${target.id}`, "declared", seconds < min || seconds > max ? [`${seconds.toFixed(1)} s, allowed ${min}-${max} s`] : [], `${seconds.toFixed(1)} s (suggested ${suggested[0]}-${suggested[1]} s)`,
      { measured: { seconds, min, max } }),
  ];
}
