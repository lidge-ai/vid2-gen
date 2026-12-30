/** Authored timeline file → resolved timeline with captures placed and generated sources materialized. Every consumer that renders or judges a film loads it here. */
import { dirname } from "node:path";
import { materializeSources } from "../assets/index.ts";
import { decorateCaptureLayers, loadCaptures } from "../capture/index.ts";
import { timelineHash } from "../compile/index.ts";
import { Vid2Error } from "../shared/index.ts";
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
