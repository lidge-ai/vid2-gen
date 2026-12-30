# Outcome, 2026-12-30

Built as planned, with these differences and findings.

- **Checks grew from an independent reviewer building bad films.** Three rounds found films that were visibly broken and still passed: swapped
  files, fonts without the needed letters, covered and overlapping words, waived black holes, unlisted song clips. Each reproduction is now a
  test (`src/film/gates.test.ts`, `src/film/measured.test.ts`, `tests/films/attacks.test.ts`).
- **Measured beats declared.** Drops, silences, visible words, stillness and file identity are read from the delivered file, because the
  timeline alone could not tell.
- **Ending sound (G7) and falling-in-place accents (G6) came from watching the examples**, not from the plan.
- **music2 0.4.0** is on npm without a GitHub release: its Release workflow (run 36724989784) built and was approved, the publish step failed,
  the package was published by hand the same day, and nobody created the tag. The workflow never creates one.
- **ffmpeg 9.1** broke slam and pop text and click ripples. Windows CI had failed on it since mid-December.

## Left open

- `cursor` on a media layer with a `window` is dropped silently, and ignores hand-set camera keys.
- Text inside captured footage is not measured; the phone stills are for a person.
- Stage layers have no circle or path node for authors.
- Neither example has a human sign-off.

Exact commands and results are in the pull request.
