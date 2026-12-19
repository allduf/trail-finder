# Video maker

Makes Trail Finder's tutorial and promo videos from one shot list, the same way every time, and checks
each video against alex's video rules before anyone watches it. alex describes the video in words; Claude
writes the shot list (`videos/<name>.json`) and runs:

    PY=<python with the voice tools> bash tools/video/make.sh tools/video/videos/<name>.json

| Step | File | What it does |
| --- | --- | --- |
| Film | `film.mjs` | Opens the live site at iPhone size in Playwright and takes one sharp still per step (stop-motion): every map tile is drawn before each picture, so nothing lags. Logs every tap, ring and line. |
| Voice | `voice.py` | Speaks each line with Chatterbox in the app's video voice (`VOICE_REF`, kept in the project files, not here). Makes up to 4 takes, listens back with Whisper and keeps the take that says every word. Unchanged lines are kept. |
| Footage | `clip.py` | Real camera footage, including 360 video exported from Insta360 Studio: cut, pointed where the shot list says (yaw, pitch, field of view, turning smoothly) and cropped to the phone shape. |
| Plan | `plan.py` | Times every picture, caption, ring and tap. Each line lasts as long as its voice: the picture holds on the line's `hold` mark while the voice finishes. A ring ends 0.1 s before the picture under it changes. Mixes voice and beat (`music.py`, made from scratch) to -14 LUFS. |
| Edit | `remotion/` | Remotion draws each frame: pictures, captions, rings, the finger and the end card, in the app's own Inter font. `npm run studio` in `remotion/` opens a preview with a timeline. |
| Check | `check.py` | Fails the video on: a shot with no voice, more than 2 s without voice, a voice line not said clearly, a ring still on while its picture changes, lag (frozen frame or jump), a soft frame, under 1080 wide or 60 fps, risky wording (`scripts/wording-check.mjs` reads the shot lists), or anything the filming couldn't find. |

Remotion and React here are tools for making videos only: they are never shipped in the app or loaded by the
website, so they come from npm with `remotion/package-lock.json` (pinned versions and hashes) instead of `vendor/`.

## Shot list

```jsonc
{
  "name": "adv-roads",
  "sport": "moto",                      // the sport the app opens in
  "you": [50.6865, -121.937],           // where the phone is (the location dot)
  "base": "sat",                        // optional map style (MTB videos are on Satellite)
  "clock": "2026-12-14T12:00:00-08:00", // the phone's clock, so daylight is the same in every take
  "storage": { "tf:motoStyle": "dirt" },// other saved settings
  "pronounce": { "Tyaughton": "Taw-tun" },
  "lines": [
    { "id": "roads", "say": "Under Roads, each planner says what it does.",
      "cap": "Roads", "sub": "A planner for every kind of ride", "fade": 0.4,
      "do": [ { "tap": "#tabbar [data-nav=moto]" }, { "sheet": "full" },
              { "ring": "#motoPane .mt-actions" }, { "mark": "hold" }, { "hold": 1 } ] },
    { "id": "fly", "say": "...", "frames": "/path/to/fly-over/frames" },
    { "id": "ride", "say": "...", "clip": { "file": "ride360.mp4", "from": 12, "to": 18, "v360": true,
      "look": [ { "at": 0, "yaw": 0, "pitch": -10, "fov": 100 }, { "at": 6, "yaw": 80, "pitch": -5, "fov": 80 } ] } }
  ],
  "end": { "say": "That's Adventure moto in Trail Finder.", "title": "Adventure moto", "sub": "...",
           "small": "Routes and times are estimates.", "sources": ["Routes: Valhalla, on OpenStreetMap roads."] }
}
```

