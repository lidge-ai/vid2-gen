/** Stage-family text boxes for QA (030): compile each stage layer at scale 1 into its spec and find its settled text nodes. */
import { cacheDir } from "../../shared/index.ts";
import { settledTextBoxes, visibleTexts } from "../../stage/settle.ts";
import type { VisibleText } from "../../stage/settle.ts";
import type { ResolvedLayer, ResolvedTimeline } from "../../timeline/index.ts";
import { GraphBuilder } from "../graph.ts";
import type { BuildContext, StageRender } from "../ir.ts";
import { hudRenders } from "./hud.ts";
import { STAGE_FAMILY, compositeLayers, inputRegistry } from "../segment.ts";

export interface StageTextBox { absoluteFrame: number; x: number; y: number; width: number; height: number; color: string; size: number; sceneId: string }

export function measureContext(t: ResolvedTimeline, scene: ResolvedTimeline["scenes"][number], stages: Map<string, StageRender>): BuildContext {
  return { graph: new GraphBuilder(), inputs: inputRegistry(), width: t.width, height: t.height, scale: 1, fps: t.fps, rate: 1, frames: scene.frames,
    renderFrames: scene.frames, background: "#000000", oversample: 1, profile: "final", sceneId: scene.id, sources: t.sources, fonts: t.fonts,
    workDir: cacheDir("qa-fonts"), pngDir: cacheDir("png"), textBackend: "raster", stages, stageEvents: [], ...(t.beat ? { beat: t.beat } : {}) };
}

interface StageLayerSpec { scene: ResolvedTimeline["scenes"][number]; layer: ResolvedLayer; layerIndex: number; spec: StageRender["spec"] }

function stageSpecs(t: ResolvedTimeline): StageLayerSpec[] {
  return t.scenes.flatMap((scene) => scene.layers.flatMap((layer, layerIndex) => {
    if (!STAGE_FAMILY.has(layer.type)) return [];
    const stages = new Map<string, StageRender>();
    compositeLayers(measureContext(t, scene, stages), "0:v", [layer]);
    return [...stages.values()].map(({ spec }) => ({ scene, layer, layerIndex, spec }));
  }));
}

export function stageTextBoxes(t: ResolvedTimeline): StageTextBox[] {
  return stageSpecs(t).flatMap(({ scene, layer, spec }) => settledTextBoxes(spec)
    .map((box) => ({ ...box, absoluteFrame: layer.absoluteStartFrame + box.frame, sceneId: scene.id })));
}

export interface StageTextSample { sceneId: string; layerIndex: number; absoluteFrame: number; texts: VisibleText[] }

/** HUD text on absolute frames; it lies over everything else. */
export function hudTextSamples(t: ResolvedTimeline, step: number): { absoluteFrame: number; texts: VisibleText[] }[] {
  const { hud } = t;
  if (!hud) return [];
  const renders = hudRenders(hud, t, measureContext(t, t.scenes[0]!, new Map()), t.totalSeconds + 1);
  return renders.flatMap(({ spec }) => {
    const frames: number[] = [];
    for (let f = 0; f < spec.frames; f++) if ((hud.startFrame + f) % step === 0) frames.push(f);
    return [...visibleTexts(spec, frames)].map(([f, texts]) => ({ absoluteFrame: hud.startFrame + f, texts }));
  });
}

/** Stage-family text that is readable at every `step`-th frame of its layer. */
export function stageTextSamples(t: ResolvedTimeline, step: number): StageTextSample[] {
  return stageSpecs(t).flatMap(({ scene, layer, layerIndex, spec }) => {
    const frames: number[] = [];
    for (let f = 0; f < layer.endFrame - layer.startFrame && f < spec.frames; f++) if ((layer.absoluteStartFrame + f) % step === 0) frames.push(f);
    return [...visibleTexts(spec, frames)].map(([f, texts]) => ({ sceneId: scene.id, layerIndex, absoluteFrame: layer.absoluteStartFrame + f, texts }));
  });
}
