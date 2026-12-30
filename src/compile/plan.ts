/** Timeline → RenderPlan: per-scene segments, the join, and the post-join pass (timeline overlays/effects). */
import { cacheDir, hashJson, Vid2Error } from "../shared/index.ts";
import { requireFeatures } from "../probe/index.ts";
import type { FfmpegInfo } from "../probe/index.ts";
import type { ResolvedLayer, ResolvedTimeline } from "../timeline/index.ts";
import { effectFilters, requiredFilters } from "./effects/registry.ts";
import { GraphBuilder } from "./graph.ts";
import type { AbsoluteStageEvent, TextBackend, BuildContext, EffectOp, OverlayOp, PostPlan, ProfileName, RenderPlan, ResolvedOutput, SegmentPlan,
  StageRender } from "./ir.ts";
import type { StageSpec } from "../stage/types.ts";
import { planJoin } from "./joins.ts";
import { buildAudioPlan } from "./audio-plan.ts";
import { mixGraph } from "../audio/mix.ts";
import { buildOverlayLayer as buildOverlayFor } from "./layers/overlay.ts";
import { hudRenders, placeHud } from "./layers/hud.ts";
import { requireTextCapability } from "./layers/text.ts";
import { applyLook, lookRequiredFilters } from "./looks.ts";
import { RISO_DEFAULT } from "../timeline/film.ts";
import { compileSegment, composite, inputRegistry, STAGE_FAMILY } from "./segment.ts";
import type { SegmentBase } from "./segment.ts";

/** Output after the render profile (proxy halves dimensions); produced by render/profiles applyProfile. */
export interface ProfiledOutput extends ResolvedOutput { scale: number; oversample: 1 | 2 }

export interface CompileOptions {
  profile: ProfileName;
  output: ProfiledOutput;
  workDir: string;
  ffmpeg: FfmpegInfo;
  ffprobe: string;
  timelineHash: string;
  pngDir?: string;
  /** Force a text engine; default: "ass" when ffmpeg has libass, else "raster". VID2_TEXT_BACKEND overrides. */
  textBackend?: TextBackend;
  /** Timeline path shown in the fix hint when provider audio is missing (vid2 audio generate <path>). */
  timelinePath?: string;
  /** HUD chunk length in seconds (default 20); tests force 1 to exercise chunking (030 R2-10). */
  hudChunkSeconds?: number;
  mapStage?: (spec: StageSpec, layerPath: string | undefined) => StageSpec;
}

/** Output settings of a resolved timeline before any profile is applied. */
export function timelineOutput(t: ResolvedTimeline): ResolvedOutput {
  const o = t.output;
  return { width: t.width, height: t.height, fps: t.fps, background: o.background, container: o.container,
    videoCodec: o.videoCodec, quality: o.quality };
}

/** libass when available (best typography); pure-JS raster text otherwise (e.g. Homebrew ffmpeg without libass). */
export function pickTextBackend(info: FfmpegInfo, requested?: TextBackend): TextBackend {
  const env = process.env["VID2_TEXT_BACKEND"];
  const want = requested ?? (env === "ass" || env === "raster" ? env : undefined);
  if (want) return want;
  return info.libs.ass && info.filters.has("ass") ? "ass" : "raster";
}

function checkCapabilities(t: ResolvedTimeline, info: FfmpegInfo, backend: TextBackend): void {
  const layers = [...t.scenes.flatMap((s) => s.layers), ...t.overlays];
  if (backend === "ass" && layers.some((l) => l.type === "text")) requireTextCapability(info);
  const effects = [...t.scenes.flatMap((s) => s.effects), ...t.effects];
  const transitions = t.scenes.some((s) => s.transitionOut && s.transitionOut.frames > 0);
  const hasWindow = layers.some((l) => l.type === "media" && l.window);
  const filters = [...requiredFilters(effects), ...(t.look ? lookRequiredFilters(t.look) : []), "overlay",
    ...(transitions ? ["xfade"] : []), ...(hasWindow ? ["alphamerge"] : []), ...(t.hud ? ["concat"] : [])];
  const stage = Boolean(t.hud) || layers.some((l) => STAGE_FAMILY.has(l.type));
  requireFeatures(info, { filters, ...(stage ? { encoders: ["ffv1"], decoders: ["ffv1"] } : {}) }, "render plan");
}

function overlayOps(overlays: ResolvedLayer[], t: ResolvedTimeline): OverlayOp[] {
  return overlays.flatMap((l) => {
    if (l.type !== "overlay") return [];
    const src = t.sources[l.source];
    const kind = src?.type === "video" ? "video" : "image";
    return [{ source: l.source, kind, blend: l.blend, opacity: l.opacity, motion: l.motion, startFrame: l.absoluteStartFrame, endFrame: l.absoluteEndFrame }];
  });
}

