# Table to chart

An 18-second film for the X feed, 1920x1080 at 30 fps: paste a table, get a chart. The page in it is real and ships here. Open
`site/index.html`, paste two tab-separated columns, and it draws the bars as SVG. It has no dependencies and makes no requests. The
library and its numbers are invented.

## Reproduce

Needs ffmpeg, Playwright's Chromium for the recording and [music2](https://github.com/lidge-ai/music2-gen) for the score.

```bash
cd "$(vid2 example new table-to-chart)"
vid2 capture web --serve site --steps page.steps.json --size 1600x726 --scale 3 --out page
vid2 film score
vid2 film check
vid2 film ship --render
```

The film is `out/film.mp4`. Look at `qa/film/contact.png` and the phone-size stills in `qa/film/phone` before you call it done.

## How it is built

| Shot | Bars | Picture | Sound |
|---|---|---|---|
| hook | 1 | The finished chart, a pointer crossing the bars | Keys and hats, no kick |
| table | 1 | The plain table, picked up with one click | Kick enters |
| paste | 1 | The empty box, then the pasted rows | Music stops for the last beat; one key sound |
| chart | 2 | The bars rise and hold; the pointer comes in to the tallest | Drop |
| close | 1 | The tallest bar and its number | Third chord |
| again | 2 | A second table replaces the first, then a cut to the chart, which redraws | Hit on the cut |
| end | 1 | The command to try it | Last chord decays to silence |

`film.json` holds the plan, and `BIBLE.md` is the same plan as a page to read. Every picture of the page comes from one recording at real
speed. The page waits 0.43 s after a paste before it draws, which is why the paste sits on the beat before the drop: at 120 bpm that beat
lasts 0.5 s. The pointer is drawn by a step in `page.steps.json` that follows the recorded mouse, because a browser recording has none. The same
step makes the text caret blink in the empty box and hides it after a paste, because the recording browser draws a still one.

## Make it yours

- **Another page:** replace `site/`, then rewrite `page.steps.json`. Keep the marks `sweep`, `paste-1` and `paste-2` on the moments that matter;
  the shots are cut from them.
- **Another framing:** the page is recorded at 3x, so the `camera` zoom in `timeline.json` can go to about 4 before it softens.
- **Other music:** edit `music/song.json`, then run `vid2 film score` and `vid2 film sync`.

Fonts: Archivo Narrow and DM Mono, SIL Open Font License 1.1 (`site/fonts/OFL.txt`).
