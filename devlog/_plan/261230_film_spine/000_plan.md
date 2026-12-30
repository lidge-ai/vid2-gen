# Film spine: a production path from idea to signed-off film

Date: 2026-12-30. Base: vid2-gen `main` 0119a5c, music2-gen `main` aba897a, maga `main` 8fb1d0e (reference only).
Class C3 with C4 parts (new public CLI, manifest schemas, song schema addition).

## Problem

vid2 can render, measure and review a film, and music2 can compose a measured song, but nothing joins an idea to a finished film.
The brief is a Markdown file nobody checks, beats are copied by hand into `timeline.beat`, licences are prose, and `vid2 qa` passes a
technically clean film that shows no result, hides its product for eight seconds or speeds up footage without saying so.

## What MAGA gets right, and its film counterpart

| MAGA | Film counterpart |
|---|---|
| `opengame.json`, `bible/`, `design/` | one manifest, `film.json`: brief, claims, shots, score, assets |
| `profiles/*.json` budgets per engine | `profiles/*.json` limits per delivery target |
| `route`, `choices`, `recipe` | `vid2 film route`, `choices`, `recipe` |
| `init --with-starter`, a draft until filled in | `vid2 film init`; placeholders fail the check |
| `lint` static gates, `verify --ship` runs the game | `vid2 film check` static gates, `vid2 film ship` measures the rendered file |
| licence firewall in asset and media manifests | Gate A over every timeline source |
| hash-bound evidence, human sign-off apart from PASS | `qa/ship.json` bound to SHA-256s, `vid2 film signoff` recorded separately |

## Decision: two packages, one manifest

vid2 is the front door and drives music2 as an external engine, the same way it already drives ffmpeg and ima2. No repository merge:

- Runtimes differ (Node 22 with zod; Bun 1.4.0 with no other dependency) and so do release workflows and test contracts.
- music2 ships 37 MB of sampled instruments that a silent film does not need.
- music2 has its own users (game loops, beats, DAW export) who need no video tool.
- The coupling is one small data file. A shared file format gives the join without a shared build.

Revisit if a change regularly needs edits in both repositories, or if a third tool starts reading the cue sheet.

## The join: cue sheet v1

`schema/cue-sheet.v1.json`, the same shape in both repositories. Bars and beats are one-based and authoritative; seconds are derived.
`bpm`, `offset` and `meter` make every sheet a valid timeline `beat.map`.

```text
film.json shots ── vid2 film plan ──▶ music/cues.plan.json ── music2 score ──▶ music/song.json (editable)
      ▲                                                                           │ music2 render
      │                                                                           ▼
      └──────────── vid2 film sync ◀── music/cues.json ◀── music2 cues ── media/score.wav
```

Film to song: tempo, bar count, one section per shot, drops, hits, risers, silences. Song to film: the same fields as really played,
so a longer hook or a moved drop in the song moves the cut.

## Wiring

| Layer | Files | Consumers |
|---|---|---|
| Contract | `src/score/cue-sheet.ts`, `schema/cue-sheet.v1.json`; music2 `src/cues/` | both CLIs |
| Domain | `src/film/` schema, targets, forms, plan, sync, gates, ship, signoff; `src/score/` music2 adapter, audio measurements | CLI |
| Surface | `vid2 film <choices\|route\|recipe\|init\|plan\|score\|sync\|check\|ship\|signoff>` | agents, people, examples |
| Guidance | `skills/vid2-film`, router, audio and direction skills, `structure/film.md`, README | agents |

Reused, not rebuilt: `runQa` for encode, loudness, black, freeze and contrast; `stageTextBoxes` for text geometry; `resolveTimeline` for
times; `src/examples` for sample films; `skill install` for installation. Replaced: the prose brief template points at `film.json`.

## Work phases

| Phase | Output | Proof |
|---|---|---|
| 1 | This plan, contract, music2 lane brief, research digest | independent plan audit |
| 2 | music2 `score`, `cues`, `song.cues` | music2 tests, unchanged golden renders |
| 3 | vid2 film core: schema, targets, plan, score, sync | unit tests, fake music2 |
| 4 | gates, ship, signoff | negative test per rule |
| 5 | two example films, 16:9 and 9:16 | ship check, native video review, comparison with plan |
| 6 | skills, structure docs, README, independent review, CI | green heads |

## Defaults chosen without asking

- Commands live under `vid2 film`; no existing command changes meaning.
- A shot is a whole number of bars. Faster cutting happens inside a shot with several scenes.
- Silence means the music really stops, reverb tails included. Sound effects may still play there.
- Limits come from official platform pages where they exist; the rest are marked as house rules in the profile.
- Versions stay as they are; changelogs gain an Unreleased section. Release order is music2 first, then vid2.
