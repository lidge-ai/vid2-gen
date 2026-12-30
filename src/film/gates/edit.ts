/** Gate E: the cut follows the shot list, shows the point at once, pays it off and stops. */
import type { FilmContext, ShotView } from "../context.ts";
import { check, skipped } from "../report.ts";
import type { FilmCheck } from "../report.ts";
import type { VideoReading } from "../measure.ts";

/** Meta, TikTok and X all ask for the message inside three seconds (devlog 261230 001 section 8). */
export const HOOK_S = 3;
/** House rules from 23 launch films reviewed 2026-12-30: long logo endings lose the viewer, and a payoff needs a moment to land. */
export const END_S = 2.5;
/** One bar is the shortest shot, so a slow song may hold its end card for that one bar. */
export const endLimit = (ctx: FilmContext): number => Math.max(END_S, ctx.project.film.score.meter * 60 / ctx.project.film.score.bpm + 0.05);
export const PAYOFF_HOLD_S = 1;

function structure(ctx: FilmContext): string[] {
  const out: string[] = [];
  const t = ctx.loaded.resolved;
  const owner = new Map<string, string>();
  for (const { shot, scenes, missing } of ctx.shots) {
    for (const id of missing) out.push(`shot ${shot.id}: scene ${id} is not in the timeline`);
    for (const s of scenes) { if (owner.has(s.id)) out.push(`scene ${s.id} belongs to shots ${owner.get(s.id)} and ${shot.id}`); owner.set(s.id, shot.id); }
  }
  for (const s of t.scenes) if (!owner.has(s.id)) out.push(`scene ${s.id} belongs to no shot`);
  for (const { shot, scenes, planned, fromFrame, toFrame } of ctx.shots) {
    if (!scenes.length) continue;
    const start = Math.round(planned.startS * ctx.fps); const end = Math.round(planned.endS * ctx.fps);
    const lead = scenes[0]!.transitionIn?.frames ?? 0;
    // A crossfade starts the incoming scene early; the shot still begins inside it.
    if (Math.abs(fromFrame - start) > 1 + lead || Math.abs(toFrame - end) > 1 + (scenes.at(-1)!.transitionOut?.frames ?? 0)) {
      out.push(`shot ${shot.id}: runs ${(fromFrame / ctx.fps).toFixed(2)}-${(toFrame / ctx.fps).toFixed(2)} s, planned ${planned.startS.toFixed(2)}-${planned.endS.toFixed(2)} s`);
    }
  }
  return out;
}

/** First frame at which a shot's evidence is on screen: its caption, or footage or an image for product and result shots. */
function evidenceFrame(view: ShotView): number | null {
  const pictures = view.scenes.flatMap((s) => s.layers.flatMap((l) => (l.type === "media" || l.type === "stage" || l.type === "field" || l.type === "bars" ? [l.absoluteStartFrame] : [])));
  const frames = [...(view.caption ? [view.caption.fromFrame] : []), ...(view.shot.shows.some((s) => s === "product" || s === "result") ? pictures : [])];
  return frames.length ? Math.min(...frames) : null;
}

