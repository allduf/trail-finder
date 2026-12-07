---
name: speed-rule
description: Use for every Trail Finder change (any feature, sport or device) to keep everything as fast as possible, never over 2 seconds.
---

# Trail Finder speed rule

alex (2026-11-30, again 2026-12-07): everything in the app must be as fast as possible. 2 seconds is the ceiling, not
the target. It covers everything already built and everything new: opening, sport switches, Layers and Key switches,
quick looks, cards, search, planning, saving, recording, offline maps and 3D, on the website, the iPhone (native 3D)
and Android.

## Before opening a pull request
1. List every action your change touches (open, tap, switch, toggle, save, record...).
2. Time each one on main and on your branch at phone size: Chromium 430x932 (the phone size of `scripts/speed-check.mjs`) with the processor slowed 4x
   (`scripts/speed-check.mjs` does this for opening, Hunting to MTB and Layers switches). For native 3D, time when
   the page sends the change to the phone's map (`TrailMap.update` / `TrailMap.layer`, the stand-in in
   `scripts/sport-switch-test.mjs`).
3. Over 2 s fails: fix it before the pull request. Slower than main is a regression: fix it, or say why in the
   pull request.
4. If a faster way exists at a fair cost (draw what's on screen first, defer, cache, cull off-screen, fetch ahead in a
   quiet moment, send to native at once instead of after a pause), use it even when you are already under 2 s.
5. Show the map and controls first; what needs the network fills in after, without blocking taps.
6. Add or extend a timed check for each action you touched, so it stays fast (`speed-check.mjs` "Switches").
7. Put a small table in the pull request text: action | main | this change | device.

## Never
- A script loaded without `defer`, a big JSON read at opening, or a forced layout inside a loop.
- The map waiting on a network call.
- A debounce that restarts on every change for something the person just tapped (it waits until everything stops):
  send the first change at once, then at most every few hundred ms.
- One device made fast and another left slow.
