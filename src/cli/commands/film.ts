/** vid2 film: the production path from a claim to a checked, signed-off film (structure/film.md). */
import { writeFile } from "node:fs/promises";
import { basename, join, resolve } from "node:path";
import { z } from "zod";
import { checkFilm, choiceFor, choices, FilmSchema, filmSheet, initFilm, loadProject, MOODS, NOT_CHECKED, PLACES, plannedShots, recipeById, RECIPES, renderBible, renderChecks,
  routeFilm, scoreFilm, shipFilm, shown, signFilm, SUBJECTS, syncFilm, writePlan } from "../../film/index.ts";
import type { ShipStatus } from "../../film/index.ts";
import { renderPlan } from "../../render/index.ts";
import { Vid2Error } from "../../shared/errors.ts";
import { music2Status } from "../../score/index.ts";
import type { CommandResult } from "../output.ts";
import type { CommandOption, CommandSpec, RunContext } from "../registry.ts";
import { parentCommand } from "../tree.ts";
import { planFromTimeline } from "./plan-shared.ts";

const str = (ctx: RunContext, key: string): string | undefined => (typeof ctx.values[key] === "string" ? ctx.values[key] : undefined);
function num(ctx: RunContext, key: string): number | undefined {
  const raw = str(ctx, key);
  if (raw === undefined) return undefined;
  const n = Number(raw);
  if (!Number.isFinite(n) || n <= 0) throw new Vid2Error("E_INPUT", `--${key} must be a positive number`);
  return n;
}
function atMost(ctx: RunContext, name: string, max: number): void {
  if (ctx.args.length > max) throw new Vid2Error("E_INPUT", `film ${name} takes at most ${max} argument${max === 1 ? "" : "s"}, got ${ctx.args.length}`, { fix: `run vid2 film ${name} --help` });
}
const project = (ctx: RunContext, name: string) => { atMost(ctx, name, 1); return loadProject(ctx.args[0], ctx.cwd); };
const DIR = "[dir]";
const list = (table: object): string => `<${Object.keys(table).join("|")}>`;
const option = (value: string, description: string, fallback?: string): CommandOption => ({ type: "string", value, description, ...(fallback ? { default: fallback } : {}) });

const routeSpec: CommandSpec = {
  name: "route", summary: "Suggest target, story form, music and shot lengths from a few facts",
  usage: "vid2 film route [--place x] [--subject product] [--mood upbeat] [--seconds 20] [--json]",
  options: { place: option(list(PLACES), "Where people will see it", "x"), subject: option(list(SUBJECTS), "What the film is about", "product"), mood: option(list(MOODS), "Music and pace", "upbeat, calm for ideas"), seconds: option("<s>", "Wanted length") },
  examples: ["vid2 film route --place vertical --subject idea --seconds 24"],
  run(ctx) {
    atMost(ctx, "route", 0);
    const route = routeFilm({ place: str(ctx, "place") ?? "x", subject: str(ctx, "subject") ?? "product", mood: str(ctx, "mood"), seconds: num(ctx, "seconds") });
    const rows = route.shots.map((s) => `  ${s.id.padEnd(10)} ${s.role.padEnd(8)} ${String(s.bars).padStart(2)} bars  ${s.startS.toFixed(1)}-${(s.startS + s.seconds).toFixed(1)} s`);
    return Promise.resolve({ command: "film route", data: { ...route }, text: [`${route.target} / ${route.form} / ${route.genre ?? "no music"}, ${route.seconds} s`, ...rows, ...route.because.map((b) => `- ${b}`), route.next].join("\n") });
  },
};

const choicesSpec: CommandSpec = {
  name: "choices", summary: "Compare directions: target, form, look, proof, pace, score",
  usage: "vid2 film choices [topic] [--json]", options: {}, examples: ["vid2 film choices", "vid2 film choices look"],
  run(ctx) {
    atMost(ctx, "choices", 1);
    const picked = ctx.args[0] ? [choiceFor(ctx.args[0])] : choices();
    const text = picked.map((c) => [`${c.topic}: ${c.question}`, `  ${c.rule}`, ...c.options.map((o) => `  ${o.id.padEnd(18)} ${o.name}\n${" ".repeat(21)}Use: ${o.use}\n${" ".repeat(21)}Not when: ${o.avoid}`)].join("\n")).join("\n\n");
    return Promise.resolve({ command: "film choices", data: { choices: picked }, text });
  },
};

