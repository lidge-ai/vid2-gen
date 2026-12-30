// Builds timeline.json for "Leap Day". Every measure of leftover time is computed from the length of the year, so the red
// strip has the same proportion in every shot. Usage: node build-timeline.mjs
import { writeFileSync } from "node:fs";

const YEAR = 365.2422, LEFT = YEAR - 365; // days left over after 365 calendar days
const BPM = 92, B = 60 / BPM;
const PAPER = "#E9EDEC", INK = "#15233B", SLATE = "#4F6A85", PALE = "#C3CED6", RED = "#E5432D";
/** The page-sized number: a little above the middle of the page, where phone apps leave it uncovered. */
const BIG = { size: 900, y: 1358 };
const CX = 540, TILE = 372, TY = 984, ORBIT = 400, CELL = 132;

const at = (s) => +Math.max(0, s).toFixed(3); // seconds
const rect = (key, x, y, width, height, fill, o = {}) => ({ kind: "rect", key, x, y, width, height, fill, ...o });
const text = (key, value, x, y, size, o = {}) => ({ kind: "text", key, text: value, x, y, size, font: "display", color: INK, ...o });
/** Geist SemiBold, the stage default: measurements, weekdays and the small dates, where a fat face would lose its hairlines. */
const label = (key, value, x, y, size, o = {}) => ({ kind: "text", key, text: value, x, y, size, color: INK, ...o });
const group = (key, x, y, o = {}) => ({ kind: "group", key, x, y, ...o });

/** One stage layer: nodes, plus k(node, prop, [seconds, value, ease], ...) for its motion. */
function stage(start, end) {
  const nodes = [], tracks = [];
  const layer = { type: "stage", ...(start === undefined ? {} : { start: at(start) }), ...(end === undefined ? {} : { end: at(end) }), nodes, tracks };
  const k = (node, prop, ...keys) => tracks.push({ node, prop, keys: keys.map(([t, value, ease, spring]) => ({ at: at(t), value, ...(ease ? { ease } : {}), ...(spring ? { spring } : {}) })) });
  return { layer, add: (...list) => nodes.push(...list), k };
}

/** The binding of the calendar, the same in every shot. */
function binding(S) {
  S.add(rect("bind", CX, 42, 1080, 84, INK));
  for (let i = 0; i < 7; i++) S.add(rect(`o${i}`, 60 + i * 160, 42, 34, 34, PAPER, { radius: 17 }));
}

/** The caption has a layer of its own, first in the scene, and is complete on the first frame of the shot. */
function caption(...lines) {
  const S = stage();
  lines.forEach((line, i) => S.add(text(`cap${i}`, line, CX, 350 + i * 114, 118)));
  return S.layer;
}

/** The bar that holds the page, with its two staple slots: the first and the last shot share it. */
function bar(S) {
  S.add(rect("bar", CX, 818, 1080, 44, INK), rect("slot1", 300, 818, 96, 10, PAPER, { radius: 5 }), rect("slot2", 780, 818, 96, 10, PAPER, { radius: 5 }));
}

/** A day is a square; the leftover of one year fills LEFT of its height. Children of a group, so one scale moves them together. */
function day(S, key, x, y, strips, o = {}) {
  S.add(group(key, x, y, o), rect(`${key}:page`, 0, 0, TILE + 12, TILE + 12, PAPER, { parent: key, stroke: INK, strokeWidth: 6 }));
  for (let i = 0; i < strips; i++) strip(S, `${key}:s${i}`, i, { parent: key });
}
const stripY = (i) => TILE / 2 - i * LEFT * TILE;
function strip(S, key, i, o = {}) {
  S.add(group(key, 0, stripY(i), o), rect(`${key}:r`, 0, 0, TILE, LEFT * TILE, RED, { parent: key, anchorY: 1 }));
  if (i) S.add(rect(`${key}:l`, 0, 0, TILE, 4, PAPER, { parent: key }));
}

