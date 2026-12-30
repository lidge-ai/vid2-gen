# film.json

`vid2 film schema` prints the full schema. The parts that need thought:

```json
{ "id": "payoff", "role": "payoff", "bars": 3, "section": "hook",
  "purpose": "The chart draws itself from the pasted rows and holds.",
  "shows": ["result"], "caption": "The chart draws itself",
  "endState": "Twelve labelled bars and the highest one marked",
  "truth": { "kind": "capture" },
  "cues": [{ "id": "lift", "kind": "riser", "bar": 1 }, { "id": "reveal", "kind": "drop", "bar": 1 }],
  "silences": [] }
```

- `role`: `hook`, `setup`, `proof`, `payoff`, `endcard`. `shows`: what a viewer can recognise: `claim`, `product`, `result`, `problem`, `brand`.
- `bars` are whole. `cues` and `silences` count bars inside the shot, from 1. A riser ends at its position, so it sits in the shot it leads into.
- `section` tells music2 how full the music is: `intro` and `outro` sparse, `build` rising, `hook` and `groove` full, `breakdown` thin.
- `caption` must appear on screen in the shot, word for word. If the picture is enough, write `captionless` with the reason instead.
- `truth.kind`: `capture` (recorded from the running product), `live` (camera), `graphic` (type and drawings), `recreated` (its interface rebuilt), `simulated` (behaviour that did not happen like this), `generated` (made by an AI model). The last three, and any `speed` above 1, need a `label` that is on screen.
- `scenes` lists timeline scenes when a shot has more than one.
- `assets[].origin`: `own` and `music2` use licence `own`; `licensed` and `commissioned` need `url` or `terms`; `public` needs an SPDX licence and `url`, plus `credit` for CC BY; `ai-generated` needs `generator` and `terms`. Paths may also be `generated:<sourceId>` or `user:<instrument>`. Add `sha256` for files you got from someone else.
- `score.engine`: `music2`, `file` (your own track with a cue sheet you keep true) or `none` with a reason.
