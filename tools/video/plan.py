# Video maker, step 3: work out the timing of every picture, caption, ring and tap, and make the soundtrack.
#   python plan.py tools/video/videos/<name>.json <out dir>
# Writes <out>/plan.json (what Remotion draws, frame by frame: remotion/src), <out>/soundtrack.wav (voice + beat) and
# <out>/timeline.json (when each line, voice clip and ring shows, for check.py). Every line lasts as long as its voice
# needs: the picture holds on the line's "hold" mark (or its last frame) while the voice finishes, so voice and picture
# never drift apart. Rings end 0.1 s before the picture under them changes (alex 2026-12-15).
import json, os, shutil, subprocess, sys
import numpy as np
from PIL import Image

SPEC = json.load(open(sys.argv[1]))
OUT = os.path.abspath(sys.argv[2] if len(sys.argv) > 2 else f"out/video/{SPEC['name']}")
FILM = json.load(open(f"{OUT}/film/film.json"))
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(os.path.dirname(HERE))
VW, VH = FILM["size"]; D = FILM["dsf"]; W, H = VW * D, VH * D; W, H = W - W % 2, H - H % 2
FPS = 60
F = FILM["frames"]; LN = {l["id"]: l for l in FILM["lines"]}
rel = lambda p: os.path.relpath(os.path.abspath(p), OUT)   # Remotion reads files from the out folder

