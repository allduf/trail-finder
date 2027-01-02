# Rules for working on Trail Finder

Trail Finder is one app for all outdoor sports in Canada (mountain biking, skiing, hiking, fishing, hunting,
adventure moto and more). It is a plain HTML/JS web app (live at https://trailfinderapp.ca); the iPhone and Android
apps are Capacitor shells around it (`ios-app/`, `android-app/`). The owner is alex (GitHub: allduf).

These are alex's standing rules. Follow them in every session, every sport, every pull request.

## The 13 project rules (alex 2026-12-12)
Each is spelled out in its own section below.
1. Trail facts from other sources (club, resort, official, local) go on that trail in the app.
2. Wording is liability-safe, and routes describe terrain only: no travel advice.
3. Never the same information twice on one screen.
4. Every change reaches every device (website, iPhone with native 3D, Android) in the same round.
5. Under 2 seconds if possible, 2 seconds max, for everything (alex 2026-12-31).
6. Avalanche ratings exactly as Avalanche Canada gives them.
7. The same look and layout in every sport: line icons, no emoji, no debug text; a regrouping needs alex's OK. When a
   look changes (pins, icons, colours, cards), it changes everywhere at once: every sport, every region (Canada, Japan
   and any later one) and every layer, with a check so the old look can't come back. Pins never sit on top of each other.
8. Each sport's most used feature is one tap from the map.
9. Every condition shows its source and how old it is.
10. All French is Canadian French, and avalanche French is Avalanche Canada's own.
11. Every bug alex or a tester finds gets a test.
12. Never copy competitors: our own design, names, text and features.
13. Closed means closed: a spot or trail inside a closure, reserve or no-activity zone leads its card with the rule
    and its source, and never invites people to do the activity there.

## Ask when unsure
- If you are unsure what alex wants, or unsure whether an idea is good, ask alex one clear question with a
  recommended answer. Do not guess and build it in.
- Still research and fix trail data on your own: the asking is about unclear intent and design ideas.

## This repository is public
- Never commit secrets, API keys, key IDs, passwords, email addresses, or private business information.
- Never write the name of an unofficial (informal, unsanctioned) trail in plain text anywhere in the repo,
  including the changelog, French lines, commit messages and pull request text. Hand entries for those use
  hashed names (`nh`), and need no changelog line. `scripts/wording-check.mjs` fails when a file in git names one of them.
- Fonts come from the site itself (`vendor/fonts-5.3.0`), never Google Fonts, so opening a page sends nothing to Google.

## Do not go public
- Prepare for launch, but never do anything that makes the app officially public: no App Store or Google Play
  submit or release, no removing `noindex` from the website. Warn alex and wait for alex's go.
- Tester posts that alex puts up may carry the TestFlight and Google Play tester links (alex 2026-12-15).

## Wording must be liability-safe (every sport, every new feature)
- State facts, their source, and say "estimate" where it is one. Use "may", "can", "likely".
- Never promise safety, accuracy, access, legality, or conditions. Avoid "safe/safer/safest", "guaranteed",
  "open", "legal/allowed" as a promise, "no avalanche", "dry", or a green all-clear for the absence of a hazard.
- `terms.html` covers features in general, so a normal feature needs no terms edit. Route or tour planning waits
  on `tfRiskOk(kind)` and shows `tfRiskLine()` (`risk.js`). Change `terms.html` (English and French) and raise
  `TERMS_V` only for a new kind of risk: something paid, gear sales or rentals, guided trips, a new country, or
  data shared in a new way (that goes in `privacy.html`).
- `scripts/wording-check.mjs` runs in the phone test and fails on risky words. Mark a code-only word list with
  `// wording-ok`; do not use that to get past real wording.

## No travel advice
- Routes, tours and safety features describe terrain only (length, angle, aspect). Never tell people how to
  travel: no "one at a time", "don't stop", "move quickly", regroup spots, or "safer bet".

## Avalanche information must be exact
- Show only the danger rating Avalanche Canada gave, for that elevation band. Never raise or lower it by slope,
  aspect or anything else. Better to show nothing than a wrong level.
- Problem aspects are shown with diagonal stripes of a darker shade of the same colour (alex 2026-11-26), over the
  band's own colour. Do not reuse danger colours for other meanings.
- Any estimate we make (band heights, terrain class) is labelled as an estimate.
- When there is no forecast, routes can still draw from terrain only, with a warning that no forecast is
  included and why.

## No terrain traps, runouts, or "what is above you"
- Never show terrain traps, runout zones, or steep slopes above a route or spot, in any feature, card, layer,
  or video. The data is not accurate enough. Avalanche Canada's own wording may still name them.

## Weather is cross-checked
- Any weather, soil, snow or freeze value from a model forecast is checked against other models: use
  `wxcheck.js` (`tfWx.getChecked`), which shows the middle value of GEM, ECMWF and GFS with their range (in Japan, JMA's own model in place of GEM's global one).
  Say where values come from. Compare with Environment Canada where possible.

## Trail information from outside OpenStreetMap
- When you find trail facts from another source (resort or club maps, official data, trail reports, local
  sources), add them to that trail: grade, name, direction, description, anything useful. Hand-edited facts go
  in `data/trail-info.json` (short summaries in our own words, each linked to its source).
- Every description written from those sources (trail-info, slackcountry, ski areas, heli, ADV routes, huts, webcams,
  hike-in fishing spots) has its Canadian French in `data/fr/` (alex 2026-12-15), loaded only in French with its data
  file (`window.tfFrDesc` in `i18n.js`), never in `i18n-fr.js`. `node scripts/fr-desc.mjs` (phone test) fails on one
  with no French; `todo` and `add` write them.

## Each sport has its own features
- Every sport mode gets features and wording made for that sport. Nothing MTB-only shows in skiing, hunting,
  fishing or the others. When touching a shared piece (header, menus, alerts, cards), check every sport.

## Mountain biking specifics
- Suggested loops start and end at a public parking lot near their trails, and never use bike park
  (lift-access) trails.
- Loam: Open-Meteo soil moisture; the middle "Damp" range is prime loam.

## Keep the app professional (alex 2026-11-25)
- Every change, on every device, must look and read polished: consistent wording, capitals, spacing, icons and
  colours; clean empty, loading and error states; no typos.
- Nothing meant for us shows to users or testers: no debug, test or placeholder text, no dev-only labels, no raw
  error codes or `undefined`/`NaN`/`null` in the interface.
- One look everywhere (alex 2026-12-12: "make sure when we change things like that that it change it everywhere"):
  a change of look (pins, icons, colours, cards) reaches every sport, every region (Canada, Japan, later ones) and
  every layer in the same pull request, on the flat map, the web 3D map and native 3D, with a test that fails if the
  old look shows anywhere (Japan Skiing 3D still had plain coloured dots after every other pin became a `tfPin`).
  Every point people can tap on the map is the app's pin (`window.tfPinDot`), never a plain round dot:
  `scripts/pins-check.mjs` (run with the wording check) fails on one; a real exception (a line's end, a trail's own
  marker) says why on its line with `// pins-ok`.
- Pins never sit on top of each other, and every pin is easy to see and tap (alex 2026-12-13, Brandywine snowmobile pin:
  "hard to see it from far", "When only two icons at almost same location put it side by side if their is more you can
  separate them when we zoom closer. Make sure it is the same in all sports"): every map pin is at least 28 px (alex 2026-12-13: "Icon is not visible enough"), with a dark ring round its white edge so it reads on snow and dark forest alike, and a
  40 px tap area; two pins that would touch sit side by side, three or more show as one pin with their count that zooms
  in when tapped (or opens them in a ring when they share one spot), on the flat map, the web 3D map and native 3D, in
  every sport and region (`pin-spread.js`, which `map3d.js` and `native-pins.js` use). A new kind of pin uses the app's
  pin look (`tfPin`, `tfPinDot`) or adds its class to `PIN` in `pin-spread.js`. The phone test's pins check
  (`scripts/pins-overlap-check.mjs`, after every phone and computer step) fails on two pins covering each other or a pin
  under 28 px. A tap on a pin always shows its card in view: on a phone, bring the sheet up to it (Skiing's
  `cardInView`), never open it under the sheet left down.
- Keep it organized: menus, panels, settings and buttons grouped the same way in every sport and on every device, with
  no clutter or duplicate controls. A regrouping is a taste call: show alex before and after screenshots and ask first.
- Check every changed screen at phone size before calling it done (see "Phone first").

## Never the same information twice on one screen (alex 2026-12-12)
- Never show the same information twice at the same time on one screen: every sport, every panel, card, sheet,
  Layers and Key, on the website, iPhone (including native 3D) and Android, now and in every future feature (alex saw
  Skiing's avalanche ratings in a small box and again in the full Avalanche card).
- Keep the one place that fits best and take the other out. Taking out or moving a section is a regrouping: show alex
  before and after screenshots and ask first. A plain duplicate (the same line printed twice) is fixed directly.
- The phone test's "twice on screen" check (`scripts/doubles-check.mjs`, run after every phone and computer step)
  fails when a block of text shows twice at once. Mark a real exception with `data-same-ok`; never use it to get a
  double through.

## Each sport's most used feature is one tap from the map (alex 2026-12-12)
- In every sport, on every device, the feature people use most in that sport opens with one tap from the map.
  Moving a feature to get there is a regrouping: ask alex first with before and after screenshots.

## Every condition shows its source and when it was updated (alex 2026-12-12)
- Every condition (weather, snow, avalanche, soil and loam, roads, fires, closures, lift and trail status, water,
  smoke...) says where it comes from and when it was last updated (or when the forecast was issued), next to the value.

## Phone first
- Every feature is designed and tested at iPhone size first. Check it at phone size before calling it done.
- No emoji in the interface: use the line icons (`line-icons.js`).

## Every change reaches every device
- Every change must reach every device: the website, the iPhone app (including native 3D) and the Android app.
  The end goal is every web feature working the same on phones, in native 3D, as smooth as possible.
- Before opening a pull request, decide where the change runs (web only, iPhone native, Android native, or several)
  and list it in the pull request text: Website / iPhone / Android = included, needs a build, or not needed (and why).
- A web-only change reaches the apps with the next website publish: no app build is needed.
- A change to native code (`ios-app/`, `android-app/`, plugins, push, deep links, native 3D) starts a new iPhone
  build ("iPhone app" workflow) and a new Android build ("Android app" workflow) in the same round, so both apps get
  it together. Tell alex before opening the pull request, then tell alex both build numbers.
- Every iPhone fix also goes to Android in the same round (alex 2026-11-21: "everything you fix on iphone version
  need to be fix on android version too").
- New native 3D features follow the split from PR #847: one `NativeXxx.swift` file (a `NativeLayer`, one line in
  `NativeLayers.all`, alphabetical) and one `native-xxx.js` page side (`window.tfNative.addLayer`, guarded). Until a
  layer is drawn natively, add it to `webOnly()` in `native-map.js` so turning it on opens the full web 3D and nothing
  goes missing (on older iPhone builds and Android only: see the next rule).
- An iPhone build that draws every 3D feature natively (build 150 and later) never shows the web 3D map, after any
  update (alex 2026-11-21: "I don't want that to happen again"). The 3D button, a tilt, a tour, a route or another
  script asking for 3D all open native 3D; if it can't open, the flat map stays with a note. Never add a key to `FULL`
  in `native-map.js` (builds already on phones would lack it and go back to the web 3D map), and never take one out of
  `NativeLayers.all`. A new native feature shows from the build that has it.
- Android testers get native 3D only from Android build 293 (alex 2026-12-07, after real phones in Firebase Test Lab
  passed every sport): `ANDROID_FULL` in `native-map.js`. Older Android builds keep the web 3D map. Never raise
  `ANDROID_FULL` (builds already on phones would go back to the web 3D map); the phone test checks it.
- Skiing always opens on the Winter map (alex 2026-11-21: "winter should always be by default in skiing"): the flat
  map, the web 3D map and native 3D, on the website, iPhone and Android, whatever style was picked there before. A
  style picked in Skiing lasts until another sport is picked or the app is closed (in 3D, Satellite and Sat + names
  show Winter, as Skiing's 3D always has; Satellite tapped in Layers while native 3D is open shows Satellite there).
- The phone test's "App builds" checks (`scripts/phone-test.mjs`) fail if either rule above breaks. Keep them passing.
- Native 3D must work with Low Power Mode (iPhone) and Battery Saver (Android) on (alex 2026-11-27, after alex's iPhone
  showed a black 3D map in every sport). A native map that draws nothing goes back to the page's own flat map with a
  note, never a black screen and never the web 3D map. Two guards: the phone test's "App builds" checks it in every
  sport, and the "Low power 3D" workflow (`.github/workflows/low-power.yml`, `scripts/side-by-side/low-power.mjs`) opens
  native 3D in every sport on an iPhone simulator and an Android simulator with power saving on, and fails on a black
  map or a missing fallback. It runs on pull requests touching the apps or `native-map.js`, on main, and weekly: wait
  for it to pass before merging those (not a required check on main, but the merge line waits for it).
  Its test switches (`TF_TEST_LOW_POWER`, `TF_TEST_NO_DRAW`, `tf_test_nodraw`) stay in simulator and debug builds only.
- The "Signal test" workflow (`.github/workflows/signal.yml`, `scripts/side-by-side/signal.mjs`, alex 2026-12-01) opens the
  app cold in Skiing on every kind of connection a tester can be on (Wi-Fi, 5G, LTE, roaming, 3G, weak, very slow,
  dropping, Wi-Fi to cell, Wi-Fi with no internet, no service), with and without power saving, on both simulators, and
  fails on a black map, a blank map shown as the phone's map, a crash or the web 3D map. Same rules as "Low power 3D".
- Real hardware (alex 2026-12-10: "Test on hardware like yours and your users'", iPhone first): the "Real iPhone"
  workflow (`.github/workflows/real-iphone.yml`, `ios-test/`) runs native 3D in every sport on a real iPhone in Firebase
  Test Lab (free plan, 5 real-device runs a day shared with "Real phones (Android)"): every night, after each iPhone build
  and by hand, signed with an Apple Development certificate made for each run and removed after (`ios-test/apple-sign.mjs`). The computer check's speed step turns MTB, Adventure moto and Skiing 3D at laptop size and fails on a new
  wait on the graphics card (what lags on laptops' built-in graphics). Paid Android real-device testing waits for alex's
  go once the iPhone is right.
- Native 3D must never be slower than the build before (`/check-lag`), draws nothing while switched off, and shows
  avalanche only exactly as Avalanche Canada gives it.
- Never leave a feature on one device only without telling alex and writing down the plan to bring it to the others.

## Under 2 seconds if possible, 2 seconds max (alex 2026-11-30, 2026-12-07, 2026-12-31)
- Everything in the app, already built and new, takes under 2 seconds if possible and 2 seconds at most: opening,
  sport switches, Layers and Key switches, quick looks, cards, search, planning, saving, recording, offline maps and
  3D, on the website, iPhone (native 3D) and Android. If it can be quicker than 2 s, make it quicker.
- The usable map shows first; what needs the network fills in after without blocking taps.
- Follow the `speed-rule` skill (`.claude/skills/speed-rule/`): time each action a change touches on main and the
  branch, add a timed check, and put the times in the pull request text. The "computer" check's
  `scripts/speed-check.mjs` fails a change that makes opening, Hunting to MTB or a Layers switch slower than main or
  over 2 s.

## French is Canadian French (alex 2026-11-29)
- All French in the app is Canadian (Québec, OQLF) French, never France French. Avalanche wording in French is
  Avalanche Canada's own French wording.

## Never copy competitors (alex 2026-12-10)
- Our own design, names, text and features, built our own way. Notes on other apps are for learning only.

## Closed means closed (alex 2026-12-01)
- A spot or trail inside a closure, reserve or no-activity zone leads its card with the rule and its source, and
  never invites people to do the activity there, in every sport.

## Never mention Trailforks
- Do not name Trailforks anywhere in the app.

## Libraries
- New libraries are copied into `vendor/` (never loaded from a CDN) with their package, version and sha256
  added to `vendor/SOURCES.md`.
- One exception (alex 2026-11-21): Cloudflare Turnstile (the person check at sign-in) loads from
  challenges.cloudflare.com, because Cloudflare serves it only from there. It is noted in `vendor/SOURCES.md`.

## Every user-facing change
1. Never set a version number by hand. Script tags in `index.html`, `ride.html`, `usage.html` and `sw.js` say
   `?v=__V__` and `VERSION = "tf-__V__"`; the website publish (`scripts/stamp.mjs`) fills in each file's own tag from
   its contents (so phones download only changed files, alex 2026-11-30) and the site's number. A script loaded later
   by another script takes its tag from `window.tfVer`. The phone test fails on a hand-set number. Leave separate
   tags (such as `winter-hd.js?v=` inside `map3d.js`) alone.
2. What's new: add a new file `data/changelog.d/<short-name>.json` with `{"date": "YYYY-MM-DD", "text": "..."}`
   (one short, plain line). Do not edit `data/changelog.json`: the publish builds it.
3. French for every new text, including the What's new line: add a new `scripts/i18n/fr-<short-name>.txt`
   (`English ||| French`, one per line). `i18n-fr.js` is generated and not in git; run
   `node scripts/i18n/build.mjs` locally to try it.
   A text with a number or a name in it needs a pattern: add a new `scripts/i18n/rules.d/<short-name>.js` (one
   `R.push([pattern, French]);` per line) instead of editing `rules.js`. An English word that needs two French words
   depending on where it sits (the weather's "Clear" and the Clear button) goes in `AMB` in `rules.js`.
4. Guard calls into other scripts' new functions (`window.x && window.x.fn ? ... : null`) so a stale cached
   script cannot break the page.
5. Run `node scripts/wording-check.mjs` before pushing.

## Every bug alex finds gets a test (alex 2026-12-01)
- A bug that reached alex (or a tester) means a test was missing. The pull request that fixes it also adds a test that
  would have caught it: a step or check in the test that fits (`phone-test.mjs`, `sport-switch-test.mjs`,
  `conditions-test.mjs`, `soak-test.mjs`, a workflow), with a comment saying what alex saw and when.
- Check that the new test fails without the fix and passes with it, and say so in the pull request text.
- If no automatic test can catch it (a real phone only, a taste call), say why in the pull request text instead.

## Clean-up that never waits for alex (alex 2026-12-29)
A command that deletes files or throws changes away can stop and wait until alex presses Allow. So leave nothing to clean:
- Scratch work goes outside the repository, in a new folder from `mktemp -d`: screenshots, logs, trial scripts, copies of
  main (`git worktree add --detach "$(mktemp -d)/main" origin/main`). Leave it there: a cloud session's machine is thrown away after.
- Tests that change files in `data/` (`scripts/site-data.sh get`, `stamp.mjs`, `trim-site.mjs`) run in such a copy, not
  on your branch, so nothing has to be put back.
- Commit by naming the files (`git add path/one path/two`), never `git add -A` or `git add .`: leftovers then stay out by
  themselves.
- Never put a delete or an undo (`rm`, `git worktree remove`, `git checkout -- <file>`, `git restore`, `git reset --hard`,
  `git clean`, `git stash drop`) in the same command as a commit, a push or a test. If one is really needed, it is its
  own command, on files you made, named one by one.
- If a clean-up is stopped, leave the files and go on with the work; say so only if it matters. Don't look for another
  way to delete them, and never loosen `.claude/settings.json` for it. Anything risky still asks alex.

## Pull requests and merging
- Checks required on main: "phone" (`.github/workflows/phone-test.yml`: wording check, then every sport
  at iPhone size), "computer" and "merge line" (whose turn it is, see below).
- "computer" (same workflow, `PART=computer`) tests the website at computer size: turning Skiing's 3D map
  with the mouse, then speed and memory against main (`scripts/speed-check.mjs`: opening, 3D turning, Skiing 3D
  memory; alex 2026-12-01). The website test ("computer (website, ...)") and the speed check
  ("computer (speed, ...)") run side by side, and "computer" passes only when both did (alex 2026-12-10: faster checks).
- The long tests run in parts, each on its own machine (alex 2026-12-30: about 12 min instead of an hour): "phone (1 of 8)"
  and so on, and "phone" passes only when every part did. `scripts/ci/parts.mjs` says what runs where. A new check goes
  inside one of the `mine("...")` groups at the end of `phone-test.mjs`; a new group needs no entry (it runs in part 1).
  "switch" runs in four parts side by side the same way. While another change has its
  turn in the merge line, all the ones that don't (unless `urgent`) share one queue of 10 machines (job "room"): theirs can take
  hours, and are run again on their turn. So don't wait for them to get in line, and don't push small extras once in line. Never let a gate job pass on a part that was skipped,
  cancelled or failed (only the speed check is skipped on main, where there is nothing to compare with; in the shorter test
  the parts run and pass, and only their browser steps are skipped).
- Every new test is quick or split (alex 2026-12-30: "Every new test that we're gonna build in the future will need to be
  optimized in one or split in many machines"). Under 20 min on its machine, set-up not counted; the "phone" check
  warns over 20 and fails over 30. In this order: make it quick (wait for the thing itself, not a fixed time; share one
  opened page between steps; data played by the test, not the network), check that no other test does the same already,
  then split it with a matrix and a gate job (`scripts/ci/parts.mjs`). GitHub gives us 40 machines at once (Pro, alex 2027-01-01) and 5 Macs, so
  no more parts than needed. Never faster by dropping or loosening a check. Put a new test's minutes in the pull request text.
- Shorter test (alex 2027-01-02, "Ok" to it for updates that don't touch the app): `scripts/ci/test-plan.mjs` looks at the
  files a pull request changes, and each job of `phone-test.yml` asks it before its browser steps. Files that can't reach
  the app (notes, `.claude/`, workflows, the line's scripts, `ios-test/`) skip the long tests; a test's own script runs that
  test only; the legal and help pages run the phone and computer tests. Any doubt means the full test: the app's pages and
  scripts, `data/`, `vendor/`, the French, the native apps, `supabase/`, `phone-test.yml`, the scripts that build the website
  and any file it doesn't know always get every test. The checks that need no browser (wording, pins, French, parts) always
  run, and "phone" and "computer" still report on every pull request. `node scripts/ci/test-plan.mjs --why <files>` says what
  would run. Never add a file to its `QUIET` list to get a pull request through faster.
- Test machines take the browser and its system files from a copy saved on main each week ("Test browser",
  `.github/workflows/test-browser.yml`, `scripts/ci/test-browser.sh`): a new test job installs its browser with that script.
- "Screens" (`.github/workflows/visual-check.yml`, `scripts/visual-check.mjs`, alex 2026-12-10) takes the same screens on
  main and on the pull request in every sport, at iPhone and computer size (fixed data and clock, no map pictures), and
  comments the before | after | difference pictures of any screen that changed. Required since 2026-12-30 (alex's pick):
  a screen that changed fails it until the pull request has the label `screens-ok`. Look at every picture: if each change
  is meant, add the label (the check runs again and passes); if one isn't, fix the code. Never "fix" a Screens failure by
  undoing a change the pull request means to make: the hourly auto-fix task never takes a Screens failure, it is the owning thread's call.
- Every pull request merges on its own once it is ready and its checks pass (alex, 2026-11-20: "i want all of them
  merge when they are ready"), one at a time, through the merge line (alex 2026-12-29, `.github/workflows/merge-line.yml`,
  `scripts/ci/merge-line.mjs`). When yours is ready and its code review is done, write its result and the reviewed commit on
  a line of its text ("Code review: 2 found, both fixed (at 1a2b3c4)") and turn on auto-merge: that puts it in line.
  Its "merge line" check says where it stands. The line takes main in, waits for green checks and lets it merge; the next one starts by itself. Tell alex after it goes live.
  This never covers going public (see "Do not go public").
  - Turn auto-merge on only when nothing is left to do, and off again if you go back to work on it. New code pushed after
    the review keeps it out until it is reviewed too and the line names the new commit. Don't merge main in while
    you wait: the line does it on your turn. If you had to, by hand, look the merge over and update the line's commit.
  - A failed check (or one failed part of "Phone test"): it steps aside for the next one, and is back in line once it is green. If main broke it and main is
    fixed since, merge main in.
  - GitHub had no Mac free for an iPhone test (cancelled after 15 minutes, nothing ran): the line asks again every half
    hour, up to 12 tries in all, so no thread restarts it. A test that ran and failed is never run again by the line.
  - A test job that left the shared queue and got no machine for over an hour (GitHub lost it, and it holds that part of
    the queue for every waiting change): the line stops that run and starts its unfinished parts again, on any change in line (only stopped when a part had failed).
  - Label `hold` keeps one out (waiting for alex, or for a written permission). Only what it waits for takes it off.
  - A change under `videos/` gets in only with the label `video-ok`, put on after alex watched the video and said yes.
  - No commit message says "skip ci" in brackets: the squash merge copies it, and then neither the website publish nor the
    app builds start (PR 1543).
  - Label `urgent` goes first: only for something broken live. Never set a "merge line" status by hand.
- Fewer, bigger updates (alex 2027-01-02: "we should try to make few bigger fixes rather than many small one"): every update
  takes a whole turn of tests, however small. Before you open a pull request, look at the open ones:
  - Fixes for the same sport or area go in one pull request. If yours is still far from its turn, add the new fix to it instead of
    opening another: finish and review it first, then push and name the new commit in the code review line. Auto-merge stays
    on, so it keeps its place (turning it off and on sends it to the back).
    Another thread's: ask that thread, never push to its branch.
  - 3D, avalanche and alarms each stay in their own pull request. A crash, a wrong closure or another safety fix goes alone
    and first: don't hold it back to fill an update.
  - Small enough for one proper code review: about 500 changed lines, more only when most are data or French. Past that, open the next one.
- Before a pull request merges on its own, its thread runs an independent code review (`/code-review`) and fixes
  what it finds.
- Every pull request runs the phone check, also one that only touches `data/`, `supabase/` or `.md` files: main requires
  it, and a run started by hand does not count for the merge (PR 1249). One that can't touch the app gets the shorter test (above).
- Changes under `ios-app/` or `android-app/` need new iPhone and Android builds: start both after merging and tell
  alex the build numbers.
- The "Fix PR conflicts" workflow (`.github/workflows/pr-fix.yml`) merges main into open pull requests, and moves
  older ones over to `__V__`, `changelog.d` and French files. Pull before pushing to a pull request branch.
- If a phone check was cancelled after a merge update, run it again.
- Failed checks fix themselves when the cause is a hiccup (alex 2026-11-27): "Auto re-run" (`.github/workflows/auto-retry.yml`,
  `scripts/ci/auto-retry.mjs`) re-runs a failed check once when its log shows a server or runner hiccup (429, 502/503/504,
  dropped connection, simulator that didn't start), and writes a grey "Auto re-run: <check>" line on the pull request. Its
  "Real failure: not re-run" means the failure is yours: the thread that owns the pull request fixes it, without waiting for alex.
  Never add a test failure or a wording or avalanche check to its hiccup list to get a pull request through.
- Real failures are fixed by AI too (alex 2026-11-27 "yes", uses Claude usage): an hourly scheduled Claude task looks for pull
  requests on `claude/` branches with a real failure over 60 min old that their thread hasn't fixed, fixes one per hour and
  pushes an "Auto-fix: <check>: <cause>" commit (at most 2 per pull request). It never loosens a test, wording or avalanche
  check, never merges, and never comments or emails. Label a pull request `no-auto-fix` to keep it out.
- At most 3 heavy test runs at once (app builds and simulator tests): each heavy job `needs: slot`, a small job that runs
  `scripts/ci/heavy-slot.sh`. A new workflow with a simulator or an app build gets the same slot job, and its name goes in
  `HEAVY` there and in the `workflows:` list of `auto-retry.yml` (not the Test Lab ones, "Real phones (Android)" and "Real iPhone": a re-run uses another of the day's free real-device runs).

## Where things are
- Data files built by workflows live on the `site-data` branch, not main: see `README.md`.
  `bash scripts/site-data.sh get` puts them into `data/`.
- The publish trims comments and spaces from the site's own scripts (`scripts/trim-site.mjs`, alex 2026-11-26); line
  numbers stay the same, and the phone test runs on the trimmed copy. Never rely on comments or spacing at run time.
- Phone test: `node scripts/phone-test.mjs` (with the screen layout check `scripts/layout-check.mjs`, Card rules and
  MTB Loops). Moto loops against the real route server: `node scripts/moto-loop-check.mjs` ("Loop check", weekly).
  Wording check: `node scripts/wording-check.mjs`.
  French build: `node scripts/i18n/build.mjs`.
- Claude Code setup in `.claude/` (see `.claude/README.md`): commands `/ship`, `/add-trail-info`, `/status`,
  `/check-lag`, `/screens`; rule skills; read-only helper agents; a hook that runs the wording and version checks
  after every edit of an app `.js` or `.html` file. Keep the skills in step with this file.
