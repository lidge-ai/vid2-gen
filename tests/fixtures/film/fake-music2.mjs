#!/usr/bin/env node
// Stand-in for music2 in tests: keeps the plan as the "song" and renders ticks with real silences. Same envelope and calls as the real CLI.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
const args = process.argv.slice(2).filter((a) => a !== "--json");
const flag = (name) => { const i = args.indexOf(name); return i < 0 ? undefined : args[i + 1]; };
const reply = (value, code = 0) => { process.stdout.write(`${JSON.stringify(value)}\n`); process.exit(code); };
const ok = (data) => reply({ ok: true, command: args[0], data, warnings: [], artifacts: [] });
const read = (path) => JSON.parse(readFileSync(path, "utf8"));
const write = (path, text) => { mkdirSync(dirname(path), { recursive: true }); writeFileSync(path, text); };
const old = process.env.FAKE_MUSIC2_OLD === "1";
if (args[0] === "version") ok({ version: old ? "0.4.0" : "0.5.0" });
if (args[0] === "help") ok({ commands: ["render", ...(old ? [] : ["score", "cues"])].map((name) => ({ name })) });
if (args[0] === "score") {
  if (flag("--genre") === "polka") reply({ ok: false, command: "score", error: { code: "E_INPUT", message: "unknown genre: polka", fix: "run music2 recipes" } }, 2);
  const sheet = read(args[1]);
  write(flag("-o"), JSON.stringify({ sheet: { ...sheet, source: { tool: "music2", version: "0.5.0" } }, tracks: [] }));
  ok({});
}
if (args[0] === "cues") { const { sheet } = read(args[1]); if (flag("-o")) write(flag("-o"), JSON.stringify(sheet)); ok({ sheet }); }
if (args[0] === "render") {
  const { sheet } = read(args[1]);
  const rate = 48000; const beat = 60 / sheet.bpm; const at = (c) => ((c.bar - 1) * sheet.meter + c.beat - 1) * beat;
  const total = Math.round(sheet.bars * sheet.meter * beat * rate); const pcm = new Float32Array(total);
  const drop = sheet.markers.find((m) => m.kind === "drop"); const hits = new Set(sheet.markers.filter((m) => m.kind !== "riser").map((m) => Math.round(at(m) / beat)));
  for (let b = 0; b * beat * rate < total; b++) {
    const gain = hits.has(b) ? 0.9 : drop && b * beat >= at(drop) ? 0.6 : 0.25; const start = Math.round(b * beat * rate);
    for (let i = 0; i < 0.35 * rate && start + i < total; i++) pcm[start + i] += gain * Math.sin(2 * Math.PI * 110 * i / rate) * Math.exp(-i / (0.09 * rate));
  }
  for (const g of sheet.silences) pcm.fill(0, Math.round(at(g) * rate), Math.round((at(g) + g.beats * beat) * rate));
  const wav = Buffer.alloc(44 + total * 2);
  wav.write("RIFF", 0); wav.writeUInt32LE(36 + total * 2, 4); wav.write("WAVEfmt ", 8); wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(rate, 24); wav.writeUInt32LE(rate * 2, 28); wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34); wav.write("data", 36); wav.writeUInt32LE(total * 2, 40);
  pcm.forEach((v, i) => wav.writeInt16LE(Math.round(Math.max(-1, Math.min(1, v)) * 32767), 44 + i * 2));
  write(flag("-o"), wav); ok({ wav: flag("-o") });
}
reply({ ok: false, command: args[0], error: { code: "E_INPUT", message: `unknown command: ${args[0]}` } }, 2);