/** The almanac plate: orbit, start line, engraved sun rays, and the planet with its night side turned away from the middle. */
function plate(S, dur, spin) {
  S.add(group("plate", CX, TY), rect("ring", 0, 0, ORBIT * 2, ORBIT * 2, `${PAPER}00`, { parent: "plate", radius: ORBIT, stroke: SLATE, strokeWidth: 4 }));
  S.add(group("rays", 0, 0, { parent: "plate" }));
  for (let i = 0; i < 12; i++) S.add(rect(`r${i}`, 0, 0, 5, i % 2 ? 704 : 736, SLATE, { parent: "rays", rotation: i * 15 }));
  S.add(rect("disc", 0, 0, 676, 676, PAPER, { parent: "plate", radius: 338 }));
  S.k("rays", "rotation", [0, spin], [dur, spin + 15, "linear"]);
  S.add(rect("start", 0, -ORBIT, 7, 70, INK, { parent: "plate" }));
}
function planet(S) {
  S.add(group("orb", 0, 0, { parent: "plate" }), rect("day", 0, -ORBIT, 68, 68, PAPER, { parent: "orb", radius: 34, stroke: INK, strokeWidth: 6 }),
    group("half", 0, -ORBIT, { parent: "orb", clip: { x: -34, y: -34, width: 68, height: 34 } }), rect("night", 0, 0, 68, 68, INK, { parent: "half", radius: 34 }));
}

/** A block of 365 torn pages, seen from the side. */
const PAD = { w: 860, h: 122 };
function pad(S, key, i) {
  const y = 1920 - i * PAD.h;
  S.add(group(key, CX + [0, 14, -10, 8][i], y), rect(`${key}:b`, 0, 0, PAD.w, PAD.h, PAPER, { parent: key, anchorY: 1, stroke: INK, strokeWidth: 6 }),
    rect(`${key}:e`, -PAD.w / 2, 0, 46, PAD.h, INK, { parent: key, anchorX: 0, anchorY: 1 }));
  for (let l = 1; l < 4; l++) S.add(rect(`${key}:l${l}`, 23, -l * PAD.h / 4, PAD.w - 60, 3, SLATE, { parent: key }));
  return y;
}

function question() {
  const S = stage(), Y = 1380;
  binding(S);
  const Q = stage();
  Q.add(rect("under", CX, Y - 3, 1092, 1086, PAPER, { stroke: INK, strokeWidth: 6 }), text("n29", "29", CX, BIG.y, BIG.size, { color: "#70849A" }));
  for (let i = 0; i < 18; i++) Q.add(rect(`u${i}`, 30 + i * 60, 842 + (i * 7 % 5) * 2, 40, 40, PALE, { rotation: 45 }));
  S.add(group("sheet", 0, 840), rect("shade", CX - 26, 566, 1092, 1086, PALE, { parent: "sheet" }), rect("page", CX, 540, 1092, 1086, PAPER, { parent: "sheet", stroke: INK, strokeWidth: 6 }), text("n28", "28", CX, BIG.y - 840, BIG.size, { parent: "sheet" }));
  bar(S);
  S.k("shade", "opacity", [0.42, 0], [0.6, 1, "out"]);
  S.k("sheet", "rotation", [0, 0], [0.42, 0], [0.74, 5, "inout"], [1.3, 32, "in"]);
  S.k("sheet", "y", [0, 840], [0.42, 840], [0.74, 862, "inout"], [1.35, 2300, "in"]);
  return [caption("Why is there a", "February 29?"), Q.layer, S.layer];
}

