---
name: status
description: Show where Trail Finder work stands - open pull requests, their phone check, a suggested merge order, the last website publish and how fresh the data files are.
allowed-tools: Bash(git status:*), Bash(git log:*), Bash(git fetch:*), Bash(git branch:*)
---

# /status

Read only: change nothing, merge nothing.

1. **Open pull requests** on allduf/trail-finder: number, title, age, and its "phone" check (passed, failed, running,
   or skipped because it only touches `data/`, `supabase/` or `.md`). Note any with a merge conflict:
   GitHub runs no checks on those until main is merged in.
2. **Needs something:** which pull requests wait on alex (a video to watch, a choice only alex can make), which change
   `ios-app/` or `android-app/` (new app build), and which skip the phone check (run "Phone test" on the branch).
3. **Merge line** as a numbered list, from each pull request's "merge line" status: whose turn it is, who waits, who
   steps aside and why. List ready ones whose auto-merge is still off.
4. **Website:** when the last "pages" publish ran on main and whether it passed.
5. **Data:** the date of the latest commit on the `site-data` branch, and any data workflow whose last run failed.
6. Keep it short and plain, one line per item.
