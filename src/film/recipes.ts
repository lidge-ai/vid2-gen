/** Small, checkable craft recipes: when, what to do, a timeline fragment that validates, and which check covers it. */
import { Vid2Error } from "../shared/index.ts";

export interface Recipe { id: string; name: string; when: string; steps: string[]; checks: string[]; judge: string; layers?: unknown[]; film?: Record<string, unknown> }

export const RECIPES: Recipe[] = [
  { id: "hook-three-seconds", name: "Make the first three seconds count", when: "Always.", checks: ["E2", "E5", "C1", "C2"],
    steps: ["Open on the finished result or the claim itself, already in frame at 0.0 s.", "Set the first words without an entrance, or let them arrive within 0.3 s.", "Move something in the first second: the crop, the cursor or the result.", "Look at the first frame alone: it is the still image in many feeds."],
    judge: "Would someone who does not know the product stop?", layers: [{ type: "text", text: "Paste a table, get a chart", size: 104, animation: "none" }] },
  { id: "payoff-drop", name: "Land the result on the drop", when: "The film has music and one clear result.", checks: ["E3", "G3", "G5"],
    steps: ["Give the payoff shot a drop cue on bar 1 and a riser cue with the same position.", "Start the payoff scene exactly there; let the result arrive in one move, not in pieces.", "Then hold it: at least one full bar without new text."],
    judge: "Does the lift feel earned by what just happened?", film: { cues: [{ id: "lift", kind: "riser", bar: 1, beat: 1 }, { id: "reveal", kind: "drop", bar: 1, beat: 1 }] } },
  { id: "silence-for-a-sound", name: "Stop the music for one real sound", when: "A key press, a click or a notification matters.", checks: ["G1", "G4"],
    steps: ["Give the shot a silence of one or two beats just before the change.", "Put the real sound inside it as a timeline cue.", "Use it once in a film."],
    judge: "Does the pause feel deliberate?", film: { silences: [{ id: "breath", bar: 2, beat: 4, beats: 1 }] } },
  { id: "phone-crop", name: "Crop to the part that changes", when: "The product has a dense screen.", checks: ["C3", "C5", "F5"],
    steps: ["Capture at 2x scale so a crop stays sharp.", "Zoom until the changing control fills at least a third of the frame width.", "Read the phone-size stills in the ship evidence, not the full-size film."],
    judge: "Can you read the important word in the phone-size still?", layers: [{ type: "shape", shape: "rect", x: 200, y: 200, width: 1200, height: 700, color: "#FFFFFF", radius: 12 }] },
  { id: "honest-speed", name: "Speed footage up honestly", when: "The real run takes longer than the shot.", checks: ["D2", "D3"],
    steps: ["Set speed on the media layer and the same number in truth.speed.", "Label it for the whole shot, with the real duration when you know it.", "Never cut away while work is still running; end on the finished state."],
    judge: "Would a viewer who tries it feel misled about the wait?", layers: [{ type: "text", text: "8x speed", size: 48, x: 1700, y: 940, align: "right", animation: "none", start: 0 }],
    film: { truth: { kind: "capture", speed: 8, label: "8x speed" } } },
  { id: "one-caption", name: "One caption a shot", when: "Always.", checks: ["C1", "C2", "C3", "C4"],
    steps: ["Three to seven words that say what the picture proves.", "Same place and size through the film.", "Leave it up until the shot ends."], judge: "Do the captions alone tell the story?",
    layers: [{ type: "text", text: "It draws itself", size: 84, animation: "fade", animationDuration: "0.2s" }] },
  { id: "short-ending", name: "End early", when: "The film has an end card.", checks: ["E4", "E6", "G7"],
    steps: ["One bar: name and one next step.", "Let the last hit ring out under it, to silence.", "Leave out the logo animation and the slogan."], judge: "Did the film end a moment before you wanted it to?" },
  { id: "clean-loop", name: "Loop without a seam", when: "The target is web-loop.", checks: ["E4", "E6"],
    steps: ["Finish on the state you started from.", "Match position and speed on both sides of the seam.", "No fade in or out."], judge: "Can you tell where it starts?" },
  { id: "real-capture", name: "Capture the real product", when: "The film shows an interface that exists.", checks: ["D1", "A1"],
    steps: ["Write the clicks as steps for vid2 capture web and keep them with the project.", "Label the step that produces the result; anchor sounds and cuts to that event.", "Use data you own, and leave accounts, names and keys out of the frame."], judge: "Is anything private on screen?" },
];

export function recipeById(id: string): Recipe {
  const found = RECIPES.find((r) => r.id === id);
  if (!found) throw new Vid2Error("E_INPUT", `unknown recipe: ${id}`, { details: { recipes: RECIPES.map((r) => r.id) }, fix: "run vid2 film recipe" });
  return found;
}