Each line is one voice line with the pictures that go with it (`do`), so voice and picture can't drift apart.
Actions: `view` [lat, lon, zoom], `fit` [[s, w], [n, e]], `tap` selector (+ `text` pattern), `tapMap` [lat, lon],
`type` selector + `value`, `sheet` peek/half/full, `scrollTo` selector (+ `text`, `off`), `scroll` selector + `by`,
`ring` selector / `"you"` / [lat, lon] (what the voice names; + `until` a mark), `hold` seconds, `wait` selector +
`text` (off camera, e.g. a route being worked out), `mark` name (`hold` = where the picture waits for the voice),
`close` (open dialogs), `js` (anything else, off camera). Line options: `fade` (seconds of dissolve into it),
`rep` (2 = smooth, 1 = quicker), `caps` (seconds the caption shows), `vo_at`, `pad`.

iPhone app footage (native 3D, filmed in the iPhone simulator by the film workflow on a branch) goes through
`native.py` instead of `film.mjs` when the shot list has a `native` block: `{"film": log.json, "crop_top": 60,
"moves": [[mark, frames], ...]}`. The log is `{"F": [frame paths], "marks": {name: frame}, "taps": [{"f", "x", "y"}]}`
(points; a tap with no x is the middle of the screen), plus the scrolls it filmed, `"moves": [{"from", "to", "scroll": true}]`, shown one sharp picture per 1/60 s. A frame can be an in-between `{"a", "b", "t"}` of two files. Each line picks its frames by mark,
`"native": {"from", "to", "hold"}`, with `"rings": [{"at": mark, "rect": [x, y, w, h]}]` in points after the crop,
or `"native_frames": folder` for a fly-over shown one frame per 1/60 s. `crop_top` cuts the phone's top bar off.

Sites that refuse the cloud container (Open-Meteo answers 429 there): run `wx-fetch.mjs` on another machine (a GitHub
job) with the addresses the filming listed in `$WX_DIR/missing.txt`, then film with `WX_DIR` set: `film.mjs` answers
those addresses from the fetched files. When the shot list's clock is a past day, `wx-fetch.mjs` gives that day's real
recorded forecast in the shape the app asks for; a video filmed as a past day says on screen which day it shows (the
fishing video's hooks also replay that day's river flows and stocking).

Web 3D fly-overs: `fly` [[lat, lon], ...] (+ `alt` metres above sea level, default 3000; `pitch`, default 72; `sec`;
`fps`, default 30) flies the app's 3D map along the smoothed line at an even speed, the camera at that one height the
whole way (never following the ground) and level. Each frame waits until the map has drawn everything, at the full
phone sharpness (DSF 3, ground painted at 2048 px), and is read off the map itself (no buttons). The filming fails a
frame whose camera isn't at the height, tilt and level asked. `tools/video/videos/test-fly.json` is the test line
(6 s near Lillooet: about 4 min to film in the cloud container, 1.3 s a frame, mostly waiting for map tiles).

Native 3D fly-overs are filmed on the iPhone simulator (fixed height above sea level, alex 2026-12-15) and come
in as a `frames` folder. Answers made up for a video (simulated riders) go in `answers` and must be captioned as such.

Videos never merge into the app until alex has watched the exact file and said yes.

## Holding attention (research 2026-12-15)

What current short videos that hold people do, and how the maker follows it (`check.py` fails or flags the rest):
- **The first second is the payoff.** Open mid-action on the most striking picture (a fly-over, the finished
  route, real footage), never a logo or an intro; the voice starts in the first half second (checked).
- **Show first, explain after.** Each line shows the result happening, then says what it is.
- **Something new every 3 to 4 seconds.** A new picture, a tap with its zoom-in, a ring or a caption at least every
  4 s (checked), and a bigger change (fly-over, real footage) around the middle.
- **Works with the sound off.** Every line has a caption (checked); captions say the result, not the button.
- **Short lines.** One idea per voice line, under about 6 s (flagged).
- **A story, not a list.** A problem the rider or skier knows, then the app solving it (the ADV two-day trip).
- **A clear end.** The end card: Trail Finder, the sport, the site, and the small print in writing.
Sources: Terra Market Group's 2026 retention hooks, Komet Media's pacing guide, Vidico's app promo examples
(marketing blogs: the ideas agree, their numbers are unverified).
