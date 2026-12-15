# Video maker, step 1 for phone-app footage: takes frames filmed in the iPhone simulator (native 3D, fixed-height
# fly-overs and moves, alex 2026-12-15) and writes the same <out>/film/film.json as film.mjs, so plan.py, Remotion and
# check.py work on them unchanged.
#   python native.py tools/video/videos/<name>.json <out dir>
# The shot list says where the phone film is ("native": {"film": log.json, "crop_top": 60}). The log is
# {"F": [frame paths], "marks": {name: frame}, "taps": [{"f", "x", "y"}]} (x, y in screen points; a tap with no x is
# the middle of the screen). Each line names its frames by marks ("from", "to", "hold"), its rings by mark ("rings":
# [{"at": mark, "rect": [x, y, w, h]}] in points, after the crop), and "moves" lists [mark, frames] camera moves.
# crop_top cuts the phone's top bar (time, signal, battery) off every frame (alex 2026-11-30).
import json, os, sys
import numpy as np
from concurrent.futures import ThreadPoolExecutor
from PIL import Image

SPEC = json.load(open(sys.argv[1]))
OUT = os.path.abspath(sys.argv[2] if len(sys.argv) > 2 else f"out/video/{SPEC['name']}")
NV = SPEC["native"]; LOG = json.load(open(NV["film"])); M = LOG["marks"]
D = NV.get("dsf", 3); TOP = NV.get("crop_top", 60)
os.makedirs(f"{OUT}/film/f", exist_ok=True)

def src(e):   # a frame in the log: a file, or an in-between of two files ({"a", "b", "t"}) standing in for a repeat
    return e
def crop(a, b):
    im = Image.open(a).convert("RGB") if isinstance(a, str) else Image.blend(Image.open(a["a"]).convert("RGB"), Image.open(a["b"]).convert("RGB"), a["t"])
    im.crop((0, TOP * D, im.width, im.height - (im.height - TOP * D) % 2)).save(b, quality=93)
    return im.size

used = sorted({i for ln in SPEC["lines"] if ln.get("native") for i in range(M[ln["native"]["from"]], M[ln["native"]["to"]])})
# A picture the simulator took twice in a row while the screen was moving (a card closing, the map settling) would
# show as a frozen frame inside the movement: leave it out, unless a line, mark, tap, ring or move starts on it.
def _th(e):
    im = Image.open(e if isinstance(e, str) else e["a"]).convert("L")
    return np.asarray(im.resize((im.width // 16, im.height // 16)), dtype=np.int16)
pinned = set(M.values()) | {t["f"] for t in LOG["taps"]} | {m["from"] for m in LOG.get("moves", [])} | {m["to"] for m in LOG.get("moves", [])}
for ln in SPEC["lines"]:
    if ln.get("native"): pinned |= {M[v] for v in ln["native"].values()} | {M[r["at"]] for r in ln.get("rings", [])}
th = {i: _th(LOG["F"][i]) for i in used}
dd = lambda i, j: float(np.abs(th[i] - th[j]).mean())
drop = {i for p, i, q in zip(used, used[1:], used[2:]) if i == p + 1 and q == i + 1 and i not in pinned and dd(p, i) < 0.05 and dd(i, q) > 0.6 and (p - 1 not in th or dd(p - 1, p) > 0.6)}
used = [i for i in used if i not in drop]
idx = {i: k for k, i in enumerate(used)}
for i in sorted(drop, reverse=True): idx[i] = idx.get(i + 1, len(used) - 1)   # a mark on a dropped picture: the next one
frames = [f"{OUT}/film/f/{k:05d}.jpg" for k in range(len(used))]
with ThreadPoolExecutor(4) as ex: sizes = list(ex.map(lambda k: crop(src(LOG["F"][used[k]]), frames[k]), range(len(used))))
if not sizes: sys.exit("native: no line in the shot list uses the phone film (\"native\": {from, to})")
W, H = sizes[0]; VW, VH = W // D, (H - TOP * D) // D

# Folders of frames shown one per 1/60 s (the fly-in): cropped the same way.
for ln in SPEC["lines"]:
    if ln.get("native_frames"):
        d = f"{OUT}/film/lines/{ln['id']}"; os.makedirs(d, exist_ok=True)
        fs = sorted(x for x in os.listdir(ln["native_frames"]) if x.endswith((".png", ".jpg")))
        with ThreadPoolExecutor(4) as ex: list(ex.map(lambda k: crop(f"{ln['native_frames']}/{fs[k]}", f"{d}/{k:05d}.jpg"), range(len(fs))))
        ln["frames"] = d

film = {"size": [VW, VH], "dsf": D, "frames": frames, "lines": [], "taps": [], "rings": [], "moves": [], "problems": []}
for ln in SPEC["lines"]:
    if ln.get("frames") or ln.get("clip"): film["lines"].append({"id": ln["id"], "clip": ln.get("clip"), "frames": ln.get("frames")}); continue   # real footage or a frames folder
    n = ln["native"]; a, b = idx[M[n["from"]]], idx[M[n["to"]] - 1] + 1
    marks = {"hold": idx[M[n["hold"]]]} if n.get("hold") else {}
    film["lines"].append({"id": ln["id"], "start": a, "end": b, "marks": marks})
    for r in ln.get("rings", []):
        film["rings"].append({"line": ln["id"], "f": idx[M[r["at"]]], "rect": r["rect"], "dot": None, "until": None, "id": None, "sec": None})
for t in LOG["taps"]:
    if t["f"] in idx:
        film["taps"].append({"f": idx[t["f"]], "x": t["x"] if t.get("x") is not None else VW / 2, "y": (t["y"] if t.get("y") is not None else VH / 2 + TOP) - TOP})
for m in LOG.get("moves", []):   # scrolls the film run logged: each picture sharp, one per 1/60 s (as film.mjs does)
    if m["from"] in idx and m["to"] - 1 in idx: film["moves"].append({"from": idx[m["from"]], "to": idx[m["to"] - 1] + 1, "each": 1, "scroll": True} if m.get("scroll") else {"from": idx[m["from"]], "to": idx[m["to"] - 1] + 1, "each": 2})
for name, k in NV.get("moves", []):
    if M[name] in idx: film["moves"].append({"from": idx[M[name]], "to": idx[M[name]] + k, "each": 2})
json.dump(film, open(f"{OUT}/film/film.json", "w"), indent=1)
here = os.path.dirname(os.path.abspath(sys.argv[1]))   # paths in the shot list stay right from its new folder
for ln in SPEC["lines"] + ([SPEC["end"]] if SPEC.get("end") else []):
    if ln.get("voice"): ln["voice"] = os.path.join(here, ln["voice"])
if SPEC.get("hooks"): SPEC["hooks"] = os.path.join(here, SPEC["hooks"])
json.dump(SPEC, open(f"{OUT}/spec.native.json", "w"), indent=1)   # the shot list with the frame folders filled in
print(f"native: {len(frames)} frames ({len(drop)} repeats left out), {len(film['taps'])} taps, {len(film['rings'])} rings, {len(film['moves'])} moves, {VW}x{VH} points")
