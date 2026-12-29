---
name: ship
description: Check a finished Trail Finder change against the shipping rules, open its pull request, and let it merge once reviewed and green.
disable-model-invocation: true
argument-hint: "[short name of the change]"
allowed-tools: Bash(node scripts/wording-check.mjs), Bash(node scripts/stamp.mjs --check), Bash(node scripts/i18n/build.mjs), Bash(git status:*), Bash(git diff:*), Bash(git log:*)
---

# /ship

Change: $ARGUMENTS

Follow these steps in order. Stop and tell alex at the first one that fails.

1. **Branch.** You are not on main. Pull main into the branch first (`git pull origin main`).
2. **Look at the diff** (`git diff origin/main...`). List what users will see change, sport by sport.
3. **Versions.** No hand-set `?v=` number or `tf-` number: `node scripts/stamp.mjs --check`.
4. **What's new.** A user-facing change has a new `data/changelog.d/<short-name>.json` (`{"date", "text"}`, one short
   plain line). `data/changelog.json` is not edited.
5. **French.** Every new text, including the What's new line, is in a new `scripts/i18n/fr-<short-name>.txt`.
   Run `node scripts/i18n/build.mjs` and check that it ends without an error.
6. **Wording.** `node scripts/wording-check.mjs` passes. Then have the `chantal` agent (the wording checker) read the diff for what
   a word list can't catch (travel advice, avalanche levels, terrain traps, promises in other words).
7. **Every sport.** If a shared piece changed (header, menus, alerts, cards, map), have the `rachide` agent (the sport checker) check
   it in every sport.
8. **Public repo.** No secrets, keys, key IDs, emails, private business details, or unofficial trail names in the diff,
   commit messages or pull request text.
9. **Screenshots.** For a visible change, before and after at iPhone size (`phone-screenshots`), looked at by the
   `victor` agent (the screen checker).
10. **Bug test.** A fix for a bug alex or a tester found adds a test that would have caught it, and fails without the
    fix (CLAUDE.md "Every bug alex finds gets a test"). If no automatic test can, the pull request says why.
11. **Phone test.** Run `node scripts/phone-test.mjs` if a browser is available (in a cloud container:
    `BROWSER=chromium`). Otherwise say it will run as the "phone" check.
12. **Open the pull request** with what changed, why, the screenshots, and which sports it touches. Say if it changes
    `ios-app/` or `android-app/` (needs a new app build).
13. **Review and merge.** Run `/code-review` and fix what it finds. If the change touches `supabase/`, accounts or
    sign-in, live location, or anything else that reads or saves people's data, also run `/security-review` and fix what
    it finds (alex 2026-12-28). Write the result and the reviewed commit in the pull request text
    ("Code review: 2 found, both fixed (at 1a2b3c4)") and turn on auto-merge:
    that puts it in the merge line, which merges ready pull requests one at a time (CLAUDE.md "Pull requests and
    merging"). For `ios-app/`, `android-app/` or `native-map.js` the line also waits for "Low power 3D" and "Signal test".
    A video gets the label `video-ok` only after alex has watched and approved it. Tell alex after the change goes live.
14. **Clean-up.** Leave scratch files outside the repository; no deletes or undos next to a commit or push (CLAUDE.md
    "Clean-up that never waits for alex").
