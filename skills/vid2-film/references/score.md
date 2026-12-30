# Music that fits the cut

music2 is a separate tool (`npm i -g music2-gen`, or `MUSIC2_BIN` for a checkout). `vid2 doctor` says whether the installed version can score films.

`vid2 film score` runs, in order: planned cues → `music2 score` (only when there is no song yet) → `music2 cues` → compare → `music2 render` → measure. Files:

| File | What |
|---|---|
| `music/cues.plan.json` | what the shot list asks for |
| `music/song.json` | the song; edit it like any music2 song |
| `music/cues.json` | what the song plays; the timeline's `beat.map` |
| `media/score.wav` | the render |

**Change the picture first:** edit `bars`, cues or silences in `film.json`, then `vid2 film score --recompose` (new song) or edit the song to match.
**Change the song first:** edit sections or `cues` in `music/song.json`, then `vid2 film sync` (use `--dry-run` to look), then `vid2 film score`.

Keep the song's section ids equal to the shot ids. The first draft from a recipe is a sketch: listen for a dull bass, a busy bed under reading, or a drop that only gets louder, and rework the patterns with the music2 skill. Then the film's own sounds (a click, a key press) go in the timeline as cues, ideally inside a silence.

Existing music: set `engine` to `file`, find the grid with `vid2 audio beats`, write `music/cues.json` by hand in the same format, and let G4 and G5 tell you whether it is true. A track with a first beat later than 0 needs `offset`; the shots still start on its bars, so trim the file to its first beat instead.