const recipeSpec: CommandSpec = {
  name: "recipe", summary: "Short craft recipes with the checks that cover them",
  usage: "vid2 film recipe [name] [--json]", options: {}, examples: ["vid2 film recipe", "vid2 film recipe payoff-drop"],
  run(ctx) {
    atMost(ctx, "recipe", 1);
    if (!ctx.args[0]) return Promise.resolve({ command: "film recipe", data: { recipes: RECIPES }, text: RECIPES.map((r) => `${r.id.padEnd(22)} ${r.name}`).join("\n") });
    const r = recipeById(ctx.args[0]);
    const extra = [...(r.film ? [`In the shot (film.json): ${JSON.stringify(r.film)}`] : []), ...(r.layers ? [`Layer (timeline.json): ${JSON.stringify(r.layers[0])}`] : [])];
    return Promise.resolve({ command: "film recipe", data: { recipe: r }, text: [`${r.name}. ${r.when}`, ...r.steps.map((s, i) => `${i + 1}. ${s}`), ...extra, `Checked by ${r.checks.join(", ")}. Still yours to judge: ${r.judge}`].join("\n") });
  },
};

const initSpec: CommandSpec = {
  name: "init", summary: "Create a film project: film.json, timeline.json and BIBLE.md",
  usage: "vid2 film init <dir> [--target x-landscape] [--form result-first] [--genre house] [options] [--json]",
  description: "vid2 film choices target, form and look list the ids. The draft fails vid2 film check until every TODO is filled in.",
  options: { target: option("<id>", "Delivery target", "x-landscape"), form: option("<id>", "Story form", "result-first"), genre: option("<id|none>", "music2 genre", "house, none for web-loop"), bpm: option("<n>", "Tempo", "the genre's usual tempo"),
    seconds: option("<s>", "Fit the form to this length"), title: option("<text>", "Film title", "the folder name"), claim: option("<text>", "The one claim"), look: option("<id>", "Starting colours and type (vid2 film choices look)", "paper"), force: { type: "boolean", description: "Write into a folder that is not empty" } },
  examples: ["vid2 film init my-film --target vertical-safe --form one-idea --genre lofi_hiphop --seconds 24"],
  async run(ctx) {
    if (ctx.args.length !== 1) throw new Vid2Error("E_INPUT", "film init needs one folder", { fix: "vid2 film init my-film" });
    const dir = resolve(ctx.cwd, ctx.args[0]!);
    const made = await initFilm(dir, { target: str(ctx, "target") ?? "x-landscape", form: str(ctx, "form") ?? "result-first", genre: str(ctx, "genre"), bpm: num(ctx, "bpm"), seconds: num(ctx, "seconds"), title: str(ctx, "title") ?? basename(dir), claim: str(ctx, "claim"), look: str(ctx, "look"), force: ctx.values["force"] === true });
    return { command: "film init", data: { directory: made.dir, files: made.files }, artifacts: made.files.map((f) => join(dir, f)), text: `${dir}\nNext: fill in the TODOs in film.json, then vid2 film score ${ctx.args[0]}` };
  },
};

const planSpec: CommandSpec = {
  name: "plan", summary: "Show shot times and write the planned cue sheet", usage: `vid2 film plan ${DIR} [--json]`, options: {}, examples: ["vid2 film plan my-film"],
  async run(ctx) {
    const p = await project(ctx, "plan");
    const shots = plannedShots(p.film);
    const written = p.film.score.engine === "none" ? [] : [(await writePlan(p)).path];
    const text = shots.map((s, i) => `${s.id.padEnd(12)} bar ${String(s.bar).padStart(2)}  ${s.startS.toFixed(2)}-${s.endS.toFixed(2)} s  ${p.film.shots[i]!.role}`).join("\n");
    return { command: "film plan", data: { shots, sheet: filmSheet(p.film) }, artifacts: written, text };
  },
};