export function editChecks(ctx: FilmContext): FilmCheck[] {
  const { target } = ctx.project;
  const claimed = ctx.shots.filter((v) => v.shot.shows.some((s) => s === "claim" || s === "product" || s === "result"))
    .flatMap((v) => { const f = evidenceFrame(v); return f === null ? [] : [{ id: v.shot.id, s: f / ctx.fps }]; });
  const first = claimed.sort((a, b) => a.s - b.s)[0];
  const payoffs = ctx.shots.filter((v) => v.shot.role === "payoff");
  const pay: string[] = payoffs.length ? [] : ["no shot has the role payoff"];
  for (const v of payoffs) {
    if (!v.shot.endState) pay.push(`shot ${v.shot.id}: endState does not say what is finished on screen`);
    if (!v.shot.shows.includes("result")) pay.push(`shot ${v.shot.id}: a payoff shows the result`);
    if ((v.toFrame - v.fromFrame) / ctx.fps < PAYOFF_HOLD_S) pay.push(`shot ${v.shot.id}: lasts under ${PAYOFF_HOLD_S} s`);
    if (/working|loading|in progress|processing|진행 중|처리 중/i.test(v.shot.endState ?? "")) pay.push(`shot ${v.shot.id}: ends while work is still running; show it finished`);
  }
  const last = ctx.shots.at(-1)!;
  const endings: string[] = [];
  const endS = (last.toFrame - last.fromFrame) / ctx.fps;
  if (last.shot.role === "endcard" && endS > endLimit(ctx)) endings.push(`the end card holds ${endS.toFixed(1)} s, at most ${endLimit(ctx).toFixed(1)} s`);
  if (target.loop && last.shot.role === "endcard") endings.push("a loop has no end card");
  if (ctx.shots.some((v, i) => v.shot.role === "endcard" && i < ctx.shots.length - 1)) endings.push("an end card sits before the last shot");
  return [
    check("E1", "The cut follows the shot list", "timeline", structure(ctx), `${ctx.shots.length} shots on their planned bars`,
      { fix: "one scene per shot id (or list scenes in the shot), with durations in bars, e.g. \"2bar\"; a crossfade overlaps scenes, so add its length to the scene before it" }),
    check("E2", `Claim or product within ${HOOK_S} s`, "timeline", !first ? ["no shot puts its claim, product or result on screen"] : first.s > HOOK_S ? [`first appears at ${first.s.toFixed(1)} s in shot ${first.id}`] : [],
      first ? `shot ${first.id} at ${first.s.toFixed(1)} s` : ""),
    check("E3", "The result is shown finished", "timeline", pay, payoffs.map((v) => `${v.shot.id}: ${v.shot.endState}`).join("; ")),
    check("E4", "It ends when the point is made", "timeline", endings, last.shot.role === "endcard" ? `end card ${endS.toFixed(1)} s` : `ends on ${last.shot.id}`),
  ];
}

export function measuredEditChecks(ctx: FilmContext, video: VideoReading | null): FilmCheck[] {
  if (!video) return ["E5", "E6", "E7"].map((id) => skipped(id, id === "E5" ? "The opening is a picture, not a blank" : id === "E6" ? "No dead stretch" : "No rapid flashing", "measured", "not_run", "no rendered film"));
  const allowed = new Set(ctx.shots.filter((v) => v.shot.role === "payoff" || v.shot.role === "endcard").map((v) => v.shot.id));
  const still = video.stills.flatMap(([from, to]) => {
    const v = ctx.shots.find((x) => from * ctx.fps >= x.fromFrame - 1 && from * ctx.fps < x.toFrame);
    if (to >= video.seconds - 0.1 && to - from > endLimit(ctx)) return [`the last ${(to - from).toFixed(1)} s do not move`];
    if (from < 0.2 && to - from > 1.5) return [`the first ${(to - from).toFixed(1)} s do not move`];
    return to - from >= 3 && !(v && allowed.has(v.shot.id)) ? [`nothing moves ${from.toFixed(1)}-${to.toFixed(1)} s`] : [];
  });
  return [
    check("E5", "The opening is a picture, not a blank", "measured", video.openingDetail < 4 ? ["the first frame is almost one flat colour; feeds show it as the still"] : [], `first frame has contrast ${video.openingDetail.toFixed(0)}`,
      { severity: "warn", measured: { openingDetail: video.openingDetail } }),
    check("E6", "No dead stretch", "measured", still, "something moves throughout, apart from holds on the result", { measured: { stills: video.stills } }),
    check("E7", "No rapid flashing", "measured", video.flashes.max > 3 ? [`${video.flashes.max} flashes within one second at ${video.flashes.atS.toFixed(1)} s, at most 3 (WCAG 2.3.1)`] : [], `at most ${video.flashes.max} in any second`,
      { measured: { ...video.flashes } }),
  ];
}
