# Film projects

`vid2 film` joins the existing commands into one path: claim → direction → shots → capture and assets → score → cut → ship check →
sign-off. `film.json` (`src/film/schema.ts`, `schema/film.v1.json`) is the only authored source for everything above the timeline;
`BIBLE.md` is generated from it.

```text
film.json shots ── plan ──▶ music/cues.plan.json ── music2 score ──▶ music/song.json
      ▲                                                                   │ music2 cues, music2 render
      │                                                                   ▼
      └────────── film sync ◀── music/cues.json ◀──────────────── media/score.wav
                                      │ beat.map                          │ audio.music
                                      ▼                                   ▼
                                timeline.json ── render ──▶ out/film.mp4 ── ship ──▶ qa/ship.json ── signoff ──▶ qa/signoff.json
```

## Data

- `profiles/<target>.json`: frame, length, file size, safe rectangles, phone width, whether sound is expected, and each limit with its
  source. Rectangles are fractions of the frame and do not overlap. Limits without a source say `house`.
- `forms/<form>.json`: a story as shots with role, bars, music section, what it shows and where riser, drop, hit and silence go.
- Both are validated when read and are packaged. `route.ts` maps facts to a target, form, genre and bar counts by fixed rules.

## Shots and the grid

A shot is a whole number of bars and one song section with the same id. Cue positions inside a shot are bar and beat, one-based. A timeline
scene belongs to exactly one shot; without `scenes`, it is the scene with the shot's id. `loadContext` resolves the timeline with the same
loader the renderer uses (`src/pipeline/load.ts`), so a check never judges a different cut from the one rendered.

A `beat.map` file with `kind: "cue-sheet"` sets the grid and defines its markers and silences as timeline markers. A name used in both places
is an error.

## Score

`src/score/cue-sheet.ts` owns cue sheet v1; music2-gen commits the same JSON Schema. `src/score/music2.ts` runs `MUSIC2_BIN` or `music2` in
JSON mode, keeps its error codes and never installs it. `film score` keeps an existing song; a song that no longer matches the shot list is
an error with two ways out, `sync` or `--recompose`. `film sync` needs the same sections in the same order. It rewrites `film.json`, the cue
sheets and single-scene durations written in bars, and lists the scenes it will not guess.

`src/score/measure.ts` reads 22.05 kHz mono. A silence passes when its loudest 50 ms block is at or under -50 dBFS away from the edges. An
accent passes with a spectral onset that comes with a level rise, or a level jump in the full band or under 150 Hz, within 50 ms: a drop
under a noise riser has no visible onset in the full band. A drop also reports its lift over the bar before.

## Checks

`src/film/gates/` holds one file per gate; the list, with what each cannot see, is in the
[checks reference](../skills/vid2-film/references/checks.md). A result has a status (`pass`, `warn`, `fail`, `not_run`, `not_applicable`) and
a basis (`declared`, `timeline`, `measured`). Missing evidence is `not_run`, never a pass.

- Text is sampled ten times a second: text layers from the end of their entrance, stage-family layers from the compiled scene at 90 %
  opacity. Words do not count during a scene transition or under half opacity, and a caption is readable while all its whole words are.
- `ship` looks for the letters (`src/film/visible.ts`). It renders two half-size films, one without the captions' and labels' letters and one with only those letters,
  whole, unclipped and white on black. Where the second shows a letter, the delivered film must differ from the first. That needs 60 % of the pixels of every word,
  enough contrast, and an unbroken stretch as long as the caption takes to read. Cards and pills stay in both renders, so words are judged
  against what they sit on; another text across a word counts as covering it.
- `ship` calls `runQa` for the file itself and adds opening detail, still stretches (no cell of a 160 px grey frame moves), whole-frame
  flashes, and the accents in the delivered sound.
- `qa/ship.json` records SHA-256 of the manifest, video, score and cue sheet, and the cut's content hash. The render record
  (`out/film.mp4.render.json`) holds the file's SHA-256 and `cutHash`: the resolved timeline with project-relative paths plus the SHA-256 of
  every input. F1 compares both, so a swapped file or clip fails and a moved project does not. `media/score.wav.json` ties the score to the song
  and cue sheet it was rendered from.
- Loudness and frame rates come from the target profile, not from the timeline being judged.
- Timeline waivers belong to `vid2 qa`. Here they excuse only a black pause of up to one second.
- Paths vid2 writes must be distinct, inside the project, and not a file the timeline reads; `film init` keeps existing files and `film score` refuses to replace a
  WAV that is not its own last render.

| Outcome | Exit |
|---|---:|
| no failure (warnings allowed) | 0 |
| something could not be checked | 3 |
| a check failed, or `--signed` without a current approval | 6 |

## Sign-off

`film signoff` stores a decision, a name and that person's words with the video's SHA-256. Approval is refused unless this exact file passed
`ship`. A different file makes the record `stale`. No check reads taste, and no command approves by itself.