const SHORT = 16; // degrees the planet still has to go when day 365 ends; drawn larger than life (the true angle is 0.24)
function piece() {
  const S = stage(), dur = 8 * B, stop = 4 * B, tear = 5 * B, full = 6.5 * B;
  binding(S); plate(S, dur, 0);
  for (let i = 0; i < 6; i++) {
    const a = (-SHORT + (i + 0.5) * SHORT / 6) * Math.PI / 180;
    S.add(rect(`arc${i}`, +(Math.sin(a) * ORBIT).toFixed(1), +(-Math.cos(a) * ORBIT).toFixed(1), 23, 10, RED, { parent: "plate", rotation: a * 180 / Math.PI }));
    S.k(`arc${i}`, "opacity", [0, 0], [tear + (full - tear) * (i + 0.6) / 6, 1, "hold"]);
  }
  planet(S);
  S.k("orb", "rotation", [0, 0], [stop, 360 - SHORT - 5, "inout"], [tear, 360 - SHORT, "linear"], [full, 360, "linear"]);
  for (let i = 0; i < 6; i++) {
    const t = 0.25 + i * 0.36, x = CX + [-70, 60, -20, 90, -90, 20][i], turn = [40, -55, 70, -35, 50, -65][i];
    S.add(rect(`fall${i}`, x, TY, 190, 190, PAPER, { stroke: SLATE, strokeWidth: 5 }));
    S.k(`fall${i}`, "y", [t, TY + 80], [t + 0.75, 1900, "in"]); S.k(`fall${i}`, "rotation", [t, 0], [t + 0.75, turn, "linear"]);
    S.k(`fall${i}`, "opacity", [t + 0.7, 1], [t + 0.76, 0, "hold"]);
  }
  pad(S, "pad", 0);
  S.k("pad", "scaleY", [0, 0.02], [stop, 1, "inout"]);
  day(S, "day1", CX, TY, 0);
  S.add(group("grow", 0, TILE / 2, { parent: "day1" }), rect("grow:r", 0, 0, TILE, LEFT * TILE, RED, { parent: "grow", anchorY: 1 }));
  S.k("grow", "scaleY", [0, 0], [tear, 0], [full, 1, "linear"]);
  const days = [1, 9, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334, 352, 361];
  const S2 = stage(0, stop);
  S2.add(rect("leaf", CX, TY, TILE, TILE, PAPER), label("word", "day", CX, TY - 120, 46, { color: SLATE }));
  days.forEach((d, i) => {
    const from = stop * i / days.length, to = stop * (i + 1) / days.length;
    S2.add(text(`d${d}`, String(d), CX, TY + 30, 260));
    S2.k(`d${d}`, "opacity", [0, i ? 0 : 1], ...(i ? [[from, 1, "hold"]] : []), [to, 0, "hold"]);
  });
  const S3 = stage(stop, dur);
  S3.add(group("last", CX, TY), rect("last:p", 0, 0, TILE + 12, TILE + 12, PAPER, { parent: "last", stroke: INK, strokeWidth: 6 }),
    label("last:w", "day", 0, -120, 46, { parent: "last", color: SLATE }), text("last:n", "365", 0, 30, 260, { parent: "last" }));
  const go = tear - stop;
  S3.k("last", "scale", [0, 1.07], [0.2, 1, "out"]);
  S3.k("last", "y", [0, TY], [go, TY], [go + 0.5, 2300, "in"]); S3.k("last", "rotation", [go, 0], [go + 0.5, 24, "in"]);
  S.add(label("amount", "about 5 h 49 min", CX, 1217, 56));
  S.k("amount", "opacity", [0, 0], [full, 0], [full + 0.15, 1, "out"]);
  return [caption("One orbit outlasts", "365 days."), S.layer, S2.layer, S3.layer];
}

