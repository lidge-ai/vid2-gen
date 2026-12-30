/** music2-gen as an external engine, driven through its JSON CLI like ffmpeg and ima2. It is never installed or bundled here. */
import { findExecutable } from "../probe/index.ts";
import { run, Vid2Error } from "../shared/index.ts";
import type { ErrorCode, Runner } from "../shared/index.ts";

export interface Music2Context { env?: NodeJS.ProcessEnv; runner?: Runner }
export interface Music2Status { available: boolean; command: string | null; version?: string; scores: boolean; reason?: string }
interface Envelope { ok: boolean; data?: Record<string, unknown>; warnings?: string[]; error?: { code?: string; message?: string; fix?: string | null; details?: Record<string, unknown> } }

const INSTALL = "npm i -g music2-gen, or set MUSIC2_BIN to a music2 checkout's bin/music2.js";
const CODES: readonly string[] = ["E_INPUT", "E_SCHEMA", "E_NOT_FOUND", "E_CAPABILITY", "E_FFMPEG_MISSING", "E_ACCESS", "E_PROVIDER", "E_RENDER", "E_QA", "E_TIMEOUT", "E_INTERRUPTED"];

function command(env: NodeJS.ProcessEnv): string[] | null {
  const configured = env["MUSIC2_BIN"];
  if (configured && /\.(mjs|cjs|js)$/.test(configured)) return [process.execPath, configured];
  const found = findExecutable(configured ?? "music2", env["PATH"] ?? "");
  return found ? [found] : null;
}

/** Run one music2 command in JSON mode and return its data; failures keep music2's code and message. */
export async function music2(args: string[], ctx: Music2Context = {}): Promise<{ data: Record<string, unknown>; warnings: string[] }> {
  const env = ctx.env ?? process.env;
  const cmd = command(env);
  if (!cmd) throw new Vid2Error("E_CAPABILITY", "music2 is not installed", { fix: INSTALL });
  const result = await (ctx.runner ?? run)(cmd[0]!, [...cmd.slice(1), ...args, "--json"], { env, timeoutMs: 600_000 });
  let reply: Envelope;
  try { reply = JSON.parse(result.stdout.toString("utf8")) as Envelope; }
  catch (cause) { throw new Vid2Error("E_PROVIDER", `music2 ${args[0]} did not answer with JSON`, { cause, details: { exitCode: result.code, stderrTail: result.stderr.slice(-500) } }); }
  if (!reply.ok) {
    const code = reply.error?.code ?? "";
    throw new Vid2Error((CODES.includes(code) ? code : code === "E_PARSE" ? "E_INPUT" : "E_PROVIDER") as ErrorCode, `music2 ${args[0]}: ${reply.error?.message ?? "failed"}`, {
      details: { music2: reply.error ?? {} }, ...(reply.error?.fix ? { fix: reply.error.fix } : {}) });
  }
  return { data: reply.data ?? {}, warnings: reply.warnings ?? [] };
}

export async function music2Status(ctx: Music2Context = {}): Promise<Music2Status> {
  const cmd = command(ctx.env ?? process.env);
  if (!cmd) return { available: false, command: null, scores: false, reason: `music2 not found; ${INSTALL}` };
  const where = cmd.at(-1)!;
  try {
    const reported = (await music2(["version"], ctx)).data["version"];
    const version = typeof reported === "string" ? reported : "unknown";
    const commands = (await music2(["help"], ctx)).data["commands"];
    const names = Array.isArray(commands) ? commands.map((c) => (c as { name?: string }).name) : [];
    const scores = names.includes("score") && names.includes("cues");
    return { available: true, command: where, version, scores, ...(scores ? {} : { reason: `music2 ${version} has no score and cues commands; update music2-gen` }) };
  } catch (error) { return { available: false, command: where, scores: false, reason: (error as Error).message }; }
}
