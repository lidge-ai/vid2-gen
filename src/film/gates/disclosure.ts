/** Gate D: footage is what the film says it is. Sped-up, rebuilt, staged and generated pictures of a product carry a label. */
import type { FilmContext, ShotView } from "../context.ts";
import { pxPerPt } from "../catalog.ts";
import { check, skipped } from "../report.ts";
import { safeShare, scaleText } from "./captions.ts";
import type { FilmCheck } from "../report.ts";
import { LABEL_S } from "../visible.ts";
import type { Shot } from "../schema.ts";

const LABEL_PT = 9;
/** Words that tell a viewer what they are looking at. Matching is by word, so "Simulated screens" and "화면 재현" both work. */
const SAYS: Record<"speed" | "recreated" | "simulated" | "generated", RegExp> = {
  speed: /\d+(\.\d+)?\s*[x×]|sped|speed|time-?lapse|faster|배속|빨리/i,
  recreated: /recreat|rebuilt|illustrat|mock-?up|concept|simulat|재현|재구성|예시/i,
  simulated: /simulat|staged|dramati[sz]|concept|illustrat|시뮬레이션|연출|예시/i,
  generated: /\bAI\b|generated|생성/i,
};

type Shown = { type: string; speed: number };
/** Everything pictorial in the shot: media and overlay layers, images inside stage layers, scene backgrounds and film-wide overlays. */
function mediaOf(view: ShotView, ctx: FilmContext): Shown[] {
  const { sources, overlays } = ctx.loaded.authored;
  const by = (id: string, speed = 1): Shown[] => (Object.hasOwn(sources, id) && sources[id]!.type !== "color" ? [{ type: sources[id]!.type, speed }] : []);
  // A light leak or grain blended over the film is a finish, not footage of anything.
  const solid = (o: { blend: string; opacity: number }): boolean => o.blend === "normal" && o.opacity >= 0.5;
  const wide = overlays.flatMap((o) => (o.type === "overlay" && solid(o) ? by(o.source) : []));
  return [...(view.scenes.length ? wide : []), ...view.scenes.flatMap((scene) => [...(scene.background ? by(scene.background) : []), ...scene.layers.flatMap((layer) =>
    layer.type === "media" ? by(layer.source, layer.speed) : layer.type === "overlay" ? (solid(layer) ? by(layer.source) : []) :
      layer.type === "stage" ? layer.nodes.flatMap((n) => (n.kind === "image" ? by(n.source) : [])) : [])])];
}

function truthProblems(shot: Shot, media: ReturnType<typeof mediaOf>): string[] {
  const { kind } = shot.truth;
  const out: string[] = [];
  const has = (type: string): boolean => media.some((m) => m.type === type);
  if (kind === "capture" && !has("capture") && !has("video") && !has("image")) out.push(`shot ${shot.id}: says capture but shows no footage`);
  if (has("generate") && kind !== "generated") out.push(`shot ${shot.id}: uses a generated source, so truth.kind is generated`);
  if (kind === "graphic" && (has("capture") || has("video"))) out.push(`shot ${shot.id}: shows footage, so truth.kind is not graphic`);
  return out;
}

export function disclosureChecks(ctx: FilmContext): FilmCheck[] {
  const kinds: string[] = []; const speeds: string[] = []; const labels: string[] = [];
  let labelled = 0;
  for (const view of ctx.shots) {
    const { shot } = view; const { kind, speed, sourceSpeed, label } = shot.truth;
    const media = mediaOf(view, ctx);
    kinds.push(...truthProblems(shot, media));
    const played = [...new Set(media.filter((m) => m.type === "capture" || m.type === "video").map((m) => m.speed))];
    // Footage may play slower or at mixed speeds; the declared speed is the fastest one a viewer sees.
    const fastest = Math.round(Math.max(1, ...played.map((s) => s * sourceSpeed)) * 100) / 100;
    if (Math.abs(fastest - Math.max(1, speed)) > 0.01) speeds.push(`shot ${shot.id}: footage plays at ${fastest}x, the manifest says ${speed}x (sourceSpeed declares speed-up already in the file)`);
    const needs = [...(speed > 1.05 || fastest > 1.05 ? ["speed" as const] : []), ...(kind === "recreated" || kind === "simulated" || kind === "generated" ? [kind] : [])];
    if (!needs.length) continue;
    labelled++;
    if (!label) { labels.push(`shot ${shot.id}: ${needs.join(" and ")} needs truth.label`); continue; }
    for (const need of needs) if (!SAYS[need].test(label)) labels.push(`shot ${shot.id}: label "${label}" does not say ${need === "speed" ? "that it is sped up" : `that it is ${need}`}`);
    if (!view.label || view.label.seconds < LABEL_S) labels.push(`shot ${shot.id}: label "${label}" is ${view.label ? `on screen for ${view.label.seconds.toFixed(1)} s, needs ${LABEL_S} s` : "not on screen"}`);
    else {
      const size = Math.min(...view.label.texts.map((t) => t.size)) * (ctx.project.target.output.width / ctx.loaded.resolved.width) / pxPerPt(ctx.project.target);
      if (view.label.texts.some((t) => safeShare(scaleText(t, ctx), ctx.project.target) < 0.98)) labels.push(`shot ${shot.id}: label "${label}" leaves the safe area`);
      if (size < LABEL_PT) labels.push(`shot ${shot.id}: label is ${size.toFixed(1)} pt on a phone, needs ${LABEL_PT} pt`);
    }
  }
  const slowed = ctx.shots.filter((v) => v.shot.truth.sourceSpeed < 1).map((v) => `shot ${v.shot.id}: the file is declared as recorded at ${1 / v.shot.truth.sourceSpeed}x slow motion, so ${v.shot.truth.speed}x is called real time; make sure that is true`);
  return [
    check("D1", "Each shot says what kind of picture it is", "timeline", kinds, "shot kinds match the sources they use"),
    speeds.length || !slowed.length ? check("D2", "Playback speed is declared", "timeline", speeds, "declared speeds match the timeline") : check("D2", "Playback speed is declared", "timeline", slowed, "", { severity: "warn" }),
    labelled || labels.length ? check("D3", "Altered pictures carry a label", "timeline", labels, `${labelled} shots labelled on screen`,
      { fix: 'add a small text layer such as "4x speed" or "Simulated screen" for the length of the shot' })
      : skipped("D3", "Altered pictures carry a label", "timeline", "not_applicable", "every shot is real-time footage or a graphic"),
  ];
}
