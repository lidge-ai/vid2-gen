/** media/score.wav.json: which song and cue sheet a score was rendered from, so an edited song or a swapped file cannot pass as the score. */
import { existsSync } from "node:fs";
import { z } from "zod";
import { hashFile } from "../shared/index.ts";
import { readJson, writeJson } from "./project.ts";
import type { Project } from "./project.ts";

const Receipt = z.strictObject({ version: z.literal(1), song: z.string(), cues: z.string(), audio: z.string() });
export const receiptPath = (audio: string): string => `${audio}.json`;

async function current(project: Project): Promise<Omit<z.infer<typeof Receipt>, "version"> | null> {
  const { score } = project.film;
  if (score.engine !== "music2") return null;
  const files = { song: project.at(score.song), cues: project.at(score.cues), audio: project.at(score.audio) };
  if (!Object.values(files).every((f) => existsSync(f))) return null;
  return { song: await hashFile(files.song), cues: await hashFile(files.cues), audio: await hashFile(files.audio) };
}

export async function writeReceipt(project: Project): Promise<void> {
  const { score } = project.film; const now = await current(project);
  if (now && score.engine === "music2") await writeJson(receiptPath(project.at(score.audio)), { version: 1, ...now });
}

export async function readReceipt(audio: string): Promise<z.infer<typeof Receipt> | null> {
  if (!existsSync(receiptPath(audio))) return null;
  return Receipt.safeParse(await readJson(receiptPath(audio), "score record")).data ?? null;
}

export async function scoreProblems(project: Project): Promise<string[]> {
  const { score } = project.film;
  if (score.engine !== "music2") return [];
  const now = await current(project);
  if (!now) return [`${score.song} or ${score.audio} is missing: run vid2 film score`];
  const then = await readReceipt(project.at(score.audio));
  if (!then) return [`${score.audio} was not rendered by vid2 film score`];
  return [...(then.song !== now.song ? [`${score.song} changed after ${score.audio} was rendered`] : []), ...(then.cues !== now.cues ? [`${score.cues} changed after ${score.audio} was rendered`] : []),
    ...(then.audio !== now.audio ? [`${score.audio} is not the file vid2 film score rendered`] : [])];
}
