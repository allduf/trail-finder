---
name: phone-screenshots
description: Use before opening any Trail Finder pull request that changes what users see, to capture before and after screenshots at iPhone size.
---

# Before and after screenshots at iPhone size

1. Serve the app locally from main (before) and from the branch (after), each on its own port.
   Run `bash scripts/site-data.sh get` first so the data files are there.
2. Use a headless browser at iPhone 15 Pro Max size: 430x932, device scale 3, touch on, iPhone user agent.
3. Open the exact screen the change touches: same sport, same place, same zoom and layers. Wait for the map tiles and
   data to finish loading.
4. Take one before and one after shot of each changed screen. Add a French shot if the change has new text. A card or
   sheet longer than the screen gets a shot as it opens, then one per screenful to its end, with its details open.
5. Check each shot: nothing cut off, no overlap, readable text, no emoji in the interface, liability-safe wording.
   Then have the `victor` agent (the screen checker) look at the after shots, once per change: give it the paths in order and the
   name of the screen, not what you expect it to find. Fix what it finds, or say in the pull request why not (moving or
   taking out a section, or changing a look: ask alex first). Skip it when no screen changed. When alex sends a
   screenshot or a recording, give it to the same agent (a recording goes through `scripts/recording-frames.mjs`).
6. Name the files `1-before-<what>.png` and `1-after-<what>.png`. Keep them out of the repo
   (in a project thread: `/mnt/project-files/<feature>/`).
7. Put them in the pull request description and show them to alex with the pull request.
8. If a screen can't load (blocked data source), say so plainly instead of sending an empty map.

The "Screens" check does steps 1-4 by itself on every pull request (main vs the change, every sport it reaches, iPhone
and computer size) and comments the pictures that changed. It is a required check (2026-12-30): a changed screen fails it. Read that comment before merging: add the label `screens-ok`
when every change is meant, fix the change when one isn't. Its pictures have no map background (map pictures are cut
off to keep them steady), so still take your own shots of a map or 3D change.
