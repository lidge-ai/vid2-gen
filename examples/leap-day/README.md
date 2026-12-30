# Leap Day: every four years, we owe a day

A 20.9-second vertical film (1080x1920, 30 fps) that explains February 29 with one drawn object. The time one orbit leaves over is a red
strip. Four strips almost fill a day-sized square, the music stops for a beat, and the square drops into the calendar as the 29th. It is
a complete `vid2 film` project: the plan, the score, the cut and the checks all come from `film.json`.

```bash
cd "$(vid2 example new leap-day)"
mkdir -p media && curl -fL https://raw.githubusercontent.com/google/fonts/4d42699bf090b45aecf174fdf5f1c26ec46e80fc/ofl/rozhaone/RozhaOne-Regular.ttf -o media/RozhaOne-Regular.ttf
vid2 film score .                         # plays music/song.json into media/score.wav; needs music2
node build-timeline.mjs                   # writes timeline.json
vid2 film check .
vid2 preview timeline.json --at 0f,24f,150f,220f,330f,390f,396f,450f,600f --profile final --out out/preview
vid2 film ship . --render                 # out/film.mp4 and the evidence in qa/
```

## Facts

| On screen | Source and arithmetic |
|---|---|
| One orbit outlasts 365 days | A mean tropical year is about 365.2422 days: [US Naval Observatory](https://aa.usno.navy.mil/faq/leap_years), [NIST](https://www.nist.gov/pml/time-and-frequency-division/leap-seconds-faqs) |
| about 5 h 49 min | 0.2422 x 24 h = 5 h 48.8 min |
| about 23 h 15 min | 4 x 0.2422 x 24 h = 23.25 h, the answer in [NASA JPL's Leap Day Math](https://www.jpl.nasa.gov/edu/resources/lesson-plan/leap-day-math) |

Sources read on 2026-12-30. The film says "almost a day" because the sum is about 45 minutes short; that is the thin gap that stays open
at the top of the square. The same surplus is why century years skip the leap day unless they divide by 400, which the film leaves out.

What is to scale: the red strip is 24.22 % of the day square in every shot. What is not: the planet's last stretch is drawn as 16 degrees
so it can be seen; the true angle is about a quarter of a degree. The grid is February and March 2028, the next leap year.

## How it is made

| Bars | Shot | What to look at |
|---|---|---|
| 1 | question | Readable on frame 0. The 28th tears off and leaves an unprinted 29. |
| 2-3 | piece | The calendar stops at 365 on a hit. The planet's last stretch and the red strip grow together. |
| 4-5 | stack | Strips land on beats 3, 4 and 1, each on a higher note. On beat 3 of bar 5 the page turns to an ordinary February. Beat 4 is silent: March moves along and leaves a gap. |
| 6-7 | answer | The square lands in the gap exactly on the drop. The page rests for a second and a half, then drifts towards the 29th. |
| 8 | end | The square grows from where the drift left it to fill the page. The last chord fades to silence. |

`day()` and `strip()` in `build-timeline.mjs` draw the square in every shot, so its proportions cannot drift. Red means leftover time
and is used for nothing else. Captions have their own layer, first in each scene, so the caption check does not confuse them with the
numbers in the drawing.

`music/song.json` is the score vid2 composed from the shot list, then edited: no snare roll under the orbit, a rising note for each strip,
chords only from the drop, and a last chord that rings out. Its cues are unchanged. `vid2 film score . --recompose` would replace those edits.

C5 warns that some texts sit where apps put buttons. Those are the calendar dates and page-sized numbers, which are drawings; the captions
and the two measurements stay inside the safe area.

Rozha One is by Indian Type Foundry, under the [SIL Open Font License 1.1](https://github.com/google/fonts/blob/4d42699bf090b45aecf174fdf5f1c26ec46e80fc/ofl/rozhaone/OFL.txt).
It is downloaded, not included. Geist is bundled with vid2.