function stack() {
  const dur = 8 * B, lands = [2 * B, 3 * B, 4 * B], turn = 6 * B, grid = 6.5 * B;
  const S = stage(0, turn), G = stage(grid), T = stage(), C = stage();
  binding(C);
  plate(S, turn, 15); planet(S);
  S.k("orb", "rotation", [0, 0], [lands[0], 360, "inout"], [lands[1], 720, "inout"], [lands[2], 1080, "inout"]);
  pad(S, "pad0", 0);
  day(T, "tile", CX, TY, 1);
  // Falling strips enter through the top edge of the square and are cut off by it.
  T.add(group("box", 0, 0, { parent: "tile", clip: { x: -TILE / 2, y: -TILE / 2, width: TILE, height: TILE } }));
  const years = [stage(0, turn)];
  years[0].add(label("y", "year 1", CX, TY + stripY(0) - LEFT * TILE / 2, 44));
  lands.forEach((t, i) => {
    const from = i % 2 ? -620 : 1700;
    pad(S, `pad${i + 1}`, i + 1);
    S.k(`pad${i + 1}`, "x", [0, from], [t - 0.26, from], [t, CX + [14, -10, 8][i], "out"]);
    strip(T, `s${i + 1}`, i + 1, { parent: "box" });
    T.k(`s${i + 1}`, "y", [0, -TILE / 2 - 4], [t - 0.2, -TILE / 2 - 4], [t, stripY(i + 1), "in"]);
    const L = stage(t, turn);
    L.add(label("y", `year ${i + 2}`, CX, TY + stripY(i + 1) - LEFT * TILE / 2, 44));
    years.push(L);
  });
  const sum = stage(lands[2], turn);
  sum.add(label("sum", "about 23 h 15 min", CX, 1217, 56));
  // The page turns to an ordinary February. The square waits above Tuesday, then drops as March makes room.
  calendar(G, dur - grid);
  T.k("tile", "scale", [0, 1], [turn, 1], [grid, SPOT.scale * 0.76, "inout"], [dur - 0.2, SPOT.scale * 0.76], [dur, SPOT.scale, "in"]);
  T.k("tile", "x", [turn, CX], [grid, SPOT.x, "inout"]);
  T.k("tile", "y", [turn, TY], [grid, HANG, "inout"], [dur - 0.2, HANG], [dur, SPOT.y, "in"]);
  return [caption("Four leftovers", "almost fill a day."), C.layer, S.layer, G.layer, T.layer, ...years.map((L) => L.layer), sum.layer];
}

const SIDE = (1080 - 7 * CELL) / 2, TOP = 630, ROWS = 9;
const colX = (c) => SIDE + CELL * (c + 0.5), rowY = (r) => TOP + CELL * (r + 0.5);
const SPOT = { x: colX(2), y: rowY(4), scale: (CELL - 4) / (TILE + 12) }, HANG = 582;
const PUSH = (1380 - TOP) / (SPOT.y - TOP); // brings the square to the height of the closing page

/**
 * February and March 2028 in one running grid. With `opens` (seconds) March starts where the 29th belongs and every row moves one
 * place just before that time; a day that leaves on the right enters the next row on the left in the same frames.
 */
function calendar(S, opens, o = {}) {
  "SMTWTFS".split("").forEach((d, c) => S.add(label(`w${c}`, d, colX(c), TOP - 36, 40, { color: SLATE, ...o })));
  for (let r = 0; r <= ROWS; r++) S.add(rect(`h${r}`, CX, rowY(r) - CELL / 2, CELL * 7, 3, PALE, o));
  for (let c = 0; c <= 7; c++) S.add(rect(`v${c}`, SIDE + CELL * c, TOP + ROWS * CELL / 2, 3, ROWS * CELL, PALE, o));
  S.add(label("feb", "Feb", colX(2), rowY(0) - 43, 28, o));
  for (let i = 2; i < 30; i++) S.add(label(`f${i - 1}`, String(i - 1), colX(i % 7), rowY(Math.floor(i / 7)) + 6, 80, o));
  if (opens) S.add(group("grid", 0, 0, { clip: { x: SIDE, y: TOP, width: CELL * 7, height: CELL * ROWS } }));
  for (let r = 4; r < ROWS; r++) {
    const row = opens ? { parent: `m${r}` } : o, y = opens ? 0 : rowY(r);
    if (opens) { S.add(group(`m${r}`, 0, rowY(r), { parent: "grid" })); S.k(`m${r}`, "x", [0, -CELL], [opens - 0.62, -CELL], [opens - 0.24, 0, "inout"]); }
    if (r === 4) S.add(label("mar", "Mar", colX(3), y - 43, 28, { color: SLATE, ...row }));
    for (let c = r === 4 ? 3 : 0; c <= (opens ? 7 : 6); c++) { const d = (r - 4) * 7 + c - 2; if (d <= 31) S.add(label(`a${d}${c === 7 ? "x" : ""}`, String(d), colX(c), y + 6, 80, { color: SLATE, ...row })); }
    if (opens && r > 4) S.k(`a${(r - 4) * 7 - 2}`, "opacity", [0, 0], [opens - 0.62, 1, "hold"]); // outside the grid until the row moves
  }
}

