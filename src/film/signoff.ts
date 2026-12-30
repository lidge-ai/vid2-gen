/** Gate H: a person's decision about one exact file. Checks never set it, and a new render makes it stale. */
import { existsSync } from "node:fs";
import { z } from "zod";
import { hashFile, Vid2Error } from "../shared/index.ts";
import { readJson, writeJson } from "./project.ts";
import type { Project } from "./project.ts";

const SignoffSchema = z.strictObject({ version: z.literal(1), decision: z.enum(["approved", "changes"]), by: z.string().min(1), words: z.string().min(1),
  video: z.string().regex(/^[0-9a-f]{64}$/), at: z.string().min(1) });
const Shipped = z.looseObject({ status: z.string(), evidence: z.looseObject({ video: z.string().nullable(), film: z.string() }) });
export type Signoff = z.infer<typeof SignoffSchema>;
export interface SignoffState { status: "pending" | "approved" | "changes" | "stale"; by?: string; words?: string; at?: string }

export async function signoffState(project: Project, videoHash: string | null): Promise<SignoffState> {
  const path = project.at(project.film.signoff);
  if (!existsSync(path)) return { status: "pending" };
  const parsed = SignoffSchema.safeParse(await readJson(path, "sign-off"));
  if (!parsed.success) throw new Vid2Error("E_SCHEMA", `invalid sign-off: ${path}`, { details: { issues: parsed.error.issues } });
  const { decision, by, words, at, video } = parsed.data;
  return { status: video === videoHash ? decision : "stale", by, words, at };
}

export async function signFilm(project: Project, input: { decision: "approved" | "changes"; by: string; words: string }): Promise<Signoff> {
  const video = project.at(project.film.output);
  if (!existsSync(video)) throw new Vid2Error("E_NOT_FOUND", `nothing to sign off: ${project.film.output} does not exist`, { fix: "vid2 film ship --render" });
  const report = project.at(project.film.report);
  const hash = await hashFile(video);
  const shipped = existsSync(report) ? Shipped.safeParse(await readJson(report, "ship report")).data : undefined;
  if (input.decision === "approved" && (shipped?.evidence.video !== hash || shipped.evidence.film !== await hashFile(project.path) || shipped.status !== "pass")) {
    throw new Vid2Error("E_QA", "this exact film and manifest have not passed vid2 film ship", { details: { status: shipped?.status ?? null }, fix: "vid2 film ship, then sign off" });
  }
  const record: Signoff = { version: 1, ...input, video: hash, at: new Date().toISOString() };
  await writeJson(project.at(project.film.signoff), record);
  return record;
}