const bibleSpec: CommandSpec = {
  name: "bible", summary: "Write film.json as a page people can read", usage: `vid2 film bible ${DIR} [--json]`, options: {}, examples: ["vid2 film bible my-film"],
  async run(ctx) {
    const p = await project(ctx, "bible"); const path = join(p.dir, "BIBLE.md");
    await writeFile(path, renderBible(p.film, p.target));
    return { command: "film bible", data: { path }, artifacts: [path], text: path };
  },
};

const scoreSpec: CommandSpec = {
  name: "score", summary: "Compose and render the music for the shot list with music2",
  description: "Writes the planned cue sheet, composes music/song.json the first time, exports the cues the song plays, renders media/score.wav and measures it. An edited song is kept; --recompose replaces it.",
  usage: `vid2 film score ${DIR} [--recompose] [--json]`, options: { recompose: { type: "boolean", description: "Write a new song from the shot list, replacing the current one" } }, examples: ["vid2 film score my-film"],
  async run(ctx) {
    const result = await scoreFilm(await project(ctx, "score"), { recompose: ctx.values["recompose"] === true });
    const { reading } = result;
    return { command: "film score", data: { ...result }, artifacts: [result.plan, result.cues, result.audio], warnings: result.warnings,
      text: [`${result.composed ? "composed and rendered" : "rendered"} ${result.audio}`, ...reading.accents.map((a) => `${a.kind} ${a.id} at ${a.atS.toFixed(2)} s: ${a.heard ? "heard" : "NOT heard"}${a.liftDb === undefined ? "" : `, ${a.liftDb} dB lift`}`), ...reading.silences.map((s) => `silence ${s.id}: ${s.dbfs} dBFS`)].join("\n") };
  },
};

const syncSpec: CommandSpec = {
  name: "sync", summary: "Make the cut follow an edited song", usage: `vid2 film sync ${DIR} [--dry-run] [--json]`,
  options: { "dry-run": { type: "boolean", description: "List the changes without writing" } }, examples: ["vid2 film sync my-film --dry-run"],
  async run(ctx) {
    const result = await syncFilm(await project(ctx, "sync"), { dryRun: ctx.values["dry-run"] === true });
    const text = [...result.changes, ...result.timeline].map((c) => `${c.shot} ${c.field}: ${JSON.stringify(c.from)} -> ${JSON.stringify(c.to)}`);
    return { command: "film sync", data: { ...result }, warnings: result.manual, text: [...(text.length ? text : ["nothing to change"]), ...result.manual].join("\n") };
  },
};

function verdict(status: ShipStatus, details: Record<string, unknown>, text: string, json: boolean): void {
  if (status === "fail") throw new Vid2Error("E_QA", json ? "the film has open failures" : `the film has open failures\n${text}`, { details });
  if (status === "incomplete") throw new Vid2Error("E_CAPABILITY", json ? "some checks could not run" : `some checks could not run\n${text}`, { details });
}

const checkSpec: CommandSpec = {
  name: "check", summary: "Check the plan and timeline before rendering", usage: `vid2 film check ${DIR} [--json]`, options: {}, examples: ["vid2 film check my-film"],
  description: "Gates A to E and G from film.json and the timeline. Exit 6 on a failure, 3 when something could not be checked.",
  async run(ctx) {
    const report = await checkFilm(await project(ctx, "check"));
    const text = renderChecks(report.checks);
    verdict(report.status, { report }, text, ctx.json);
    return { command: "film check", data: { ...report }, warnings: report.checks.filter((c) => c.status === "warn").flatMap((c) => c.detail), text };
  },
};

async function renderFilm(ctx: RunContext, dir: string, timeline: string, out: string): Promise<void> {
  const { plan } = await planFromTimeline(timeline, dir, "final");
  await renderPlan(plan, { out, logger: (e) => { if (!ctx.json && e.message) ctx.stderr.write(`${e.stage}: ${e.message}\n`); } });
}