/** The finished day: four strips and its number, in the same proportions in the grid and on the closing page. */
function leapDay(S, x, y, o = {}) {
  day(S, "tile", x, y, 4, o);
  S.add(text("n29", "29", 0, (BIG.y - 1380) * TILE / 1080, BIG.size * TILE / 1080, { parent: "tile" }));
}

function answer() {
  const C = stage(), S = stage(), dur = 8 * B, calm = 1.5, cam = { parent: "cam" };
  binding(C);
  S.add(group("cam", 0, 0)); calendar(S, 0, cam); leapDay(S, SPOT.x, SPOT.y, cam);
  S.k("tile", "scale", [0, SPOT.scale], [0.06, SPOT.scale * 0.92, "out"], [0.2, SPOT.scale, "inout"]);
  // The page takes the knock, rests, then drifts until the square is where the closing page needs it.
  S.k("cam", "y", [0, 30], [0.3, 0, "out"], [calm, 0], [dur, TOP * (1 - PUSH), "inout"]);
  S.k("cam", "x", [0, 0], [calm, 0], [dur, CX - SPOT.x * PUSH, "inout"]); S.k("cam", "scale", [0, 1], [calm, 1], [dur, PUSH, "inout"]);
  return [caption("February 29", "pays it back."), C.layer, S.layer];
}

function end() {
  const S = stage(), T = stage();
  leapDay(T, CX, 1380);
  T.k("tile", "scale", [0, SPOT.scale * PUSH], [0.3, 1080 / TILE, "out"]);
  binding(S); bar(S);
  return [caption("Every four years,", "we owe a day."), T.layer, S.layer];
}

const shots = [["question", 1, question], ["piece", 2, piece], ["stack", 2, stack], ["answer", 2, answer], ["end", 1, end]];
const timeline = {
  $schema: "https://raw.githubusercontent.com/lidge-ai/vid2-gen/main/schema/timeline.v1.json", version: 1,
  output: { width: 1080, height: 1920, fps: 30, background: PAPER }, beat: { map: "music/cues.json" },
  sources: { score: { type: "audio", path: "media/score.wav" } }, fonts: { display: { path: "media/RozhaOne-Regular.ttf" } },
  scenes: shots.map(([id, bars, build]) => ({ id, duration: `${bars}bar`, background: PAPER, layers: build() })),
  audio: { music: { source: "score", fadeOut: "1.7s" }, autoCues: false },
};
// One node or track per line keeps the file small and its diffs readable.
const slim = ({ x, y, ...n }) => (n.kind ? { ...n, ...(x ? { x } : {}), ...(y ? { y } : {}) } : n); // 0 is the default
const json = JSON.stringify(timeline, (key, v) => ((key === "nodes" || key === "tracks") && Array.isArray(v) ? v.map((n) => JSON.stringify(slim(n), (_, x) => (typeof x === "number" ? +x.toFixed(4) : x))) : v), 1)
  .replace(/"(\{\\"(?:kind|node)(?:[^"\\]|\\.)*)"/g, (_, s) => JSON.parse(`"${s}"`)).replace(/^ +/gm, "");
writeFileSync(new URL("timeline.json", import.meta.url), `${json}\n`);
console.log(`timeline.json: ${shots.length} scenes, ${Math.round(json.length / 1024)} KB`);
