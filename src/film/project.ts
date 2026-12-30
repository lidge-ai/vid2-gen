/** A film project folder: film.json and the files it names. */
import { existsSync } from "node:fs";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname, isAbsolute, join, normalize, relative, resolve, sep } from "node:path";
import { randomUUID } from "node:crypto";
import { Vid2Error } from "../shared/index.ts";
import { FilmSchema } from "./schema.ts";
import type { Film } from "./schema.ts";
import { targetById } from "./catalog.ts";
import type { Target } from "./catalog.ts";

export const FILM_FILE = "film.json";
export interface Project { dir: string; path: string; film: Film; target: Target; at(file: string): string }

export async function readJson(path: string, what: string): Promise<unknown> {
  let raw: string;
  try { raw = await readFile(path, "utf8"); }
  catch (cause) { throw new Vid2Error("E_NOT_FOUND", `cannot read ${what}: ${path}`, { cause }); }
  try { return JSON.parse(raw) as unknown; }
  catch (cause) { throw new Vid2Error("E_INPUT", `invalid JSON in ${what}: ${path}`, { cause }); }
}

export async function writeJson(path: string, value: unknown): Promise<void> {
  await mkdir(dirname(path), { recursive: true });
  const temp = `${path}.${randomUUID()}.tmp`;
  await writeFile(temp, `${JSON.stringify(value, null, 2)}\n`);
  await rename(temp, path);
}

export function parseFilm(value: unknown, label: string): Film {
  const parsed = FilmSchema.safeParse(value);
  if (!parsed.success) throw new Vid2Error("E_SCHEMA", `invalid film manifest: ${label}`, {
    details: { issues: parsed.error.issues.map(({ path, message }) => ({ path: path.join("."), message })) }, fix: "see structure/film.md or vid2 film schema" });
  const seen = new Set<string>();
  for (const id of parsed.data.shots.flatMap((shot) => [shot.id, ...shot.cues.map((c) => `cue ${c.id}`), ...shot.silences.map((s) => `cue ${s.id}`)])) {
    if (seen.has(id)) throw new Vid2Error("E_SCHEMA", `duplicate id in ${label}: ${id}`);
    seen.add(id);
  }
  const clash = pathProblem(parsed.data);
  if (clash) throw new Vid2Error("E_INPUT", `${label}: ${clash}`, { fix: "give every written file its own path inside the project folder" });
  return parsed.data;
}

/** Files vid2 writes stay inside the project and never share a path with each other, the manifest or a listed asset. */
function pathProblem(film: Film): string | null {
  const { score } = film;
  const written: [string, string][] = [["output", film.output], ["report", film.report], ["signoff", film.signoff], ...(score.engine === "none" ? [] : [["score.plan", score.plan], ["score.cues", score.cues]] as [string, string][]),
    ...(score.engine === "music2" ? [["score.song", score.song], ["score.audio", score.audio]] as [string, string][] : [])];
  const key = (path: string): string => normalize(path).split("\\").join("/").toLowerCase();
  const taken = new Map([[FILM_FILE, "the manifest"], ["bible.md", "BIBLE.md"], [key(film.timeline), "the timeline"], [key(`${film.output}.render.json`), "the render record"]]);
  if (score.engine === "music2") taken.set(key(`${score.audio}.json`), "the score record");
  if (score.engine === "file") taken.set(key(score.audio), "score.audio");
  for (const [name, path] of written) {
    if (isAbsolute(path) || key(path).startsWith("../") || key(path) === "..") return `${name} ${path} is outside the project folder`;
    const other = taken.get(key(path));
    if (other) return `${name} ${path} would overwrite ${other}`;
    taken.set(key(path), name);
  }
  const kept = film.assets.find((a) => a.origin !== "music2" && key(a.path) !== key(score.engine === "file" ? score.audio : "") && taken.has(key(a.path)));
  return kept ? `${taken.get(key(kept.path))} would overwrite the asset ${kept.path}` : null;
}

/** Every file vid2 writes for a film, including the records it keeps beside them. */
export function writtenFiles(film: Film): string[] {
  const { score } = film;
  return [film.output, `${film.output}.render.json`, film.report, film.signoff, ...(score.engine === "none" ? [] : [score.plan, score.cues]), ...(score.engine === "music2" ? [score.song] : [])];
}

/** The timeline may read files nobody listed as assets; nothing is written over those either. */
export function refuseOverwrite(project: Project, inputs: string[]): void {
  const { score } = project.film;
  // An input may be a folder (a capture session); nothing is written into it either.
  const read = [...inputs, ...project.film.assets.filter((a) => a.origin !== "music2" && !/^(user|generated):/.test(a.path)).map((a) => project.at(a.path))].map((file) => file.toLowerCase());
  const clash = writtenFiles(project.film).find((file) => { const path = project.at(file).toLowerCase(); return read.some((r) => path === r || path.startsWith(r + sep)) && !(score.engine !== "none" && file === score.cues); });
  if (clash) throw new Vid2Error("E_INPUT", `${clash} is a source of this film and would be overwritten`, { fix: "give output and report their own paths" });
}

/** Load a project from its folder or its film.json. */
export async function loadProject(where: string | undefined, cwd: string): Promise<Project> {
  const given = resolve(cwd, where ?? ".");
  const path = given.endsWith(".json") ? given : join(given, FILM_FILE);
  if (!existsSync(path)) throw new Vid2Error("E_NOT_FOUND", `no film project at ${given}`, { fix: "vid2 film init <dir> creates one" });
  const film = parseFilm(await readJson(path, "film manifest"), path);
  const dir = dirname(path);
  return { dir, path, film, target: targetById(film.target), at: (file) => (isAbsolute(file) ? file : join(dir, file)) };
}

export const shown = (project: Pick<Project, "dir">, path: string): string => relative(project.dir, path).split("\\").join("/") || ".";

/** Edit film.json as written by its author: defaults stay implicit. */
export async function editFilm(project: Project, change: (raw: Record<string, unknown>) => void): Promise<void> {
  const raw = await readJson(project.path, "film manifest") as Record<string, unknown>;
  change(raw);
  parseFilm(raw, project.path);
  await writeJson(project.path, raw);
}
