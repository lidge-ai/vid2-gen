---
name: vid2-film
description: Use when someone wants a whole film rather than a render - a product demo, launch, explainer, release or social clip from an idea - or when an existing film project has to be scored with music2, checked, shipped or signed off. Triggers include film.json, shot list, film bible, make a video about, ship check, music that fits the cut.
---

# Make a film

One manifest, `film.json`, carries the claim, the shots, the music cues and the licence of every file. The checks compare it with the timeline, the song and the finished file.

**Name the point before you build.** Turn the request into one line: `their words → the one claim → what the viewer will see that proves it`. If that line needs an "and", it is two films.

## Where to start

1. **There is a `film.json`.** Read it and `BIBLE.md`, run `vid2 film check`, fix what it names. Never run `init` again.
2. **Clear idea.** State your assumptions in one or two lines and go: `vid2 film route`, then the `vid2 film init` line it prints.
3. **Open brief.** Offer `vid2 film choices` only for decisions that change the film: target, form, look, proof. Do not interview.
4. **Close to a shipped example.** `table-to-chart` (16:9, real capture) and `leap-day` (9:16, drawn) are complete film projects; see [examples](../vid2-examples/SKILL.md).

## The path

```bash
vid2 doctor                                   # ffmpeg, capture tools, music2
vid2 film route --place x --subject product --seconds 20
vid2 film init my-film --target x-landscape --form result-first --genre house --seconds 20
vid2 film score my-film                       # after the TODOs in film.json are filled in
vid2 preview my-film/timeline.json --at 0,25%,50%,75%
vid2 film check my-film
vid2 film ship my-film --render
```

1. **Decide.** Fill in every `TODO` in `film.json`: brief, direction, and for each shot its purpose, its words and what kind of picture it is. Write `direction` from the subject itself (its material, light and colours). If it would suit any other film, do it again. `vid2 film bible` turns the file into a page for people.
2. **Get real pictures.** Capture the product ([capture](../vid2-capture/SKILL.md)); draw only what cannot be captured. List each file under `assets` with origin and licence as you add it, not at the end.
3. **Score.** `vid2 film score` sends the shot lengths, drops, hits and silences to music2, which writes `music/song.json`. That is an ordinary song: improve it, then run `score` again. If the music needs different lengths, change the song and run `vid2 film sync`; the cut follows.
4. **Cut.** One timeline scene per shot id, durations in bars (`"2bar"`). A shot with faster cuts lists its `scenes`. Refer to cues by name: `{"marker":"payoff-drop"}`. See [timeline](../vid2-timeline/SKILL.md) and [direction](../vid2-direction/SKILL.md).
5. **Look.** Open the stills at full size and at phone size. Fix the weakest shot first, one cause at a time. `vid2 film recipe` has the common repairs.
6. **Ship.** `vid2 film ship --render` measures the finished file and writes `qa/ship.json`, a contact sheet and `phone/` stills. Exit 6 means a failure, 3 means a check could not run.
7. **Hand over.** Show the film, the report's warnings and its "not checked" list. A person decides.

## Rules that are not negotiable

- **A pass clears only the listed checks.** Say what ran, what warned and what nobody has judged yet. Do not call a film good because it passed.
- **Never sign off yourself.** `vid2 film signoff --by --words` records a named person's own words about that exact file. Without them the state is pending, and pending is a fine way to hand over.
- **Never bend the manifest to pass.** Changing a shot's `truth.kind`, `role` or `caption` to silence a check makes the film lie. Change the film.
- **Label what is not real time or not real.** Sped-up, rebuilt, simulated and generated pictures of a product carry a readable label in the shot.
- **Show it finished.** Never cut away on a spinner.

[What each check does and what it cannot see](references/checks.md) · [film.json, shot by shot](references/manifest.md) · [music2 and the cue sheet](references/score.md)
