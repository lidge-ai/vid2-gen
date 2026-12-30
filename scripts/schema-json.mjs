import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import { FilmSchema } from "../src/film/schema.ts";
import { CueSheetSchema } from "../src/score/cue-sheet.ts";
import { TimelineSchema } from "../src/timeline/schema.ts";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
/** Published JSON Schemas and the zod source of each. cue-sheet.v1.json is also committed byte for byte in music2-gen. */
export const SCHEMAS = { timeline: TimelineSchema, film: FilmSchema, "cue-sheet": CueSheetSchema };

export function schemaText(name) {
  const schema = z.toJSONSchema(SCHEMAS[name], { target: "draft-2020-12", io: "input" });
  // The cue sheet belongs to two repositories, so it carries no repository URL.
  if (name !== "cue-sheet") schema.$id = `https://raw.githubusercontent.com/lidge-ai/vid2-gen/main/schema/${name}.v1.json`;
  return `${JSON.stringify(schema, null, 2)}\n`;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  mkdirSync(resolve(root, "schema"), { recursive: true });
  for (const name of Object.keys(SCHEMAS)) writeFileSync(resolve(root, `schema/${name}.v1.json`), schemaText(name));
}
