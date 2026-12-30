/** Gate A: nothing ships whose origin and licence are not written down. */
import { existsSync, statSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { z } from "zod";
import { hashFile, Vid2Error } from "../../shared/index.ts";
import { timelineInputs } from "../../pipeline/load.ts";
import type { Timeline } from "../../timeline/index.ts";
import { readJson, shown } from "../project.ts";
import type { Project } from "../project.ts";
import { check, skipped } from "../report.ts";
import type { FilmCheck } from "../report.ts";
import type { FilmAsset } from "../schema.ts";

/** Licences that allow a public, commercial, edited film. BY variants need a credit line. */
const FREE = ["CC0-1.0", "PUBLIC-DOMAIN", "MIT", "APACHE-2.0", "BSD-2-CLAUSE", "BSD-3-CLAUSE", "OFL-1.1", "UNLICENSE", "MPL-2.0"];
const CREDIT = ["CC-BY-4.0", "CC-BY-3.0", "CC-BY-SA-4.0", "CC-BY-SA-3.0"];

function licenceProblem(asset: FilmAsset, commercial: boolean): string | null {
  const id = asset.license.trim().toUpperCase().replace(/[\s_]+/g, "-");
  const say = (text: string): string => `${asset.path}: ${text}`;
  if (/(^|-)NC(-|$)|NON-?COMMERCIAL/.test(id)) return commercial ? say(`${asset.license} does not allow a commercial film`) : asset.credit ? null : say("needs a credit line");
  if (/(^|-)ND(-|$)|NO-?DERIV/.test(id)) return say(`${asset.license} does not allow edits, and a cut is an edit`);
  if (asset.origin === "own" || asset.origin === "music2") return id === "OWN" ? null : say('files you made use license "own"');
  if (asset.origin === "commissioned" || asset.origin === "licensed") return asset.url || asset.terms ? null : say("add url or terms that point to the contract, receipt or licence page");
  if (asset.origin === "ai-generated") return asset.generator && asset.terms ? null : say("add generator and terms (the provider's page on commercial use)");
  if (FREE.includes(id)) return asset.url ? null : say("add url: where the file and its licence were found");
  if (CREDIT.includes(id)) return asset.url && asset.credit ? null : say(`${asset.license} needs url and credit`);
  return say(`licence ${asset.license} is not recognised; use an SPDX id such as CC0-1.0 or CC-BY-4.0, or a licensed/commissioned origin with terms`);
}

const SongFiles = z.looseObject({
  tracks: z.array(z.looseObject({ instrument: z.string().optional(), layers: z.array(z.looseObject({ instrument: z.string().optional() })).optional() })).default([]),
  audioTracks: z.array(z.looseObject({ clips: z.array(z.looseObject({ file: z.string() })).default([]) })).default([]),
});

/** Files a song pulls in from outside music2: sample kits, imported instruments and audio clips. */
async function songFiles(project: Project): Promise<string[]> {
  const { score } = project.film;
  if (score.engine !== "music2") return [];
  const path = project.at(score.song);
  if (!existsSync(path)) return [];
  const song = SongFiles.safeParse(await readJson(path, "song"));
  if (!song.success) throw new Vid2Error("E_SCHEMA", `${score.song} is not a music2 song`, { fix: `music2 validate ${score.song}` });
  const local = (file: string): string => shown(project, resolve(dirname(path), file));
  const instruments = song.data.tracks.flatMap((t) => [t.instrument, ...(t.layers ?? []).map((l) => l.instrument)]).filter((x) => x !== undefined);
  return [...instruments.flatMap((i) => { const [scheme, ...rest] = i.split(":"); return scheme === "user" ? [i] : scheme === "kit" || scheme === "sfz" ? [local(rest.join(":"))] : []; }),
    ...song.data.audioTracks.flatMap((t) => t.clips.map((c) => local(c.file)))];
}

/** Things made by a provider have no file of their own in the project; they are listed by what made them. */
function generatedMedia(timeline: Timeline): string[] {
  const { audio } = timeline;
  return [...Object.entries(timeline.sources).filter(([, s]) => s.type === "generate").map(([id]) => `generated:${id}`),
    ...(audio?.voice ?? []).flatMap((v) => ("tts" in v ? [`generated:voice-${v.tts.provider}`] : [])),
    ...(audio?.cues ?? []).flatMap((c) => (/^[a-z]+:/.test(c.sfx) && !c.sfx.startsWith("preset:") ? [`generated:sfx-${c.sfx.split(":")[0]}`] : [])),
    ...(audio?.music && "provider" in audio.music ? [`generated:music-${audio.music.provider}`] : [])];
}

export async function assetChecks(project: Project, timeline: Timeline): Promise<FilmCheck[]> {
  const { film } = project;
  const listed = new Set(film.assets.map((a) => (/^(user|generated):/.test(a.path) ? a.path : shown(project, project.at(a.path)))));
  const base = dirname(project.at(film.timeline));
  const all = [...new Set([...timelineInputs(timeline).map((file) => shown(project, resolve(base, file))), ...await songFiles(project), ...generatedMedia(timeline)])];
  const unlisted = all.filter((file) => !listed.has(file));
  const licences = film.assets.flatMap((asset) => licenceProblem(asset, film.commercial) ?? []);
  const changed: string[] = [];
  const pinned = film.assets.filter((a) => a.sha256);
  for (const asset of film.assets) {
    if (/^(user|generated):/.test(asset.path)) continue;
    const path = project.at(asset.path);
    if (!existsSync(path)) changed.push(`${asset.path}: file is missing`);
    else if (asset.sha256 && statSync(path).isFile() && await hashFile(path) !== asset.sha256) changed.push(`${asset.path}: file changed since its licence was recorded`);
  }
  return [
    check("A1", "Every file in the film is listed", "timeline", unlisted.map((f) => `${f} is used but not in assets`), `${all.length} files used, all listed`,
      { fix: "add each file to assets in film.json with what it is, where it came from and its licence" }),
    film.assets.length ? check("A2", "Licences allow this film", "declared", licences, `${film.assets.length} entries allow a ${film.commercial ? "commercial" : "non-commercial"} film`)
      : skipped("A2", "Licences allow this film", "declared", "not_applicable", "no assets"),
    pinned.length || changed.length ? check("A3", "Listed files are present and unchanged", "measured", changed, `${pinned.length} files match their recorded SHA-256`)
      : skipped("A3", "Listed files are present and unchanged", "measured", "not_applicable", "no recorded SHA-256 to compare"),
  ];
}