def vlen(n):
    p = f"{OUT}/vo/{n}.wav"
    if not os.path.exists(p): return 0.0
    return float(subprocess.check_output(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", p]).decode())
_th = {}
def thumb(path, box=None):   # small grey picture, to tell when the screen (or a ringed part of it) changes
    k = (path, box)
    if k not in _th:
        im = Image.open(path).convert("L")
        if box: im = im.crop(tuple(int(v) for v in box))
        _th[k] = np.asarray(im.resize((max(4, im.width // 8), max(4, im.height // 8))), dtype=np.int16)
    return _th[k]
def scrolled(a, b):   # rows the changed part of the screen slid up or down between two pictures (0: not a scroll)
    x, y = thumb(a), thumb(b); rows = np.nonzero(np.abs(x - y).mean(axis=1) > 4)[0]
    if len(rows) < 6: return 0
    x, y = x[rows[0]:rows[-1] + 1], y[rows[0]:rows[-1] + 1]; h = len(x); d0 = np.abs(x - y).mean()
    diff = lambda s: np.abs(x[max(0, s):h + min(0, s)] - y[max(0, -s):h - max(0, s)]).mean()
    best = min((s for s in range(-h // 2, h // 2 + 1) if s), key=diff)
    return best if 2 <= abs(best) <= 60 and diff(best) < 0.3 * d0 else 0   # bigger slides are a sheet opening
changed = lambda a, b, box=None: np.abs(thumb(a, box) - thumb(b, box)).mean() > (6 if box else 4)

shots, taps, rings, caps, vo, lines_t, zooms, problems, cuts = [], [], [], [], [], [], [], list(FILM.get("problems", [])), []
n = 0   # frames so far
def shot(src, dur, fade=0):
    global n
    if shots and shots[-1]["src"] == src and not fade: shots[-1]["dur"] += dur
    else: shots.append({"src": src, "from": n, "dur": dur, "fadeIn": fade})
    n += dur

for ln in SPEC["lines"]:
    t0 = n; vat = ln.get("vo_at", 0.3); fade = int(ln.get("fade", 0) * FPS)
    need = round((vlen(ln["id"]) + vat + ln.get("pad", 0.35)) * FPS) if ln.get("say") else 0
    if ln.get("say"): vo.append((ln["id"], t0 + round(vat * FPS)))
    if ln.get("clip") or ln.get("frames"):   # real footage (made by clip.py) or a folder of fly-over frames, 60 a second
        d = f"{OUT}/clips/{ln['id']}" if ln.get("clip") else ln["frames"]
        if ln.get("frames"):   # outside frames are copied in, so Remotion can read them
            dst = f"{OUT}/frames/{ln['id']}"; shutil.rmtree(dst, ignore_errors=True); shutil.copytree(d, dst); d = dst
        fr = sorted(x for x in os.listdir(d) if x.endswith((".jpg", ".png")))
        if not ln.get("keep") and need and len(fr) > need + 30: fr = fr[:need + 30]   # no silent tail: cut to the voice (+0.5 s)
        for i, f in enumerate(fr): shot(rel(f"{d}/{f}"), 1, fade if i == 0 else 0)
        if n - t0 < need: problems.append(f"{ln['id']}: the footage ({(n - t0) / FPS:.1f} s) is shorter than its voice ({need / FPS:.1f} s)")
    else:
        fl = LN[ln["id"]]; a, b = fl["start"], fl["end"]; rep = ln.get("rep", 2)
        TAPF = {t["f"]: t for t in FILM["taps"] if a <= t["f"] < b}
        # How long each filmed frame shows. A frame after a big change fades in over 7 frames instead of popping;
        # a tap holds 0.4 s while the finger lands, and the next frame 0.3 s while it lifts.
        slides = set()
        MOVE = {i: m for m in FILM.get("moves", []) for i in range(m["from"], m["to"])}
        plan = []
        for i in range(a, b):
            if i in MOVE and i != a:   # a smooth camera move: even steps, each dissolving into the next
                e = MOVE[i]["each"]; plan.append([i, e, 0 if MOVE[i].get("scroll") else e]); continue   # a scroll cuts: every picture sharp
            big = i > a and changed(F[i - 1], F[i])
            prevf = shots and shots[-1]["src"]   # a new line that starts on a different picture fades in too (no hard jump)
            if i == a and not fade and prevf and changed(os.path.join(OUT, prevf), F[i]): fade = 7
            dur, fi = rep, (fade if i == a else (7 if big else rep))
            if i in TAPF: dur = 24
            if i - 1 in TAPF: dur = max(dur, 18)
            plan.append([i, max(dur, fi), fi])
        # More film than words would leave a silent stretch: tighten step by step until the film fits the voice
        # (+0.8 s): quicker steps, shorter finger holds, shorter fades, then frames that show nothing new left out.
        fit = need + round(0.8 * FPS); total = lambda: sum(p[1] for p in plan)
        if total() > fit:
            for p in plan:
                if p[1] == rep and p[0] not in MOVE: p[1] = p[2] = 1
        if total() > fit:
            for p in plan:
                if p[0] in TAPF: p[1] = max(p[2], 14)
                elif p[0] - 1 in TAPF: p[1] = max(p[2], 10)
        if total() > fit:
            for p in plan:
                if p[2] == 7: p[2] = 5; p[1] = max(p[1] if p[1] != 7 else 5, 5)
        if total() > fit:   # scrolls twice as quick: every other picture (each one still sharp)
            sc = [pp for pp in plan if pp[0] in MOVE and MOVE[pp[0]].get("scroll")]
            keepi = {(fl.get("marks") or {}).get("hold"), b - 1} | {r["f"] for r in FILM["rings"]}
            for pp in sc[1::2]:
                if pp[0] not in keepi: plan.remove(pp)
            for pp in sc[::2]: pp[1] = 1
        if total() > fit:   # leave out pictures identical to the one before (waits while something loaded)
            keep = [plan[0]] + [p for q, p in zip(plan, plan[1:]) if p[0] in TAPF or q[0] in TAPF or p[0] in MOVE or (fl.get("marks") or {}).get("hold") == p[0] or p[0] == b - 1 or changed(F[q[0]], F[p[0]]) or any(r["f"] == p[0] for r in FILM["rings"])]
            while total() > fit and len(keep) < len(plan):
                drop = next((p for p in plan if p not in keep), None)
                if drop is None: break
                plan.remove(drop)
        if total() > fit: problems.append(f"{ln['id']}: {(total() - need) / FPS:.1f} s more film than voice even at full speed: add words or cut steps")
        # A picture that only slid up or down from the one before (the app moved its sheet or list by itself) cuts
        # straight to it: a dissolve would show both at once and look blurry (alex 2026-12-15).
        for q, pp in zip(plan, plan[1:]):
            if pp[0] in MOVE: continue
            sh = scrolled(F[q[0]], F[pp[0]])
            if sh and pp[2]: pp[2] = 0
            if sh and abs(sh) <= 12: slides.add(pp[0])   # a small slide: a cut the lag check accepts (a big one it fails)
        # A dissolve between two pictures of a scroll shows both at once (blurry text): scrolls must be filmed smooth.
        for q, p in zip(plan, plan[1:]):
            if p[2] and p[0] not in MOVE and scrolled(F[q[0]], F[p[0]]):
                problems.append(f"{ln['id']}: the screen jumps by a scroll at film frame {p[0]} and would show blurry: scroll with scrollTo/scroll so it is filmed smooth")
        extra = max(0, need - sum(p[1] for p in plan))
        hm = (fl.get("marks") or {}).get("hold")
        hold_i = hm if hm is not None and a <= hm < b else b - 1
        kept = [q[0] for q in plan]
        if hold_i not in kept: hold_i = max([i for i in kept if i <= hold_i] or kept[-1:])   # never lose the voice's hold
        start = {}
        for i, dur, fi in plan:
            if i == hold_i: dur += extra   # hold the picture while the voice finishes
            start[i] = n
            if i in TAPF:
                taps.append({"x": TAPF[i]["x"] * D, "y": TAPF[i]["y"] * D, "from": n + fi})
                # Punch-in: the picture zooms in a little on the finger while it taps, and back out after the screen answers.
                if ln.get("zoom", SPEC.get("zoom", 1.12)): zooms.append({"x": TAPF[i]["x"] * D, "y": TAPF[i]["y"] * D, "from": n + fi - 6, "to": n + fi + dur + 30, "s": ln.get("zoom", SPEC.get("zoom", 1.12))})
            if i in slides: cuts.append(n)   # the check knows this jump is a cut on purpose
            shot(rel(F[i]), dur, fi)
        for r in FILM["rings"]:
            if r["line"] != ln["id"]: continue
            f0 = max(r["f"], a)
            if r["dot"]: x, y, rad = (v * D for v in r["dot"]); box = (x - rad * 3, y - rad * 3, x + rad * 3, y + rad * 3)
            else: x, y, w, h = (v * D for v in r["rect"]); box = (x, y, x + w, y + h)
            end = n
            at = lambda i: start.get(i, next((start[j] for j in sorted(start) if j > i), n))   # a frame left out: the next one kept
            for i in range(f0 + 1, b):
                tp = TAPF.get(i)   # a finger landing inside the ring counts as a change too
                if (tp and box[0] <= tp["x"] * D <= box[2] and box[1] <= tp["y"] * D <= box[3]) or changed(F[f0], F[i], box): end = at(i); break
            if r.get("until") in (fl.get("marks") or {}): end = min(end, at(fl["marks"][r["until"]]))
            if r.get("track"):   # a ring that follows something moving (a simulated rider): it stays for r.sec or the line
                end = min(n, at(f0) + round((r.get("sec") or 99) * FPS))
            ring = {"from": at(f0) + 9, "to": end - 6, "line": ln["id"]}
            if r.get("track"): ring["keep_to"] = n   # what it follows stays on screen: no caption over it all line
            if r.get("track"): ring["track"] = [[start[f] , x * D, y * D] for f, x, y in r["track"] if f in start]
            if r["dot"]: ring["dot"] = [v * D for v in r["dot"]]
            else: ring["rect"] = [v * D for v in r["rect"]]
            if ring["to"] - ring["from"] >= 12: rings.append(ring)
    if ln.get("cap"): caps.append({"from": t0, "to": min(n, t0 + round(ln.get("caps", 3.4) * FPS)), "title": ln["cap"], "sub": ln.get("sub")})
    lines_t.append((ln["id"], t0, n))

# Taps close together share one punch-in: the zoom stays in and its centre glides from one finger to the next
# (two separate zooms overlapping made the picture jump when the first one ended).
merged = []
for z in sorted(zooms, key=lambda z: z["from"]):
    if merged and z["from"] <= merged[-1]["to"] + 20:
        m = merged[-1]; m["to"] = max(m["to"], z["to"]); m["pts"].append([z["from"] + 6, z["x"], z["y"]])
    else: merged.append({"from": z["from"], "to": z["to"], "s": z["s"], "pts": [[z["from"] + 6, z["x"], z["y"]]]})
zooms = merged

# Captions and voice captions never cover what is ringed: a caption over a ring moves to the lower part of the
# screen, a voice caption over a ring moves up or down to a free band.
def ring_box(r):   # the rows a ring covers, all the way along its path when it follows something moving
    if r.get("rect"): x, y, w, h = r["rect"]; y0, y1 = y - 30, y + h + 30
    else: x, y, rad = r["dot"]; y0, y1 = y - rad - 40, y + rad + 40
    for f, tx, ty in r.get("track") or []: y0, y1 = min(y0, ty - (y - y0)), max(y1, ty + (y1 - y))
    return (y0, y1)
def ring_rows(r, a, b):   # rows a ring covers between frames a and b (a moving ring only where it is then)
    y0, y1 = ring_box({**r, "track": None})
    tr = [t for t in r.get("track") or [] if a - 30 <= t[0] <= b + 30]
    if not tr and r.get("track"): tr = [min(r["track"], key=lambda t: min(abs(t[0] - a), abs(t[0] - b)))]   # after the ring: where it was last
    if not tr: return (y0, y1)
    cy = (y0 + y1) / 2; return (min(t[2] for t in tr) - (cy - y0), max(t[2] for t in tr) + (y1 - cy))
def covered(a, b, y0, y1): return any(r["from"] < b and r.get("keep_to", r["to"]) > a and ring_rows(r, a, b)[0] < y1 and ring_rows(r, a, b)[1] > y0 for r in rings)
K = W / 1080
for c in caps:
    c["y"] = 200 * K
    if covered(c["from"], c["to"], c["y"], c["y"] + 300 * K): c["y"] = 0.70 * H
# The Instagram copy shows the whole screen at full height, so a place on it is the same fraction of the height; its
# captions stay between 13% and 75% of the height (Instagram's own name, buttons and text sit above and below) and
# never cover anything ringed (alex 2026-12-15: a voice caption sat on a rider's pin).
IG = {"cap": 0.16, "sub": 0.075, "top": 250 / 1920, "low": 0.75}
for c in caps:
    c["igy"] = next((y for y in (IG["top"], 0.40, IG["low"] - IG["cap"]) if not covered(c["from"], c["to"], y * H, (y + IG["cap"]) * H)), None)
    if c["igy"] is None: problems.append(f"Instagram copy: no free place for the caption \"{c['title']}\" (something ringed everywhere)"); c["igy"] = IG["top"]

# Word-by-word captions of the voice (most people watch muted): short phrases of up to 4 words, broken after
# punctuation, each word lit as it is said. Off with "subtitles": false on the video or a line.
subs = []
for name, f0 in vo:
    ln = next((l for l in SPEC["lines"] if l["id"] == name), SPEC.get("end") or {})
    j = f"{OUT}/vo/{name}.json"
    if not os.path.exists(j) or not SPEC.get("subtitles", True) or ln.get("subtitles") is False: continue
    words = json.load(open(j)).get("words") or []; chunk = []
    def flush():
        if chunk: subs.append({"from": f0 + round(chunk[0][1] * FPS), "words": [{"w": w, "at": f0 + round(a * FPS)} for w, a, b in chunk], "y": ln.get("subs_y", SPEC.get("subs_y", 0.66))})
    for w in words:
        chunk.append(w)
        if len(chunk) == 4 or w[0][-1] in ".,:;!?": flush(); chunk = []
    flush()
for a, b in zip(subs, subs[1:] + [None]):   # each phrase stays until the next one starts (or 0.4 s after its last word)
    last = a["words"][-1]["at"] + 24
    a["to"] = min(b["from"], last + 12) if b and b["from"] - last < 30 else last + 12
for x in subs:
    ok = lambda y: not covered(x["from"], x["to"], y * H - 20, y * H + 130 * K) and not any(c["from"] < x["to"] and c["to"] > x["from"] and abs(c["y"] - y * H) < 320 * K for c in caps)
    x["y"] = next((y for y in (x["y"], 0.80, 0.50, 0.36, 0.22) if ok(y)), None)
    if x["y"] is None: problems.append(f"No free place for the voice caption at {x['from'] / FPS:.1f} s (it would cover something ringed)"); x["y"] = 0.66
    iok = lambda y: not covered(x["from"], x["to"], y * H - 0.01 * H, (y + IG["sub"]) * H) and not any(c["from"] < x["to"] and c["to"] > x["from"] and y < c["igy"] + IG["cap"] + 0.01 and y + IG["sub"] > c["igy"] - 0.01 for c in caps)
    x["igy"] = next((y for y in (min(x["y"], 0.66), 0.66, 0.50, 0.36, 0.22) if iok(y)), None)
    if x["igy"] is None: problems.append(f"Instagram copy: no free place for the voice caption at {x['from'] / FPS:.1f} s"); x["igy"] = 0.66

end = None
if SPEC.get("end"):
    e = SPEC["end"]; t0 = n
    if e.get("say"): vo.append(("end", t0 + 24))
    dur = round(max(e.get("sec", 4.0), vlen("end") + 1.2) * FPS)
    end = {"from": t0, "dur": dur, "title": e.get("title"), "sub": e.get("sub"), "small": e.get("small"), "sources": e.get("sources", []), "icon": "icon.png"}
    shutil.copy(f"{ROOT}/icons/icon-512.png", f"{OUT}/icon.png"); n += dur; lines_t.append(("end", t0, n))

# The app's own fonts (vendor/fonts-5.3.0), never Google Fonts.
os.makedirs(f"{OUT}/fonts", exist_ok=True)
for f in ("inter-latin-wght-normal.woff2", "inter-latin-ext-wght-normal.woff2"): shutil.copy(f"{ROOT}/vendor/fonts-5.3.0/{f}", f"{OUT}/fonts/{f}")

T = n / FPS
json.dump({"width": W, "height": H, "fps": FPS, "durationInFrames": n, "shots": shots, "taps": taps, "rings": rings, "caps": caps, "zooms": zooms, "subs": [x for x in subs if x["from"] < (end or {"from": 10**9})["from"]], "end": end, "audio": "soundtrack.wav"}, open(f"{OUT}/plan.json", "w"))
s = lambda f: f / FPS
json.dump({"T": T, "fps": FPS, "size": [W, H], "vo": [(k, s(f)) for k, f in vo], "lines": [(k, s(a), s(b)) for k, a, b in lines_t],
           "rings": [(s(r["from"]), s(r["to"]), r["line"], [v / D for v in (r.get("rect") or r.get("dot"))]) for r in rings if not r.get("track")],
           "caps": [(s(c["from"]), s(c["to"]), c["title"], c["sub"]) for c in caps], "zooms": [(s(z["from"]), s(z["to"])) for z in zooms], "tracked": [(s(r["from"]), s(r["to"])) for r in rings if r.get("track")], "problems": problems, "cuts": [s(c) for c in cuts]}, open(f"{OUT}/timeline.json", "w"), indent=1)
print(f"plan: {T:.1f} s, {len(shots)} pictures, {len(rings)} rings, {len(taps)} taps")

# Sound: each voice clip at its time, the beat under it (quieter while someone speaks), -14 LUFS like phone videos.
def ff(*a): subprocess.run(["ffmpeg", "-v", "error", "-y", *a], check=True)
ins, fc = [], ""
for k, (name, f) in enumerate(vo):
    ins += ["-i", f"{OUT}/vo/{name}.wav"]; ms = round(f / FPS * 1000)
    fc += f"[{k}:a]aresample=48000,aformat=channel_layouts=stereo,adelay={ms}|{ms}[a{k}];"
fc += "".join(f"[a{k}]" for k in range(len(vo))) + f"amix=inputs={len(vo)}:normalize=0,apad=whole_dur={T}[out]"
ff(*ins, "-filter_complex", fc, "-map", "[out]", "-t", str(T), f"{OUT}/voice.wav")
if SPEC.get("music", True):
    subprocess.run([sys.executable, f"{HERE}/music.py", f"{T:.2f}", f"{OUT}/music.wav"], check=True)
    ff("-i", f"{OUT}/music.wav", "-i", f"{OUT}/voice.wav", "-filter_complex",
       f"[0:a]aresample=48000,volume=0.26,afade=t=out:st={max(0, T - 2.0)}:d=2.0[m];[1:a]volume=1.6,asplit=2[v1][v2];[m][v1]sidechaincompress=threshold=0.03:ratio=6:attack=20:release=300[md];[md][v2]amix=inputs=2:normalize=0,loudnorm=I=-14,aresample=48000[a]",
       "-map", "[a]", "-t", str(T), f"{OUT}/soundtrack.wav")
else:
    ff("-i", f"{OUT}/voice.wav", "-af", "loudnorm=I=-14,aresample=48000", "-t", str(T), f"{OUT}/soundtrack.wav")