function postPlan(t: ResolvedTimeline, base: SegmentBase, totalFrames: number, hudChunkSeconds: number): PostPlan {
  const overlays = overlayOps(t.overlays, t);
  const effectCtx = { fps: base.fps, rate: 1, frames: totalFrames, width: base.width, height: base.height, clock: "absolute-t" as const };
  const effects: EffectOp[] = t.effects.map((e) => ({ type: e.type, filters: effectFilters(e, effectCtx) }));
  if (t.effects.some((e) => e.type === "motionblur")) throw new Vid2Error("E_INPUT", "motionblur is a scene effect; move it into a scene");
  const look = t.look && t.look.strength > 0 ? { preset: t.look.preset, strength: t.look.strength, seed: t.look.seed,
    palette: t.look.preset === "riso" ? [...(t.look.palette ?? RISO_DEFAULT)] : [], filters: lookRequiredFilters(t.look) } : undefined;
  const renders = t.hud ? hudRenders(t.hud, t, base, hudChunkSeconds) : [];
  const hud = t.hud ? { renders: renders.map((render) => render.id), startFrame: t.hud.startFrame, endFrame: t.hud.endFrame } : undefined;
  if (!overlays.length && !effects.length && !look && !hud) return { overlays, effects, inputs: [], graph: null };
  const ctx: BuildContext = { ...base, graph: new GraphBuilder(), inputs: inputRegistry(1), rate: 1, frames: totalFrames,
    renderFrames: totalFrames, sceneId: "post" };
  let canvas = ctx.graph.add(["0:v"], ["format=rgba", "setsar=1"]);
  if (t.look && look) canvas = applyLook(ctx, canvas, t.look);
  for (const layer of t.overlays) {
    if (layer.type !== "overlay") continue;
    const shifted = { ...layer, startFrame: layer.absoluteStartFrame, endFrame: layer.absoluteEndFrame,
      startSeconds: layer.absoluteStartSeconds, endSeconds: layer.absoluteEndSeconds };
    canvas = composite(ctx, canvas, buildOverlayFor(shifted, ctx), shifted);
  }
  if (t.hud) {
    if (effects.length) canvas = ctx.graph.add([canvas], effects.flatMap((e) => e.filters));
    canvas = placeHud(ctx, canvas, renders, t.hud);
    ctx.graph.add([canvas], ["format=yuv420p", "setsar=1"], "vpost");
  } else {
    ctx.graph.add([canvas], [...effects.flatMap((e) => e.filters), "format=yuv420p", "setsar=1"], "vpost");
  }
  return { overlays, effects, ...(look ? { look } : {}), ...(hud ? { hud } : {}), inputs: ctx.inputs.list(), graph: ctx.graph.toString() };
}


export function compileTimeline(t: ResolvedTimeline, opts: CompileOptions): RenderPlan {
  if (!t.scenes.length) throw new Vid2Error("E_INPUT", "timeline has no scenes");
  const textBackend = pickTextBackend(opts.ffmpeg, opts.textBackend);
  checkCapabilities(t, opts.ffmpeg, textBackend);
  const o = opts.output;
  const stages = new Map<string, StageRender>();
  const stageEvents: AbsoluteStageEvent[] = [];
  const base: SegmentBase = { width: o.width, height: o.height, scale: o.scale, oversample: o.oversample, profile: opts.profile,
    fps: o.fps, background: o.background, sources: t.sources, fonts: t.fonts, workDir: opts.workDir,
    pngDir: opts.pngDir ?? cacheDir("png"), textBackend, ...(t.beat ? { beat: t.beat } : {}), stages, stageEvents, ...(opts.mapStage ? { mapStage: opts.mapStage } : {}) };
  const segments: SegmentPlan[] = t.scenes.map((s, i) => compileSegment(s, base, i === t.scenes.length - 1));
  const join = planJoin(segments.map(({ id, frames, renderFrames }) => ({ id, frames, renderFrames })),
    t.scenes.map((s) => s.transitionOut), o.fps, { width: o.width, height: o.height, scale: o.scale });
  if (join.totalFrames !== t.totalFrames) {
    throw new Vid2Error("E_INTERNAL", "join total differs from resolved timeline", { details: { join: join.totalFrames, timeline: t.totalFrames } });
  }
  const output: ResolvedOutput = { width: o.width, height: o.height, fps: o.fps, background: o.background, container: o.container,
    videoCodec: o.videoCodec, quality: o.quality };
  const info = opts.ffmpeg;
  return { planVersion: 1, timelineHash: opts.timelineHash, profile: opts.profile, output, totalFrames: t.totalFrames, segments, join,
    post: postPlan(t, base, t.totalFrames, opts.hudChunkSeconds ?? 20),
    audio: buildAudioPlan(t, { workDir: opts.workDir, container: o.container, timelinePath: opts.timelinePath ?? "<timeline.json>", mix: mixGraph,
      stageEvents }),
    workDir: opts.workDir,
    stageRenders: [...stages.values()],
    tool: { ffmpeg: info.path, ffprobe: opts.ffprobe, version: info.version, major: info.major, minor: info.minor } };
}

/** Stable hash of the authored timeline plus the resolved frame layout. */
export function timelineHash(t: ResolvedTimeline): string {
  return hashJson(t);
}
