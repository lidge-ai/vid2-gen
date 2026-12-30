/** Authored timeline file → resolved timeline with captures placed and generated sources materialized. Every consumer that renders or judges a film loads it here. */
import { existsSync, readdirSync, statSync } from "node:fs";
import { dirname, isAbsolute, join, relative } from "node:path";
import { materializeSources } from "../assets/index.ts";
import { decorateCaptureLayers, loadCaptures } from "../capture/index.ts";
import { timelineHash } from "../compile/index.ts";
import { hashFile, hashJson, vid2Home, Vid2Error } from "../shared/index.ts";
import { resolveTimeline, validateTimeline } from "../timeline/index.ts";
import type { ResolvedTimeline, Timeline } from "../timeline/index.ts";
import { loadTimeline } from "./timeline-file.ts";

export type SourceMode = "generate" | "placeholders" | "require";
export interface LoadedTimeline {
  authored: Timeline; resolved: ResolvedTimeline; path: string; hash: string; warnings: string[];
  generatedVideos: Awaited<ReturnType<typeof materializeSources>>["generatedVideos"];
}

export async function loadResolvedTimeline(file: string | undefined, cwd: string, mode: SourceMode = "require"): Promise<LoadedTimeline> {
  const { timeline: authored, path } = await loadTimeline(file, cwd);
  const baseDir = dirname(path);
  const captures = await loadCaptures(authored.sources, baseDir);
  const events = captures ? { events: captures.events } : {};
  const check = (timeline: Timeline): void => {
    const issues = validateTimeline(timeline, { baseDir, ...events });
    if (issues.length) throw new Vid2Error("E_INPUT", "timeline validation failed", { details: { issues } });
  };
  check(authored);
  // Generated sources become local image/video files (050): manifest only, unless the mode is "generate".
  const { timeline, warnings, generatedVideos } = await materializeSources(authored, baseDir, { mode });
  check(timeline);
  const base = resolveTimeline(timeline, { baseDir, ...events });
  const resolved = captures ? decorateCaptureLayers(base, captures.sessions) : base;
  return { authored, resolved, path, hash: timelineHash(resolved), warnings, generatedVideos };
}

/** Every file the resolved timeline reads: media, capture folders, fonts and LUTs. */
export function timelineInputs(t: Pick<Timeline, "sources" | "fonts"> & { effects: { type: string; lut?: string | undefined }[]; scenes: { effects: { type: string; lut?: string | undefined }[] }[] }): string[] {
  const files = [...Object.values(t.sources).flatMap((s) => ("path" in s ? [s.path] : "session" in s ? [s.session] : [])), ...Object.values(t.fonts).flatMap((f) => (f.path ? [f.path] : [])),
    ...[...t.effects, ...t.scenes.flatMap((s) => s.effects)].flatMap((e) => (e.lut ? [e.lut] : []))];
  return [...new Set(files)];
}

/**
 * Identity of a cut by content: the resolved timeline with paths relative to its folder, plus the SHA-256 of every input file. Moving the
 * project keeps it; replacing a clip, the score or a font changes it.
 */
export async function cutHash({ resolved, path }: Pick<LoadedTimeline, "resolved" | "path">): Promise<string> {
  const base = dirname(path);
  const local = (file: string): string => {
    for (const [root, mark] of [[base, "."], [vid2Home(), "$VID2_HOME"]] as const) {
      const rel = relative(root, file);
      if (rel && !rel.startsWith("..") && !isAbsolute(rel)) return `${mark}/${rel.split("\\").join("/")}`;
    }
    return file;
  };
  const portable = JSON.parse(JSON.stringify(resolved, (_key, value: unknown) => (typeof value === "string" && isAbsolute(value) ? local(value) : value))) as unknown;
  const files = timelineInputs(resolved).flatMap((file) => (existsSync(file) && statSync(file).isDirectory() ? readdirSync(file).sort().map((name) => join(file, name)).filter((f) => statSync(f).isFile()) : [file]));
  const contents = await Promise.all(files.map(async (file) => [local(file), existsSync(file) ? await hashFile(file) : null]));
  return hashJson({ portable, contents });
}
