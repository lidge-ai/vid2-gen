/** Direction choices offered before anything is built. Each option says when it fits and when it does not; a person or agent records the pick in film.json. */
import { Vid2Error } from "../shared/index.ts";
import { forms, targets } from "./catalog.ts";

export interface Option { id: string; name: string; use: string; avoid: string; details?: Record<string, unknown> }
export interface Choice { topic: string; question: string; rule: string; options: Option[] }
export interface Look { background: string; ink: string; accent: string; font: "sans" | "serif" | "mono"; weight: "regular" | "semibold" | "bold" | "black" }

const LOOKS: (Option & { look: Look })[] = [
  { id: "paper", name: "Warm paper, dark ink", use: "Explainers, writing and education; readable in daylight.", avoid: "The product itself is a dark interface.", look: { background: "#F3EFE6", ink: "#1D1B18", accent: "#C8452D", font: "serif", weight: "regular" } },
  { id: "daylight", name: "Plain white, one signal colour", use: "Everyday tools with a light interface; the product supplies the colour.", avoid: "Nothing on screen has colour of its own.", look: { background: "#FFFFFF", ink: "#16181A", accent: "#0B7A53", font: "sans", weight: "bold" } },
  { id: "night", name: "Near-black, bright type", use: "Dark products, terminals and night scenes.", avoid: "It is chosen only because the category always does it.", look: { background: "#101312", ink: "#F2F1EC", accent: "#F2B33D", font: "sans", weight: "semibold" } },
  { id: "poster", name: "One flat colour, huge type", use: "One short claim and very little footage.", avoid: "Detailed screens have to be read.", look: { background: "#F2B824", ink: "#17130A", accent: "#17130A", font: "sans", weight: "black" } },
  { id: "drafting", name: "Pale blue-grey, fine lines, mono labels", use: "Measurements, data and how-it-works drawings.", avoid: "The subject is personal or emotional.", look: { background: "#E6ECEE", ink: "#12262E", accent: "#D1495B", font: "mono", weight: "semibold" } },
];

const FIXED: Choice[] = [
  { topic: "proof", question: "What makes the viewer believe it?", rule: "Pick the strongest one you can really show. Rebuilt or staged pictures need a label on screen.", options: [
    { id: "live-run", name: "The product doing it, start to finish", use: "It finishes within a few seconds, or can be sped up with a label.", avoid: "The interesting part is invisible.", details: { truth: "capture" } },
    { id: "output", name: "The finished output itself", use: "The result is a picture, file, page or number.", avoid: "Viewers cannot tell it from a mock-up.", details: { truth: "capture" } },
    { id: "measurement", name: "One measured number with its source", use: "The change is speed, cost or accuracy.", avoid: "The number needs a paragraph of conditions.", details: { truth: "graphic" } },
    { id: "drawing", name: "A drawing that explains the principle", use: "A fact or a concept, not a product.", avoid: "A real product could be shown.", details: { truth: "graphic" } },
    { id: "staged", name: "A staged or rebuilt screen", use: "The real one is private or not built yet.", avoid: "The real one can be captured.", details: { truth: "simulated or recreated, with a label" } }] },
  { topic: "pace", question: "How fast does it cut?", rule: "The payoff is the slowest shot in the film.", options: [
    { id: "calm", name: "84-100 bpm, a change every bar", use: "Explainers and anything with reading.", avoid: "A feed clip under ten seconds.", details: { bpm: [84, 100] } },
    { id: "steady", name: "112-124 bpm, a change every bar", use: "Product demos; one bar is about two seconds.", avoid: "Dense screens.", details: { bpm: [112, 124] } },
    { id: "quick", name: "125-150 bpm, changes on beats", use: "Short clips with few words.", avoid: "Captions longer than five words.", details: { bpm: [125, 150] } }] },
  { topic: "score", question: "What does the music do?", rule: "Start sparse, lift once, on the payoff. The film must work without it.", options: [
    { id: "house", name: "House, 120-126 bpm", use: "Upbeat product demos.", avoid: "Serious or quiet subjects.", details: { genre: "house", bpm: 122, key: "A minor" } },
    { id: "lofi_hiphop", name: "Lo-fi, 72-88 bpm", use: "Explainers, study and calm tools.", avoid: "The film needs a sharp lift.", details: { genre: "lofi_hiphop", bpm: 84, key: "D minor" } },
    { id: "boom_bap", name: "Boom bap, 86-96 bpm", use: "Playful explainers with a clear beat to cut on.", avoid: "A formal audience.", details: { genre: "boom_bap", bpm: 92, key: "D minor" } },
    { id: "techno", name: "Techno, 126-134 bpm", use: "Machines, terminals and infrastructure.", avoid: "Warm, personal subjects.", details: { genre: "techno", bpm: 130, key: "F minor" } },
    { id: "none", name: "No music", use: "Website loops and real sound recordings.", avoid: "Feeds where sound is expected.", details: { engine: "none" } }] },
];

export function choices(): Choice[] {
  return [
    { topic: "target", question: "Where will people see it?", rule: "One film, one target. Re-frame for a second one; do not letterbox.", options: targets().map((t) => ({ id: t.id, name: `${t.name}, ${t.output.width}x${t.output.height}`, use: t.useWhen, avoid: t.sound === "none" ? "Sound matters." : `Longer than ${t.durationS.max} s.`, details: { suggestedSeconds: t.durationS.suggested, limits: t.limits } })) },
    { topic: "form", question: "Which story shape carries the claim?", rule: "Result first unless there is no product to show.", options: forms().map((f) => ({ id: f.id, name: f.name, use: f.useWhen, avoid: f.avoidWhen, details: { arc: f.arc, shots: f.shots.map((s) => s.id) } })) },
    { topic: "look", question: "What does the frame look like?", rule: "Take it from the subject: its material, light and colours. If the look would suit any other film, choose again.", options: LOOKS.map(({ look, ...o }) => ({ ...o, details: { ...look } })) },
    ...FIXED,
  ];
}

export function choiceFor(topic: string): Choice {
  const all = choices();
  const found = all.find((c) => c.topic === topic);
  if (!found) throw new Vid2Error("E_INPUT", `unknown choice: ${topic}`, { details: { topics: all.map((c) => c.topic) }, fix: "run vid2 film choices" });
  return found;
}

export function lookById(id: string): Look {
  const found = LOOKS.find((l) => l.id === id);
  if (!found) throw new Vid2Error("E_INPUT", `unknown look: ${id}`, { details: { looks: LOOKS.map((l) => l.id) }, fix: "run vid2 film choices look" });
  return found.look;
}

export function scoreDefaults(genre: string): { genre: string; bpm: number; key: string } {
  const option = FIXED.find((c) => c.topic === "score")!.options.find((o) => o.id === genre);
  const { bpm, key } = (option?.details ?? {}) as { bpm?: number; key?: string };
  return { genre, bpm: bpm ?? 120, key: key ?? "A minor" };
}
