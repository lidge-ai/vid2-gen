# Checks

`vid2 film check` runs gates A to E and G from the manifest and the timeline. `vid2 film ship` repeats them and adds what must be measured on the finished file. Every result says how it knows: `declared` (you wrote it), `timeline` (computed from the cut) or `measured` (read from the audio or picture).

| Check | Fails when | It cannot see |
|---|---|---|
| A1 files listed | a source, capture, font, LUT or song sample is not in `assets` | what is inside a file |
| A2 licences | non-commercial or no-derivatives terms, missing credit, unknown licence, generated media without the provider's terms | whether your declaration is true |
| A3 unchanged | a listed file is gone, or differs from its recorded `sha256` | files without a recorded hash |
| B1 nothing left open | `TODO` in the manifest or on screen | weak answers |
| B2 one claim | over 14 words, a list, several sentences | whether the claim is true or interesting |
| B3 length | outside the target's limits | whether it feels long |
| C1 reads muted | a shot's caption never appears complete | words hidden behind another layer (C8 does) |
| C2 reading time | under 5/6 s, or faster than 20 characters a second (12 for Korean, also applied to Chinese and Japanese) | how hard the words are |
| C3 phone size | caption under 14 pt when the film is as wide as a phone | text inside captured footage |
| C4 safe area | caption under the platform's buttons | faces and products there |
| C5 other text (warning) | under 9 pt, or where the platform puts buttons | drawings |
| C7 letters | the font has no shape for a character, so it would draw an empty box | |
| C8 visible words | the letters do not stand out from the picture behind them for long enough: covered, transparent, the colour of their card, or under 4.5:1 contrast (3:1 from 18 pt) | text that is neither caption nor label; other text lying over the caption |
| C6 voice | a spoken line over a shot without a caption | whether they say the same |
| D1 kind of picture | the shot's `truth.kind` contradicts its sources | a recording of something staged |
| D2 speed | footage plays faster than declared; `sourceSpeed` declares speed-up already in the file | undeclared speed-up inside the file |
| D3 labels | a sped-up, rebuilt, simulated or generated shot has no readable label for a second inside the safe area | |
| E1 shot list | scenes missing, extra or off their bars | |
| E2 first 3 s | claim, product or result appears later | whether anyone cares |
| E3 payoff | no payoff, no `endState`, or one that says it is still working | whether the picture matches the words |
| E4 ending | end card over 2.5 s (or one bar in a slow song) | |
| E5 opening (warning) | first frame is one flat colour | |
| E6 dead stretch | nothing moves: 1.5 s at the start, 3 s elsewhere except on the payoff, or a long tail | whether the movement means anything |
| E7 flashing | over 3 whole-frame flashes in a second | small or red flashes; not a certified test |
| F1 current render | the file is not the one vid2 rendered, the timeline or any input file changed since, or a proxy was delivered | |
| F2 size and length | wrong frame size, rate, codec, length or file size for the target | |
| F3 encoding | `vid2 qa` failure: format, frame count, black, sync. A timeline waiver counts only for black up to 1 s | |
| F4 loudness | more than 1 LU off the target's loudness (-14 LUFS), or no sound where it is expected | whether the mix is pleasant |
| F5 margins (warning) | text crosses the 5 % margin | |
| G1 cues | the song's sections, drops, hits or silences differ from the plan, the song or WAV changed since `vid2 film score`, or a film without a score plays music | whether the song is any good |
| G2 one grid | the timeline uses another beat map or another music file | |
| G3 drops are planned (warning) | no cut or new layer within two frames of a drop | motion inside a layer or a recording; G6 looks at the picture |
| G4 silences | the music is over -50 dBFS inside one | |
| G5 accents heard | no attack within 50 ms in the delivered sound; a drop under 1.5 dB lift warns | whether it feels good |
| G6 accents seen | the picture does not change at a drop. Warns for a hit, and for a drop inside steady motion | whether it is the right picture |
| G7 ending (warning) | the last 50 ms are louder than -30 dBFS, so the music stops mid-note | |

Limits with a source are listed in each `vid2 film choices target` entry. The rest are house rules, kept where the check lives in `src/film/gates/`.

Gate H is the person: pending, approved, changes or stale. `vid2 film ship --signed` also requires a current approval.
