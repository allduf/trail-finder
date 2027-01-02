---
name: ship-change
description: Use when making any user-facing change to the Trail Finder app and opening its pull request.
---

# Ship a Trail Finder change

1. Pull main first. Work on your own branch.
2. Make the change phone-first (iPhone size, 430x932). Each sport keeps its own features; nothing MTB-only in other
   sports (see `new-sport-feature`). Every change reaches every device: website, iPhone (incl. native 3D) and
   Android (see `all-devices`).
3. Wording is liability-safe: never promise safety, accuracy, access, legality or conditions. State facts and their
   source, and say "estimate" where it is one. No travel advice, no terrain traps, runouts or "what is above you".
   No emoji in the interface (line icons in `line-icons.js`). Never mention Trailforks.
   Never the same information twice on one screen (the phone test's "twice on screen" check); every condition shows
   its source and how old it is; a change of look reaches every sport, region and layer at once.
   Keep it professional and organized: consistent wording, capitals, icons and colours; no debug, test or placeholder
   text; clean empty, loading and error states; controls grouped the same way in every sport. Ask alex before any
   regrouping or change of look (before and after screenshots).
4. Versions are automatic: leave `?v=__V__` and `VERSION = "tf-__V__"` as they are. `node scripts/stamp.mjs --check`
   fails on a hand-set number. Leave separate tags (such as `winter-hd.js?v=` in `map3d.js`) alone.
5. What's new: a new file `data/changelog.d/<short-name>.json` with `{"date": "YYYY-MM-DD", "text": "..."}`, one short
   plain line. Never edit `data/changelog.json`.
6. French for every new text, including the What's new line: a new `scripts/i18n/fr-<short-name>.txt`
   (`English ||| French`, one per line). Try it with `node scripts/i18n/build.mjs` (`i18n-fr.js` is not in git).
7. Guard calls into other scripts' new functions (`window.x && window.x.fn ? ... : null`).
8. New libraries go in `vendor/` with package, version and sha256 in `vendor/SOURCES.md`. Never a CDN (one exception: Cloudflare Turnstile, see `vendor/SOURCES.md`).
9. A bug fix for something alex or a tester found adds a test that would have caught it, checked to fail without
   the fix (CLAUDE.md "Every bug alex finds gets a test"). If no automatic test can, say why in the pull request.
10. Speed (`speed-rule`): time every action the change touches on main and the branch at phone size; nothing over
   2 s, nothing slower than main, and a timed check for it. Put the times in the pull request text.
11. Run `node scripts/wording-check.mjs` and `node scripts/stamp.mjs --check`. Take before and after screenshots
    (`phone-screenshots`), and have the `victor` agent (the screen checker) look at the after ones.
12. Look at the open pull requests first: a fix for a sport or area that already has one far from its turn goes in that one
    (CLAUDE.md "Fewer, bigger updates"; 3D, avalanche, alarms and safety fixes stay apart). Open the pull request. The required checks are "phone" and "computer". It merges on its own once ready and checks pass, one
    auto-merge at a time, after an independent code review (`/code-review`) with its findings fixed. A change that
    touches `supabase/`, accounts or sign-in, live location, or anything else that reads or saves people's data also
    gets `/security-review`, with its findings fixed (alex 2026-12-28). Tell alex after it goes live. Pull before pushing (the "Fix PR conflicts" workflow merges
    main into open pull requests). Every pull request runs "phone", data-only ones too. Changes under `ios-app/` or `android-app/`: tell alex before opening the
    pull request, start the iPhone and Android builds together after merging, and tell alex both build numbers.
    Merging: once the review is done, write its result and the reviewed commit in the pull request text ("Code
    review: 2 found, both fixed (at 1a2b3c4)", on one line) and turn on auto-merge. That puts it in the merge line, which takes main in, waits for green checks (for the apps also "Low power
    3D" and "Signal test") and merges one at a time. Label `hold` keeps one out; a video needs `video-ok` after alex's yes.
    Clean-up: scratch files stay outside the repository, and no deletes or undos next to a commit or push (CLAUDE.md
    "Clean-up that never waits for alex").
13. Never do anything that makes the app officially public (store submit or release, removing `noindex`).
