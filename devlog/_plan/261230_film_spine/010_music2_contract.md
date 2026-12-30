# music2 side of the cue sheet

Vocabulary: `sections[].role` is music2's existing role list. Marker `kind`: `drop` (main lift), `hit` (one accented event), `riser`
(a build-up that ENDS at its position). `beat` is one-based on a quarter-beat grid; `silences[].beats` is a length.

## Song v1 addition

Optional `cues: { markers?: [{id, kind, bar, beat?}], silences?: [{id, bar, beat?, beats}] }` with arrangement-absolute one-based bars.
Songs without `cues` render byte-identically. Silences are rendered: the finished mix, returns and tails included, is muted for the
window with short click-free ramps placed inside the window, before loudness targeting and limiting. Markers are data; the sounds that
realise them are ordinary tracks.

## Commands

| Command | Contract |
|---|---|
| `music2 score <cues.json> --genre <id> [--key K] [--seed N] [--title T] [--lufs N] [-o song.json] [--force]` | Writes an ordinary, editable Song v1 that fits the sheet: same bpm, meter, bar count and section ids, roles mapped to arrangement density, risers ending on their marker, an accent on every hit and drop, `cues` filled in. `tailSeconds` 0 and exact length, so the WAV lasts `durationS`. Existing output is refused without `--force`. |
| `music2 cues <song.json> [-o cues.json] [--force]` | Exports the sheet the song plays: arrangement placements as sections, `cues` as markers and silences, derived seconds, `source` with the song's SHA-256. A repeated section id gets `-2`, `-3`. |
| `music2 cues <song.json> --against <cues.json> [--wav score.wav] [--tolerance-ms 30]` | Compares structure; with `--wav`, measures it: silences at or below -50 dBFS RMS, an onset within tolerance of every hit and drop, and a level or brightness lift across every drop. A mismatch exits 6 with the report in `error.details.report`. |

All three support `--json` with the existing envelope and exit codes.
