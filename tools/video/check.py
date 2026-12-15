# Video maker, step 4: check the finished video against alex's video rules. A video that fails is not sent to alex.
#   python check.py tools/video/videos/<name>.json <out dir>
# Writes <out>/check.md and exits 1 on any failure. The rules (project memory "tutorial-video-rules", "video-no-lag"):
#  - a voice on every shot, and never more than 2 s without one (alex 2026-11-26)
#  - the voice says the line it should, with no word dropped or mumbled
#  - a ring is gone before the picture under it changes (alex 2026-12-15)
#  - no lag: no frozen frame inside a movement and no sudden jump (alex 2026-11-27)
#  - no soft frame: a frame clearly blurrier than the ones around it (map pictures still loading)
#  - sharp enough: at least 1080 wide, 60 frames a second, with sound
#  - wording: the same liability-safe wording check as the app (scripts/wording-check.mjs reads the shot lists)
#  - everything the filming asked for was found on screen
import json, os, subprocess, sys
import numpy as np

SPEC = json.load(open(sys.argv[1]))
OUT = sys.argv[2] if len(sys.argv) > 2 else f"out/video/{SPEC['name']}"
TL = json.load(open(f"{OUT}/timeline.json")); FILM = json.load(open(f"{OUT}/film/film.json"))
VIDEO = f"{OUT}/video.mp4"; ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
fails, warns, oks = [], [], []
def probe(*a): return subprocess.check_output(["ffprobe", "-v", "error", *a]).decode().strip()
def vlen(n): return float(probe("-show_entries", "format=duration", "-of", "csv=p=0", f"{OUT}/vo/{n}.wav"))
def gray(t0, dur, crop=None, scale=8):   # small grey frames of part of the video
    w, h = TL["size"]; x, y, cw, ch = crop or (0, 0, w, h)
    cw, ch = int(cw) // scale * scale, int(ch) // scale * scale
    raw = subprocess.run(["ffmpeg", "-v", "error", "-ss", f"{max(0, t0):.3f}", "-i", VIDEO, "-t", f"{dur:.3f}", "-vf", f"crop={cw}:{ch}:{int(x)}:{int(y)},scale={cw // scale}:{ch // scale},format=gray", "-f", "rawvideo", "-"], capture_output=True).stdout
    return np.frombuffer(raw, np.uint8).reshape(-1, ch // scale, cw // scale).astype(np.int16)

# 1. Voice on every shot, no silence over 2 s.
quiet = [l["id"] for l in SPEC["lines"] if not l.get("say")]
if quiet: fails.append(f"Shots with no voice: {', '.join(quiet)} (every shot is explained)")
spans = sorted((t, t + vlen(n), n) for n, t in TL["vo"])
gaps = [(0.0, spans[0][0], "start")] if spans else []
gaps += [(a[1], b[0], f"after {a[2]}") for a, b in zip(spans, spans[1:])]
if spans: gaps.append((spans[-1][1], TL["T"], "end"))
long = [(a, b, w) for a, b, w in gaps if b - a > 2.0]
for a, b, w in long: fails.append(f"{b - a:.1f} s with no voice at {a:.1f}-{b:.1f} s ({w}): add words or cut the picture")
if not long: oks.append(f"Never more than 2 s without voice (longest {max((b - a for a, b, _ in gaps), default=0):.1f} s)")

# 2. The voice says the right words.
for l in SPEC["lines"] + ([{"id": "end"}] if SPEC.get("end", {}).get("say") else []):
    p = f"{OUT}/vo/{l['id']}.json"
    if os.path.exists(p):
        v = json.load(open(p))
        if v["score"] < 0.9: fails.append(f"Voice for {l['id']} doesn't say the line clearly: heard \"{v['heard']}\" (match {v['score']:.0%})")
if not any("Voice for" in f for f in fails): oks.append("Every voice clip says its line (checked by listening back)")

# 3. Rings gone before the picture under them changes.
w, h = TL["size"]; bad = 0
for a, b, line, g in TL["rings"]:
    s = FILM["dsf"]
    if len(g) == 3: x, y, r = (v * s for v in g); box = (x - r * 0.6, y - r * 0.6, r * 1.2, r * 1.2)
    else: x, y, bw, bh = (v * s for v in g); box = (x + bw * 0.15, y + bh * 0.15, bw * 0.7, bh * 0.7)   # inside the ring, not its line
    box = (max(0, box[0]), max(0, box[1]), min(box[2], w - box[0]), min(box[3], h - box[1]))
    if box[2] < 16 or box[3] < 16 or b - a < 0.3: continue
    if any(za < b and zb > a for za, zb in TL.get("zooms", [])): continue   # a punch-in zoom moves the picture on purpose
    fr = gray(a + 0.25, b - a - 0.25, box, 4)
    if len(fr) > 1:
        d = np.abs(fr - fr[0]).mean(axis=(1, 2))
        if d.max() > 8: bad += 1; fails.append(f"Ring in {line} stays while the picture under it changes (at {a + 0.25 + int(np.argmax(d > 8)) / 60:.1f} s)")
if not bad: oks.append(f"All {len(TL['rings'])} rings end before their picture changes")
if not TL["rings"]: warns.append("Nothing is ringed: alex wants everything the voice names pointed out on screen")
for l in SPEC["lines"]:
    if l.get("do") and not any("ring" in a or "tap" in a or "tapMap" in a or "type" in a for a in l["do"]):
        warns.append(f"{l['id']}: nothing ringed or tapped while the voice talks; check the voice names nothing it doesn't show")

# Only captions or rings fading over a picture that doesn't move (same picture shown, no fade or zoom): a 1/60 s
# pause in an overlay's fade is not lag (snowmobile remake 2026-12-15).
PLAN = json.load(open(f"{OUT}/plan.json")); SH = PLAN["shots"]
def shot_at(f): return next((s for s in reversed(SH) if s["from"] <= f), SH[0])
_px = {}
def _small(src):   # a filmed picture, small and grey, to tell two takes of the same still screen apart from a real change
    if src not in _px:
        from PIL import Image
        try: _px[src] = np.asarray(Image.open(os.path.join(OUT, src)).convert("L").resize((66, 134)), np.float32)
        except Exception: _px[src] = None
    return _px[src]
def same_pixels(srcs):
    ims = [_small(s) for s in srcs]
    return all(a is not None for a in ims) and all(np.abs(a - ims[0]).mean() < 0.05 for a in ims[1:])
def still_picture(i):
    ss = [shot_at(f) for f in range(i - 1, i + 3)]
    srcs = sorted({s["src"] for s in ss})
    if len(srcs) > 1 and same_pixels(srcs): return not any(z["from"] <= i + 2 and z["to"] >= i - 1 for z in PLAN.get("zooms", []))   # the same still screen filmed twice: a fade between them changes nothing
    if len(srcs) > 1 or any(s["fadeIn"] and f - s["from"] < s["fadeIn"] for f, s in zip(range(i - 1, i + 3), ss)): return False
    return not any(z["from"] <= i + 2 and z["to"] >= i - 1 for z in PLAN.get("zooms", []))
# 4. Lag: a frozen frame inside a movement, or one frame that jumps far more than those around it.
fr = gray(0, TL["T"], None, 20).astype(np.float32); d = np.abs(np.diff(fr, axis=0)).mean(axis=(1, 2)); lag = []
for i in range(2, len(d) - 2):
    if d[i] < 0.05 and d[i - 1] > 0.6 and d[i + 1] > 0.6 and not still_picture(i): lag.append(f"frozen frame at {i / 60:.2f} s")   # inside a clear movement
    if d[i] > 6 and d[i] > 2.5 * max(d[i - 2], d[i - 1], d[i + 1], d[i + 2]) + 1.5 and not any(abs(c - (i + 1) / 60) < 0.03 for c in TL.get("cuts", [])): lag.append(f"jump at {i / 60:.2f} s")
for x in lag: fails.append("Lag: " + x)
if not lag: oks.append("No lag: no frozen frame or jump")

# 5. Soft frames in the film (a frame much blurrier than both neighbours).
def sharp(p):
    from PIL import Image
    a = np.asarray(Image.open(p).convert("L").reduce(2), dtype=np.float32)
    return float(np.var(a[1:-1, 1:-1] * 4 - a[:-2, 1:-1] - a[2:, 1:-1] - a[1:-1, :-2] - a[1:-1, 2:]))
fsh = [sharp(p) for p in FILM["frames"]]; soft = []
for i in range(1, len(fsh) - 1):
    if fsh[i] < 0.6 * min(fsh[i - 1], fsh[i + 1]): soft.append(i)
for i in soft: fails.append(f"Soft frame {i} ({os.path.basename(FILM['frames'][i])}) is much blurrier than the frames around it")
if not soft: oks.append(f"No soft frames among {len(fsh)} filmed frames")

# 6. Size, frame rate, sound.
vw, vh, rate = probe("-select_streams", "v:0", "-show_entries", "stream=width,height,r_frame_rate", "-of", "csv=p=0", VIDEO).splitlines()[0].split(",")[:3]
aud = probe("-select_streams", "a", "-show_entries", "stream=codec_name", "-of", "csv=p=0", VIDEO)
if int(vw) < 1080 or eval(rate) < 59 or not aud: fails.append(f"Video is {vw}x{vh} at {rate} fps, sound: {aud or 'none'} (needs 1080 wide, 60 fps, sound)")
else: oks.append(f"{vw}x{vh}, {eval(rate):g} fps, with sound, {TL['T']:.1f} s")

# 7. Holding attention (research 2026-12-15, README "Holding attention"): the first second is already the payoff, a
# new picture at least every 4 s, every line readable with the sound off, short lines.
first = spans[0][0] if spans else 99
if first > 0.6: fails.append(f"The voice starts at {first:.1f} s: start talking in the first half second")
if not SPEC["lines"][0].get("frames") and not SPEC["lines"][0].get("clip"): warns.append("The video opens on an app screen: a fly-over or real footage first usually holds people better")
nocap = [l["id"] for l in SPEC["lines"] if not l.get("cap")]
if nocap: fails.append(f"Lines with no caption (most people watch with the sound off): {', '.join(nocap)}")
longv = [f"{n} ({b - a:.1f} s)" for a, b, n in spans if b - a > 6.5]
if longv: warns.append(f"Long voice lines (keep each under ~6 s): {', '.join(longv)}")
small_all = gray(0, TL["T"], None, 40).astype(np.float32); dd = np.abs(np.diff(small_all, axis=0)).mean(axis=(1, 2))
events = sorted([0.0, TL["T"]] + [i / 60 for i in np.nonzero(dd > 2.5)[0]] + [i / 60 for i in np.nonzero(dd > 0.4)[0][::30]] + [a for a, *_ in TL["rings"]] + [c[0] for c in TL["caps"]] + [z[0] for z in TL.get("zooms", [])])
still = max(((b - a), a) for a, b in zip(events, events[1:]))
if still[0] > 4.0: fails.append(f"{still[0]:.1f} s with no new picture, ring, zoom or caption at {still[1]:.1f} s (a change at least every 4 s)")
else: oks.append(f"Something new on screen at least every {still[0]:.1f} s")

# 8. Wording, and what the filming couldn't find.
me = os.path.relpath(os.path.abspath(sys.argv[1]), ROOT)
r = subprocess.run(["node", f"{ROOT}/scripts/wording-check.mjs", me], capture_output=True, text=True, cwd=ROOT)
mine = [l for l in (r.stdout + r.stderr).splitlines() if me in l]
for l in mine: fails.append("Wording: " + l.strip())
if not mine: oks.append("Wording check passed for the voice and captions")
for p in TL.get("problems", []): fails.append("Filming: " + p)

# A contact sheet: one picture from the middle of every line, to look over before anyone watches the video.
from PIL import Image
pics = []
for n, a, b in TL["lines"]:
    raw = subprocess.run(["ffmpeg", "-v", "error", "-ss", f"{(a + b) / 2:.2f}", "-i", VIDEO, "-frames:v", "1", "-vf", "scale=270:-2", "-f", "image2pipe", "-vcodec", "png", "-"], capture_output=True).stdout
    if raw:
        import io; pics.append(Image.open(io.BytesIO(raw)).convert("RGB"))
if pics:
    w, h = pics[0].size; cols = min(8, len(pics)); sheet = Image.new("RGB", (w * cols, h * ((len(pics) + cols - 1) // cols)), (14, 24, 19))
    for i, im in enumerate(pics): sheet.paste(im, ((i % cols) * w, (i // cols) * h))
    sheet.save(f"{OUT}/sheet.jpg", quality=88)
rep = [f"# Video check: {SPEC['name']}", "", "**FAILED**" if fails else "**Passed**", ""]
rep += [f"- FAIL: {x}" for x in fails] + [f"- Look: {x}" for x in warns] + [f"- OK: {x}" for x in oks]
open(f"{OUT}/check.md", "w").write("\n".join(rep) + "\n"); print("\n".join(rep))
sys.exit(1 if fails else 0)