const shipSpec: CommandSpec = {
  name: "ship", summary: "Measure the finished film against every gate and write the evidence",
  description: "Writes qa/ship.json bound to the film's SHA-256, a contact sheet and phone-size stills. A pass clears only the listed checks; a person still signs off. Exit 6 on a failure, 3 when a check could not run.",
  usage: `vid2 film ship ${DIR} [--render] [--signed] [--json]`,
  options: { render: { type: "boolean", description: "Render the final film first" }, signed: { type: "boolean", description: "Also require a current approval by a person" } }, examples: ["vid2 film ship my-film --render", "vid2 film ship my-film --signed"],
  async run(ctx) {
    const p = await project(ctx, "ship");
    if (ctx.values["render"] === true) await renderFilm(ctx, p.dir, p.at(p.film.timeline), p.at(p.film.output));
    const report = await shipFilm(p);
    const text = [renderChecks(report.checks), `H  Human sign-off: ${report.human.status}`, "", "Not checked by any rule:", ...NOT_CHECKED.map((n) => `- ${n}`), "", `Evidence: ${p.film.report}`].join("\n");
    verdict(report.status, { report }, text, ctx.json);
    if (ctx.values["signed"] === true && report.human.status !== "approved") throw new Vid2Error("E_QA", `sign-off is ${report.human.status}`, { details: { report }, fix: "a person watches the film, then vid2 film signoff records their decision" });
    return { command: "film ship", data: { ...report }, artifacts: [p.at(p.film.report), ...Object.values(report.artifacts).map((a) => p.at(a))], warnings: report.checks.filter((c) => c.status === "warn").flatMap((c) => c.detail), text };
  },
};

const signoffSpec: CommandSpec = {
  name: "signoff", summary: "Record a person's decision about this exact film",
  description: "For the person who watched it, or for an agent passing on that person's own words. An agent never approves on its own judgement. A new render makes the record stale.",
  usage: `vid2 film signoff ${DIR} --by <name> --words "<what they said>" [--decision approved|changes] [--json]`,
  options: { by: option("<name>", "Who watched and decided"), words: option("<text>", "What they said, in their words"), decision: option("<approved|changes>", "Their decision", "approved") }, examples: ['vid2 film signoff my-film --by "Mina Park" --words "Good to post"'],
  async run(ctx) {
    const p = await project(ctx, "signoff");
    const by = str(ctx, "by"); const words = str(ctx, "words"); const decision = str(ctx, "decision") ?? "approved";
    if (!by || !words) throw new Vid2Error("E_INPUT", "a sign-off needs --by and --words", { fix: "name the person and quote their decision" });
    if (decision !== "approved" && decision !== "changes") throw new Vid2Error("E_INPUT", `unknown decision: ${decision}`, { fix: "use --decision approved or --decision changes" });
    const record = await signFilm(p, { decision, by, words });
    return { command: "film signoff", data: { ...record, path: shown(p, p.at(p.film.signoff)) }, artifacts: [p.at(p.film.signoff)], text: `${decision} by ${by}` };
  },
};

const schemaSpec: CommandSpec = {
  name: "schema", summary: "Print the film.json JSON Schema", usage: "vid2 film schema [--json]", options: {}, examples: ["vid2 film schema"],
  run(ctx) { atMost(ctx, "schema", 0); return Promise.resolve({ command: "film schema", data: { schema: z.toJSONSchema(FilmSchema, { target: "draft-2020-12", io: "input" }) } }); },
};

const enginesSpec: CommandSpec = {
  name: "engines", summary: "Show whether music2 is ready to score films", usage: "vid2 film engines [--json]", options: {}, examples: ["vid2 film engines --json"],
  async run(ctx): Promise<CommandResult> { atMost(ctx, "engines", 0); return { command: "film engines", data: { music2: await music2Status() } }; },
};

export const film = parentCommand({
  name: "film", group: "produce", summary: "Make a whole film: plan, score, cut, ship check and sign-off",
  usage: "vid2 film <route|choices|recipe|init|plan|bible|score|sync|check|ship|signoff|schema|engines> [options] [--json]",
  description: "One manifest (film.json) carries the claim, shots, music cues and licences. Usual order: route, init, score, preview and cut, check, ship --render, signoff.",
  options: {}, subcommands: [routeSpec, choicesSpec, recipeSpec, initSpec, planSpec, bibleSpec, scoreSpec, syncSpec, checkSpec, shipSpec, signoffSpec, schemaSpec, enginesSpec],
  examples: ["vid2 film route --place vertical --subject idea", "vid2 film init my-film --target x-landscape", "vid2 film score my-film", "vid2 film ship my-film --render"],
});
