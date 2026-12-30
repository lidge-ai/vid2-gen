/** Files shared between processes appear whole or not at all: write beside the target, then rename. */
import { copyFileSync, existsSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { randomUUID } from "node:crypto";

function publish(target: string, write: (temp: string) => void): void {
  const temp = `${target}.${randomUUID()}.tmp`;
  try { write(temp); renameSync(temp, target); }
  catch (error) {
    rmSync(temp, { force: true });
    // Windows refuses to replace a file another process has open; that process published the same content.
    if (!existsSync(target)) throw error;
  }
}

/** Copy a file into a shared folder unless an equally large copy that is not older is already there. */
export function publishCopy(source: string, target: string): void {
  const from = statSync(source);
  if (existsSync(target)) { const to = statSync(target); if (to.size === from.size && to.mtimeMs >= from.mtimeMs) return; }
  publish(target, (temp) => copyFileSync(source, temp));
}
export function publishFile(target: string, data: Buffer | Uint8Array): void { publish(target, (temp) => writeFileSync(temp, data)); }
