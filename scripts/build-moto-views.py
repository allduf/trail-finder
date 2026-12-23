#!/usr/bin/env python3
"""What every dirt road in Canada is like to ride along, for Adventure moto's Ask (ask.js, moto-find.js).

alex 2026-12-22: "I would like for the user to describe what type of ride they want to do and it propose it. Example: I
want to ride some fsr on top of a ridge in the alpine or subalpine with epic view". No map says which road runs along a
ridge or has a view, so this job measures it, every 150 m along every dirt road in OpenStreetMap:
 - ridge:   the ground drops away on both sides of the road (400 m and 700 m out);
 - alpine / subalpine: above where the forest ends on the mountains around it, or in the 300 m below that. Where the
            forest ends is read from the satellite tree cover and the heights around each spot, not from a table;
 - view:    how much of the horizon has land in sight 4 km away or more, the ground and the trees close by counted, and
            how high the mountains in sight stand; glaciers in sight within 13 km;
 - below:   how far down the land in sight goes, so a mountainside counts for more than a valley floor;
 - water:   a lake or a river within 120 m, and which lake;
 - pass:    the road climbs over a high point and goes down the other side;
 - sea:     wide water at sea level beside the road or in sight; a lake or river in sight;
 - remote:  how far the nearest town or village is;
 - on it:   an old mine or ghost town, a lookout tower, a canyon mapped within 500 m;
 - climb, highest point, how rough OpenStreetMap says it is, viewpoints, waterfalls, hot springs and campsites on it.
All of it is an estimate from maps and satellites, and the app says so.

Sources: OpenStreetMap (ODbL), AWS Terrain Tiles (heights, about 50 m), ESA WorldCover 2021 (10 m land cover, CC BY 4.0),
BC Forest Tenure roads (data/roads-*.json, for tenures that ended).

  osmium export ... | python3 scripts/build-moto-views.py ingest <part>          roads of one province (geojsonseq on stdin)
  python3 scripts/build-moto-views.py areas <geojsonseq>                         ski resorts, mines, parks... and peaks, lakes
  python3 scripts/build-moto-views.py build <out dir>                            data/moto-views/<lat>_<lon>.json + index.json
WORK (default /tmp/moto-views) holds the parts and the height tiles. BBOX=s,w,n,e builds only part of the country.
Needs: numpy, pillow, rasterio.
"""
import concurrent.futures as cf
import glob
import json
import math
import multiprocessing
import os
import pickle
import re
import sys
import threading
import time
import urllib.request
from collections import defaultdict

import numpy as np

WORK = os.environ.get("WORK", "/tmp/moto-views")
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
STEP = 150.0            # m between measured points
Z = 11                  # height tiles: about 50 m a pixel in southern Canada
PAD = 0.2               # degrees of margin around a block, for the view (13 km)
MIN_KM = 1.5
PIECE_KM = 40.0         # longer roads are cut in pieces of about this
KEEP_CELL = 110         # roads kept per 1 degree square
SHORE = np.array([1100, 700])        # cells of about 100 m
os.makedirs(WORK, exist_ok=True)

UNPAVED = {"unpaved", "gravel", "fine_gravel", "compacted", "dirt", "earth", "ground", "mud", "sand", "grass", "pebblestone", "rock", "clay", "stone"}
ROADS = {"unclassified", "tertiary", "secondary", "primary", "road", "residential", "service"}
NO = {"no", "private", "customers", "delivery", "agricultural", "forestry", "military", "official"}


# ---------- 1. the roads ----------
# Tracks named for something else than a dirt ride: winter trails, walking and cycling paths, a railway never finished.
OTHER = re.compile(r"snow ?mobile|motoneige|ski trail|hiking trail|rail trail|nordic|cross[- ]country|not completed|railway(?! (?:ave|st|r|dr))|route verte|bike ?way|piste cyclable|cyclable|\bprivate\b|\bprivé", re.I)
def wanted(t):
    """A dirt road a motorcycle isn't kept off by its OpenStreetMap tags."""
    h, s = t.get("highway", ""), str(t.get("surface", "")).split(";")[0]
    # the most exact tag there is says who may ride it ("private;forestry": all of its values are looked at)
    moto = t.get("motorcycle") or t.get("motor_vehicle") or t.get("vehicle") or t.get("access") or ""
    if moto and all(v.strip() in NO for v in moto.split(";")):
        return False
    if t.get("winter_road") == "yes" or t.get("ice_road") == "yes" or t.get("seasonal") == "winter":     # on frozen lakes and muskeg
        return False
    if OTHER.search(t.get("name") or "") or (h != "unclassified" and "designated" in {t.get("bicycle"), t.get("foot")} and not moto):
        return False
    if t.get("area") == "yes" or t.get("service") in {"driveway", "parking_aisle", "drive-through", "emergency_access", "alley"}:
        return False
    if t.get("smoothness") in {"impassable", "very_horrible"} or t.get("abandoned") == "yes" or t.get("disused") == "yes":
        return False
    if h == "track":
        return not s or s in UNPAVED
    return h in ROADS and s in UNPAVED


def rough(t):
    """0 not said, 1 smooth gravel ... 4 rough, from OpenStreetMap's own tags."""
    if t.get("4wd_only") in {"yes", "recommended"}:
        return 4
    sm = {"excellent": 1, "good": 1, "intermediate": 1, "bad": 2, "very_bad": 3, "horrible": 4}.get(t.get("smoothness"))
    if sm:
        return sm
    tt = {"grade1": 1, "grade2": 1, "grade3": 2, "grade4": 3, "grade5": 4}.get(t.get("tracktype"))
    if tt:
        return tt
    s = str(t.get("surface", "")).split(";")[0]
    return 1 if s in {"gravel", "fine_gravel", "compacted"} else 3 if s in {"rock", "mud", "sand", "stone"} else 0


def ingest(part, lines):
    out, n = [], 0
    for line in lines:
        line = line.lstrip("\x1e").strip()
        if not line:
            continue
        n += 1
        try:
            f = json.loads(line)
        except ValueError:
            continue
        t, g = f.get("properties") or {}, f.get("geometry") or {}
        if g.get("type") != "LineString" or not wanted(t):
            continue
        xy = np.asarray(g["coordinates"], np.float64)[:, :2][:, ::-1]
        out.append(((t.get("name") or "")[:80], rough(t), t.get("highway") == "track", np.round(xy, 6)))
    pickle.dump(out, open(f"{WORK}/part-{part}.pkl", "wb"))
    print(f"{part}: {len(out)} dirt roads of {n} roads")


def ingest_zones(part, files):
    """For trying it without the province files: the OpenStreetMap roads of data/roads-<zone>.json."""
    def feats():
        seen = set()
        for p in files:
            for k, w in json.load(open(p))["osm"].items():
                if k not in seen:
                    seen.add(k)
                    g = w["g"]
                    yield json.dumps({"properties": w["tags"], "geometry": {"type": "LineString", "coordinates": [[g[i + 1], g[i]] for i in range(0, len(g) - 1, 2)]}})
    ingest(part, feats())


def thing(t):
    """What a point or an area is worth a ride to, or how far from people a road is: mine, tower, gorge, town, or ""."""
    nm = (t.get("name") or "").lower()
    if t.get("place") in {"city", "town", "village"}:
        return "town"
    if t.get("historic") in {"mine", "mine_shaft", "ghost_town"} or t.get("abandoned:place") or (t.get("man_made") in {"mineshaft", "adit"} and (t.get("historic") or t.get("disused") == "yes" or t.get("abandoned") == "yes")):
        return "mine"
    if (t.get("man_made") == "tower" and t.get("tower:type") in {"observation", "watchtower", "fire_lookout"}) or t.get("emergency") == "fire_lookout" or "fire lookout" in nm or "fire tower" in nm or "tour à feu" in nm:
        return "tower"
    if t.get("natural") in {"gorge", "canyon"} or (t.get("natural") == "valley" and any(w in nm for w in ("canyon", "gorge"))):
        return "gorge"
    return ""


def ingest_areas(path):
    """Grounds a track is left out in (ski resorts, mines, farms' and army land; tracks in parks and reserves), and the
    peaks and lakes used to name a road that has no name."""
    areas, names, shore = [], [], []
    for line in open(path):
        line = line.lstrip("\x1e").strip()
        if not line:
            continue
        f = json.loads(line)
        t, g = f.get("properties") or {}, f.get("geometry") or {}
        kd = thing(t)
        if kd:
            alt = sorted({t[k] for k in ("name:en", "name:fr", "alt_name", "short_name") if t.get(k) and t[k] != t.get("name")})
            rank = {"city": 3, "town": 2}.get(t.get("place"), 1)
            q = g["coordinates"]
            while isinstance(q[0], list):       # an area: its first corner is close enough
                q = q[0]
            names.append((q[1], q[0], (t.get("name") or t.get("abandoned:name") or "")[:80], kd, rank, alt))
        if g.get("type") == "Point":
            if t.get("natural") in {"peak", "volcano"} and t.get("name"):
                names.append((g["coordinates"][1], g["coordinates"][0], t["name"][:60], "peak", -1, []))
            continue
        polys = [g["coordinates"]] if g.get("type") == "Polygon" else g.get("coordinates", []) if g.get("type") == "MultiPolygon" else []
        if not polys:
            continue
        lu, le, bo = t.get("landuse"), t.get("leisure"), t.get("boundary")
        kind = "all" if lu in {"winter_sports", "quarry", "military", "landfill", "industrial"} or t.get("military") or t.get("site") == "piste" \
            else "park" if bo in {"national_park", "protected_area"} and any(w in (t.get("name") or "").lower() for w in ("national park", "parc national")) else "track" if le == "nature_reserve" or bo in {"national_park", "protected_area", "aboriginal_lands"} else ""
        if kind:
            for p in polys:
                areas.append((kind, np.asarray(p[0], np.float32)[:, :2][:, ::-1]))
        # lakes of 500 m or more: their shore, as cells of about 100 m, so a lake is told from a river
        if t.get("natural") == "water" and t.get("water") not in {"river", "stream", "canal", "ditch", "rapids", "wastewater", "basin", "lock", "moat"} and not t.get("waterway"):
            r = np.asarray(polys[0][0])[:, :2]
            if max(np.ptp(r[:, 1]) * 111, np.ptp(r[:, 0]) * 70) > 0.5:
                nm = (t.get("name") or "")[:60]
                if re.search(r"\b(?:river|rivière|fleuve|estuaire|bay|baie|harbour|inlet|cove|channel|sound)\b", nm, re.I):
                    nm = ""
                q = resample(r[:, ::-1], 80)
                shore.append((nm, np.unique(np.round(q * SHORE).astype(np.int32), axis=0)))
                if nm:
                    names.append((float(r[:, 1].mean()), float(r[:, 0].mean()), nm, "lake", 0 if max(np.ptp(r[:, 1]) * 111, np.ptp(r[:, 0]) * 70) > 7 else -1, []))
    pickle.dump((areas, names, shore), open(f"{WORK}/areas-{os.path.basename(path)}.pkl", "wb"))
    print(f"{len(areas)} areas, {len(names)} peaks and lakes")


def km_len(p):
    k = math.cos(math.radians(float(p[0, 0]))) * 111.32
    return float(np.hypot(np.diff(p[:, 0]) * 110.57, np.diff(p[:, 1]) * k).sum())


def chains(ways):
    """Ways joined end to end: every piece of a named road, and unnamed pieces that lead only into each other."""
    key = lambda q: (round(q[0] * 1e5), round(q[1] * 1e5))
    ends, deg = defaultdict(list), defaultdict(int)
    for i, w in enumerate(ways):
        for e in (0, -1):
            k = key(w[3][e])
            ends[(w[0], k)].append(i)
            deg[k] += 1
    parent = list(range(len(ways)))

    def find(i):
        while parent[i] != i:
            parent[i] = parent[parent[i]]
            i = parent[i]
        return i
    for (name, k), ii in ends.items():
        if name or (len(ii) == 2 and deg[k] == 2):
            for j in ii[1:]:
                parent[find(j)] = find(ii[0])
    groups = defaultdict(list)
    for i in range(len(ways)):
        groups[find(i)].append(i)
    # a named road's points, so an unnamed one can say which road it leaves from
    at = {}
    for w in ways:
        if w[0]:
            for q in w[3]:
                at[key(q)] = w[0]
    out = []
    for ii in groups.values():
        # the longest way through the group, end to end (branches of the same name are left out)
        adj = defaultdict(list)
        for i in ii:
            a, b = key(ways[i][3][0]), key(ways[i][3][-1])
            d = km_len(ways[i][3])
            adj[a].append((b, i, d))
            adj[b].append((a, i, d))

        def far(src):
            seen, st, best = {src: (0.0, None, None)}, [src], src
            while st:
                u = st.pop()
                for v, i, d in adj[u]:
                    if v not in seen:
                        seen[v] = (seen[u][0] + d, u, i)
                        st.append(v)
                        if seen[v][0] > seen[best][0]:
                            best = v
            return best, seen
        a, _ = far(next(iter(adj)))
        b, seen = far(a)
        seq, u = [], b
        while seen[u][1] is not None:
            seq.append((seen[u][2], seen[u][1]))
            u = seen[u][1]
        if not seq:                       # a ring, or one way back to itself
            seq = [(ii[0], key(ways[ii[0]][3][0]))]
        pts, rr, trk = [], [], 0
        for i, frm in reversed(seq):
            g = ways[i][3]
            if key(g[0]) != frm:
                g = g[::-1]
            pts.append(g if not pts else g[1:])
            rr.append((ways[i][1], km_len(g)))
            trk += ways[i][2]
        p = np.concatenate(pts)
        L = km_len(p)
        if L < MIN_KM:
            continue
        name = ways[ii[0]][0]
        off = "" if name else at.get(key(p[0])) or at.get(key(p[-1])) or ""
        said = [(r, d) for r, d in rr if r]
        rg = round(sum(r * d for r, d in said) / sum(d for _, d in said)) if said and sum(d for _, d in said) > L * 0.3 else 0
        out.append({"n": name, "off": off, "r": rg, "trk": trk > len(seq) / 2, "p": p, "km": L})
    return out


def resample(p, step=STEP):
    k = math.cos(math.radians(float(p[0, 0]))) * 111320
    d = np.concatenate([[0], np.cumsum(np.hypot(np.diff(p[:, 0]) * 110570, np.diff(p[:, 1]) * k))])
    n = max(2, int(d[-1] // step) + 1)
    s = np.linspace(0, d[-1], n)
    return np.stack([np.interp(s, d, p[:, 0]), np.interp(s, d, p[:, 1])], 1)


# ---------- 2. the ground: heights and land cover ----------
def dem_tile(x, y):
    from PIL import Image
    f = f"{WORK}/dem/{x}_{y}.png"
    if not os.path.exists(f):
        os.makedirs(f"{WORK}/dem", exist_ok=True)
        for go in range(5):
            try:
                with urllib.request.urlopen(f"https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{Z}/{x}/{y}.png", timeout=30) as r:
                    b = r.read()
                break
            except Exception:
                if go == 4:
                    raise
                time.sleep(2 * go + 1)
        tmp = f"{f}.{os.getpid()}.{threading.get_ident()}"      # two squares can want the same tile
        with open(tmp, "wb") as o:
            o.write(b)
        os.replace(tmp, f)
    a = np.asarray(Image.open(f).convert("RGB")).astype(np.float32)
    return a[..., 0] * 256 + a[..., 1] + a[..., 2] / 256 - 32768


def merc(lat, lon):
    n = 2 ** Z * 256
    return (np.asarray(lon) + 180) / 360 * n, (1 - np.arcsinh(np.tan(np.radians(lat))) / np.pi) / 2 * n


class Ground:
    def __init__(self, s, w, n, e):
        x0, y0 = merc(n, w)
        x1, y1 = merc(s, e)
        tx0, ty0, tx1, ty1 = int(x0 // 256), int(y0 // 256), int(x1 // 256), int(y1 // 256)
        self.ox, self.oy = tx0 * 256, ty0 * 256
        self.h = np.zeros(((ty1 - ty0 + 1) * 256, (tx1 - tx0 + 1) * 256), np.float32)
        jobs = [(x, y) for x in range(tx0, tx1 + 1) for y in range(ty0, ty1 + 1)]
        with cf.ThreadPoolExecutor(24) as ex:
            for (x, y), a in zip(jobs, ex.map(lambda q: dem_tile(*q), jobs)):
                self.h[(y - ty0) * 256:(y - ty0 + 1) * 256, (x - tx0) * 256:(x - tx0 + 1) * 256] = a
        self.box = (s, w, n, e)
        self.lc = self.cover(s, w, n, e)

    def cover(self, s, w, n, e):
        """ESA WorldCover classes at about 40 m (10 tree, 20 shrub, 30 grass, 50 built, 60 bare, 70 ice, 80 water, 100 moss)."""
        import rasterio
        from rasterio.windows import Window
        self.cd = 4 / 12000
        H, W = int(round((n - s) / self.cd)), int(round((e - w) / self.cd))
        out = np.zeros((H, W), np.uint8)
        env = rasterio.Env(GDAL_DISABLE_READDIR_ON_OPEN="EMPTY_DIR", AWS_NO_SIGN_REQUEST="YES", GDAL_HTTP_MAX_RETRY=5, GDAL_HTTP_RETRY_DELAY=2, VSI_CACHE=True)
        with env:
            for la in range(int(math.floor(s / 3) * 3), int(math.ceil(n)), 3):
                for lo in range(int(math.floor(w / 3) * 3), int(math.ceil(e)), 3):
                    a, b, c, d = max(s, la), max(w, lo), min(n, la + 3), min(e, lo + 3)
                    if a >= c or b >= d:
                        continue
                    nm = f"{'N' if la >= 0 else 'S'}{abs(la):02d}{'E' if lo >= 0 else 'W'}{abs(lo):03d}"
                    url = f"/vsicurl/https://esa-worldcover.s3.eu-central-1.amazonaws.com/v200/2021/map/ESA_WorldCover_10m_2021_v200_{nm}_Map.tif"
                    try:
                        ds = rasterio.open(url)
                    except rasterio.errors.RasterioIOError as err:
                        if "404" in str(err) or "does not exist" in str(err):
                            continue          # all sea: no file
                        raise
                    with ds:
                        r0, r1 = int(round((n - c) / self.cd)), int(round((n - a) / self.cd))
                        c0, c1 = int(round((b - w) / self.cd)), int(round((d - w) / self.cd))
                        win = Window((b - lo) * 12000, (la + 3 - c) * 12000, (d - b) * 12000, (c - a) * 12000)
                        out[r0:r1, c0:c1] = ds.read(1, window=win, out_shape=(r1 - r0, c1 - c0))
        return out

    def elev(self, lat, lon):
        x, y = merc(lat, lon)
        x, y = x - self.ox - .5, y - self.oy - .5
        i, j = np.clip(np.floor(y).astype(int), 0, self.h.shape[0] - 2), np.clip(np.floor(x).astype(int), 0, self.h.shape[1] - 2)
        fy, fx = np.clip(y - i, 0, 1), np.clip(x - j, 0, 1)
        h = self.h
        return (h[i, j] * (1 - fy) + h[i + 1, j] * fy) * (1 - fx) + (h[i, j + 1] * (1 - fy) + h[i + 1, j + 1] * fy) * fx

    def cls(self, lat, lon):
        s, w, n, e = self.box
        i = np.clip(((n - lat) / self.cd).astype(int), 0, self.lc.shape[0] - 1)
        j = np.clip(((lon - w) / self.cd).astype(int), 0, self.lc.shape[1] - 1)
        return self.lc[i, j]

    def treelines(self):
        """Where the forest ends, on a 0.1 degree grid: going down from the highest ground within about 0.25 degrees,
        the first 50 m step where 3 cells in 10 are trees. NaN = the highest ground is forest, or there are no mountains."""
        s, w, n, e = self.box
        g = 0.1
        la, lo = np.arange(s + g / 2, n, g), np.arange(w + g / 2, e, g)
        yy = np.arange(s, n, 0.0012)
        xx = np.arange(w, e, 0.0018)
        Y, X = np.meshgrid(yy, xx, indexing="ij")
        H, T = self.elev(Y, X), self.cls(Y, X)
        out = np.full((len(la), len(lo)), np.nan)
        for a, y in enumerate(la):
            i0, i1 = np.searchsorted(yy, [y - .2, y + .2])
            for b, x in enumerate(lo):
                j0, j1 = np.searchsorted(xx, [x - .3, x + .3])
                h, t = H[i0:i1, j0:j1].ravel(), T[i0:i1, j0:j1].ravel()
                ok = (t != 0) & (t != 80)
                h, t = h[ok], t[ok] == 10
                if len(h) < 500 or np.percentile(h, 99) - np.percentile(h, 5) < 300 or t.mean() < .03:
                    continue
                q = np.floor(h / 50).astype(int)
                lo_q = q.min()
                cnt, tr = np.bincount(q - lo_q), np.bincount(q - lo_q, t)
                run = None
                for k in range(len(cnt) - 1, -1, -1):
                    if cnt[k] < 25:
                        continue
                    if tr[k] / cnt[k] >= .3:
                        run = k
                        break
                top = max(k for k in range(len(cnt)) if cnt[k] >= 25) if (cnt >= 25).any() else None
                if run is None or top is None or top - run < 2:     # the tops are forest
                    continue
                if (run + lo_q + 1) * 50 >= lowest_treeline(y, x):
                    out[a, b] = (run + lo_q + 1) * 50
        self.tl = (la, lo, out)

    def treeline(self, lat, lon):
        la, lo, t = self.tl
        i = np.clip(np.round((lat - la[0]) / .1).astype(int), 0, len(la) - 1)
        j = np.clip(np.round((lon - lo[0]) / .1).astype(int), 0, len(lo) - 1)
        return t[i, j]


def lowest_treeline(la, lo):
    """No real treeline is below this (m): farmland and prairie on a hill end the forest too, and aren't alpine."""
    if la >= 59 or (la >= 55 and lo > -80):     # the North, where the forest ends by latitude
        return 0
    if la >= 54 and -124 < lo < -119:            # the Peace country's farms
        return 1300
    if lo < -120:                                # the Coast Mountains, lower the wetter it is
        return 800
    if lo < -113.4:                              # the Interior and the Rockies: 2,000 m and more in the south
        return 1700 if la < 54 else 1300
    if lo < -95:                                 # the Prairies have none
        return 1e9
    return 350 if lo > -62 else 800              # Newfoundland, Labrador and Cape Breton's barrens; the Chic-Chocs and Charlevoix


AZ = np.radians(np.arange(0, 360, 15))
DIST = np.array([150, 300, 500, 800, 1200, 1800, 2700, 4000, 5500, 7500, 10000, 13000], float)


def measure(G, P):
    """Every number of every point (P: n x 2 lat, lon)."""
    lat, lon = P[:, 0], P[:, 1]
    ky, kx = 1 / 110570, 1 / (111320 * np.cos(np.radians(lat)))
    e = G.elev(lat, lon)
    at = lambda az, d: (lat + math.cos(az) * d * ky, lon + math.sin(az) * d * kx)
    # ridge: on some line across, the ground drops on both sides
    rid = np.full(len(P), -999.0)
    for d, need in ((400, 45.0), (700, 75.0)):
        best = np.full(len(P), -999.0)
        for az in AZ[:12]:
            a, b = e - G.elev(*at(az, d)), e - G.elev(*at(az + math.pi, d))
            best = np.maximum(best, np.minimum(a, b))
        rid = np.maximum(rid, best / need)
    # high in its own surroundings too, so a hump on a valley side isn't a ridge
    ring = np.stack([G.elev(*at(az, 1200)) for az in AZ[::3]])
    ridge = (rid >= 1) & ((ring < e).mean(0) >= .6)
    tree = np.mean([G.cls(*at(az, d)) == 10 for az in AZ[::3] for d in (80, 200)], 0)
    water = np.max([G.cls(*at(az, d)) == 80 for az in AZ[::2] for d in (60, 120)], 0)
    # the sea: water at sea level that goes on for 4 km some way out (a river that wide is the St. Lawrence)
    # (the St. Lawrence below Québec City is a few metres higher in the height tiles)
    level = np.where((lat > 46.8) & (lat < 48.3) & (lon > -71.2) & (lon < -69), 8, 2)
    sealike = lambda h, c: ((c == 80) & (h <= level)) | ((c == 0) & (h <= 0))
    wide = np.zeros(len(P), bool)
    for az in AZ:
        w = np.ones(len(P), bool)
        for d in (600, 1200, 2000, 3000, 4000):
            q = at(az, d)
            w &= sealike(G.elev(*q), G.cls(*q))
        wide |= w
    beside = np.max([sealike(G.elev(*at(az, d)), G.cls(*at(az, d))) for az in AZ[::2] for d in (60, 150, 250)], 0).astype(bool)
    # the view: standing on the road, 24 ways, 13 km out
    far, rel_hi, rel_lo, ice = np.zeros(len(P)), np.full(len(P), -1e4), np.full(len(P), 1e4), np.zeros(len(P))
    wet, salt = np.zeros(len(P)), np.zeros(len(P))
    for az in AZ:
        hor = np.full(len(P), -9.0)
        seen_far = np.zeros(len(P), bool)
        blue = np.zeros(len(P))
        for d in DIST:
            la, lo = at(az, d)
            h, c = G.elev(la, lo), G.cls(la, lo)
            top = h + np.where((c == 10) & (d <= 1200), 12.0, 0.0)     # trees close by hide what is behind them
            drop = d * d / (2 * 7.4e6)
            ang, angt = (h - drop - e - 2) / d, (top - drop - e - 2) / d
            vis = ang >= hor
            hor = np.maximum(hor, angt)
            s = sealike(h, c)
            blue += vis & s & (d >= 1200)
            if 500 <= d <= 7500:
                wet += vis & (c == 80) & ~s
            if d >= 2500:
                seen_far |= vis & (d >= 4000)
                rel_hi = np.where(vis, np.maximum(rel_hi, h), rel_hi)
                rel_lo = np.where(vis, np.minimum(rel_lo, h), rel_lo)
                ice += vis & (c == 70)
        far += seen_far
        salt += blue >= 3          # the sea in sight over 3 km or so, not a pond by the shore
    far /= len(AZ)
    # roadside trees: a road cut lets some of the view through
    far = far * (1 - .5 * np.clip((tree - .4) / .6, 0, 1))
    relief = np.where(rel_hi > -1e4, rel_hi - rel_lo, 0)
    view = 100 * np.clip(far / .6, 0, 1) * np.clip(relief / 1100, 0, 1) ** .6
    tl = G.treeline(lat, lon)
    with np.errstate(invalid="ignore"):
        alp = (e >= tl) & (tree < .5)
        sub = (e >= tl - 300) & ~alp
    return {"e": e, "below": np.where(rel_lo < 1e4, np.maximum(e - rel_lo, 0), 0), "ridge": ridge, "alp": alp, "sub": sub, "view": view, "ice": ice >= 2, "sea": beside & wide, "seav": (salt >= 2) & (tree < .7), "wetv": (wet >= 5) & (tree < .7), "water": water.astype(bool), "tree": tree}


# ---------- 3. one line per road ----------
def runs(m, gap=3):
    """The pieces where m is true, short breaks (gap points) joined: [(from, to)]."""
    out, i, n = [], 0, len(m)
    while i < n:
        if not m[i]:
            i += 1
            continue
        j = last = i
        while j < n and j - last <= gap:
            if m[j]:
                last = j
            j += 1
        out.append((i, last))
        i = last + 1
    return out


def poly6(p):
    """Encoded polyline, 5 decimals."""
    out, pl, pn = [], 0, 0
    for la, lo in p:
        for v, pv in ((round(la * 1e5), pl), (round(lo * 1e5), pn)):
            d = v - pv
            d = ~(d << 1) if d < 0 else d << 1
            while d >= 32:
                out.append(chr((32 | (d & 31)) + 63))
                d >>= 5
            out.append(chr(d + 63))
        pl, pn = round(la * 1e5), round(lo * 1e5)
    return "".join(out)


def thin(p, tol):
    k = math.cos(math.radians(float(p[0, 0]))) * 111320
    xy = np.stack([p[:, 1] * k, p[:, 0] * 110570], 1)
    keep = np.zeros(len(p), bool)
    keep[[0, -1]] = True
    st = [(0, len(p) - 1)]
    while st:
        a, b = st.pop()
        if b - a < 2:
            continue
        d = xy[b] - xy[a]
        L = np.hypot(*d) or 1
        q = xy[a + 1:b] - xy[a]
        dist = np.abs(q[:, 0] * d[1] - q[:, 1] * d[0]) / L if L > 1 else np.hypot(q[:, 0], q[:, 1])
        i = int(dist.argmax())
        if dist[i] > tol:
            keep[a + 1 + i] = True
            st += [(a, a + 1 + i), (a + 1 + i, b)]
    return p[keep]


def smooth(v, k):
    return np.convolve(np.pad(v, k, mode="edge"), np.ones(2 * k + 1) / (2 * k + 1), "valid")


def describe(road, P, M):
    n = len(P)
    km = road["km"]
    s = km / max(1, n - 1)
    e = smooth(M["e"], 1)
    ln = lambda rs: sum(b - a + 1 for a, b in rs) * s
    f, seg = {}, {}

    def put(k, m, least, gap=3):
        rs = [r for r in runs(m, gap) if (r[1] - r[0] + 1) * s >= .3]
        L = min(ln(rs), km)
        if L >= least:
            f[k] = round(L, 1)
            a, b = max(rs, key=lambda r: r[1] - r[0])
            seg[k] = [int(a), int(b)]
    put("rg", M["ridge"], .45)
    put("al", M["alp"], .45)
    put("su", M["sub"], .6)
    put("wa", M["water"], .6)
    put("lk", M["lake"], .45)
    put("se", M["sea"], .6)
    put("sv", M["seav"], .45)
    put("wv", M["wetv"], .45)
    put("ic", M["ice"] & (M["view"] >= 25), .45)
    v = smooth(M["view"], 3)
    f["vw"] = int(round(float(np.sort(v)[-max(1, int(min(n, 2000 / STEP))):].mean())))     # the best 2 km of it
    # how far below the road the land in sight goes: a look down from a mountainside, not up from a valley floor
    f["dn"] = int(round(float(np.sort(M["below"])[-max(1, int(min(n, 2000 / STEP))):].mean()) / 50) * 50)
    put("vk", (v >= 45) & (M["below"] >= min(250, f["dn"])), .45)
    f["el"] = [int(round(e.min() / 10) * 10), int(round(e.max() / 10) * 10)]
    d = np.diff(smooth(M["e"], 3))
    f["up"] = int(round(max(d[d > 0].sum(), -d[d < 0].sum()) / 10) * 10)
    i = int(e.argmax())
    if 2 < i < n - 3 and e[i] - e[0] >= 200 and e[i] - e[-1] >= 200 and not (seg.get("rg") and f["rg"] > km * .5):
        f["ps"] = i
    f["op"] = int(round(100 * float((M["tree"] < .35).mean())))
    return f, seg


def worth(f):
    return (min(f.get("rg", 0), 6) * 9 + min(f.get("al", 0), 6) * 9 + min(f.get("su", 0), 10) * 3 + f["vw"] * (.25 + .5 * min(f["dn"], 700) / 700) + min(f.get("wa", 0), 8) * 4
            + min(f.get("ic", 0), 4) * 5 + (18 if "ps" in f else 0) + min(f["up"], 1500) / 60)


def in_ring(p, r):
    y, x = p
    a, b = r[:, 0], r[:, 1]
    c, d = np.roll(a, 1), np.roll(b, 1)
    hit = (a > y) != (c > y)
    with np.errstate(divide="ignore", invalid="ignore"):
        return bool((hit & (x < (d - b) * (y - a) / (c - a) + b)).sum() % 2)


class Near:
    """Things by place: the nearest within r km."""
    def __init__(self, items):
        self.g = defaultdict(list)
        for it in items:
            self.g[(int(it[0] * 20), int(it[1] * 20))].append(it)

    def find(self, la, lo, r, kind=None):
        k = math.cos(math.radians(la)) * 111.32
        c = []
        for i in range(int(la * 20) - 1, int(la * 20) + 2):
            for j in range(int(lo * 20) - 1, int(lo * 20) + 2):
                for it in self.g.get((i, j), ()):
                    if kind and it[3] != kind:
                        continue
                    d = math.hypot((it[0] - la) * 110.57, (it[1] - lo) * k)
                    if d <= r:
                        c.append((d, it))
        return min(c, key=lambda q: q[0]) if c else None


def load_places(moto_dir):
    spots = []
    for f, kind in (("sight", None), ("hot", "hot"), ("camp", "camp")):
        p = f"{moto_dir}/{f}.json"
        if not os.path.exists(p):
            print(f"No {p}: roads won't say what is on them")
            continue
        for x in json.load(open(p))["list"]:
            nm = next((v for v in x[2:3] if isinstance(v, str)), "")
            k = kind or (x[3] if len(x) > 3 else "view")
            spots.append((float(x[0]), float(x[1]), nm[:50], k))
    return spots


def ended():
    """Cells (about 60 m) on a BC forest road whose tenure ended, less those on an active one: often deactivated."""
    act, ret = set(), set()
    for p in glob.glob(f"{ROOT}/data/roads-*.json") + glob.glob(f"{WORK}/roads-*.json"):
        for r in json.load(open(p)).get("ften") or []:
            g = np.asarray(r.get("g") or [], float).reshape(-1, 2)
            if len(g) < 2:
                continue
            q = resample(g) if km_len(g) > .15 else g
            m = np.concatenate([q, (q[1:] + q[:-1]) / 2])
            (ret if r.get("s") == "RETIRED" else act).update(map(tuple, np.round(m * [1600, 1000]).astype(int)))
    return ret - act


ONE = None
AROUND = sorted(((i, j) for i in range(-2, 3) for j in range(-2, 3)), key=lambda q: abs(q[0]) + abs(q[1]))


def run_one(bk):
    return ONE(bk)


def build(out):
    t0 = time.time()
    ways = []
    for p in sorted(glob.glob(f"{WORK}/part-*.pkl")):
        ways += pickle.load(open(p, "rb"))
    if not ways:
        sys.exit("No roads: run ingest first")
    # a road along a border is in both provinces' files
    seen, uniq = set(), []
    for w in ways:
        k = (w[3][0].tobytes(), w[3][-1].tobytes(), len(w[3]))
        if k not in seen:
            seen.add(k)
            uniq.append(w)
    roads = chains(uniq)
    print(f"{len(uniq)} ways, {len(roads)} roads of {MIN_KM} km or more, {time.time() - t0:.0f} s", flush=True)
    del ways, uniq
    areas, names, lakes = [], [], defaultdict(list)     # lakes: by square, so only the roads' own are looked up
    for p in glob.glob(f"{WORK}/areas-*.pkl"):
        a, b, c = pickle.load(open(p, "rb"))
        areas += a
        names += b
        for nm, q in c:
            (a0, b0), (a1, b1) = np.floor(q.min(0) / SHORE).astype(int), np.floor(q.max(0) / SHORE).astype(int)
            for i in range(a0, a1 + 1):
                for j in range(b0, b1 + 1):
                    lakes[(i, j)].append((nm, q))
    ag = defaultdict(list)
    for kind, r in areas:
        a0, b0 = r.min(0)
        a1, b1 = r.max(0)
        for i in range(int(math.floor(a0 * 5)), int(math.floor(a1 * 5)) + 1):
            for j in range(int(math.floor(b0 * 5)), int(math.floor(b1 * 5)) + 1):
                ag[(i, j)].append((kind, r, a0, b0, a1, b1))

    def shut(road):
        p = road["p"]
        for q in (p[len(p) // 2], p[0], p[-1]):
            hit = sum(1 for kind, r, a0, b0, a1, b1 in ag.get((int(math.floor(q[0] * 5)), int(math.floor(q[1] * 5))), ())
                      if (kind == "all" or road["trk"] or (kind == "park" and (not road["n"] or "trail" in road["n"].lower()))) and a0 <= q[0] <= a1 and b0 <= q[1] <= b1 and in_ring(q, r))
            if hit:
                return True
        return False
    things = Near([x for x in names if x[3] in {"mine", "tower", "gorge"}])
    town = [x for x in names if x[3] == "town" and x[2]] or [(0, 0, "", "town", 1, [])]
    towns = np.array([x[:2] for x in town], float)
    # Places to look around, for the words typed ("near Nelson"): no search server to wait for. [name, lat, lon, rank, other names]
    places = {}
    for x in names:
        if x[4] >= 0 and x[2] and x[3] in {"town", "lake"}:
            places.setdefault((x[2], round(x[0], 1), round(x[1], 1)), [x[2], round(x[0], 3), round(x[1], 3), x[4]] + ([x[5]] if x[5] else []))
    names = [x for x in names if x[3] in {"peak", "lake"}]
    named, spots, gone = Near(names), Near(load_places(os.environ.get("MOTO_DIR", f"{ROOT}/ca/moto"))), ended()
    box = [float(v) for v in os.environ["BBOX"].split(",")] if os.environ.get("BBOX") else None
    blocks = defaultdict(list)
    left = 0
    for r in roads:
        n = max(1, int(math.ceil(r["km"] / PIECE_KM - .2)))
        q = resample(r["p"])
        for a in range(n):
            pc = q[a * len(q) // n: (a + 1) * len(q) // n + (a + 1 < n)]
            if len(pc) < 5:
                continue
            m = pc[len(pc) // 2]
            if box and not (box[0] <= m[0] <= box[2] and box[1] <= m[1] <= box[3]):
                continue
            x = {**r, "p": pc, "km": r["km"] / n, "pc": a if n > 1 else None}
            if shut(x):
                left += 1
                continue
            blocks[(int(math.floor(m[0])), int(math.floor(m[1])))].append(x)
    print(f"{sum(map(len, blocks.values()))} pieces in {len(blocks)} squares, {left} left out (ski resorts, mines, parks' tracks)", flush=True)
    os.makedirs(out, exist_ok=True)
    index, high, total, t1 = {}, {}, 0, time.time()

    def one(bk):
        la, lo = bk
        rs = blocks[bk]
        ext = np.concatenate([r["p"] for r in rs])
        s, w = min(la, ext[:, 0].min()) - PAD, min(lo, ext[:, 1].min()) - PAD / math.cos(math.radians(la))
        n, e = max(la + 1, ext[:, 0].max()) + PAD, max(lo + 1, ext[:, 1].max()) + PAD / math.cos(math.radians(la))
        c = 4 / 12000
        s, w, n, e = math.floor(s / c) * c, math.floor(w / c) * c, math.ceil(n / c) * c, math.ceil(e / c) * c
        G = Ground(s, w, n, e)
        G.treelines()
        M = measure(G, ext)
        shore = {}
        for a in range(int(math.floor(s)), int(math.floor(n)) + 1):
            for b in range(int(math.floor(w)), int(math.floor(e)) + 1):
                for nm, q in lakes.get((a, b), ()):
                    for c0 in map(tuple, q):
                        shore[c0] = nm or shore.get(c0, "")
        ec = np.round(ext * SHORE).astype(np.int32)
        by = [next((shore[(a + i, b + j)] or "?" for i, j in AROUND if (a + i, b + j) in shore), None) for a, b in map(tuple, ec)] if shore else [None] * len(ext)
        M["lake"] = M["water"] & ~M["sea"] & np.array([x is not None for x in by])
        rows, i = [], 0
        for r in rs:
            j = i + len(r["p"])
            m = {k: v[i:j] for k, v in M.items()}
            lk = [x for x, on in zip(by[i:j], m["lake"]) if on and x != "?"]
            i = j
            f, seg = describe(r, r["p"], m)
            sc = worth(f)
            on = {}
            for q in r["p"][::3]:
                for kd, where in (("mine", things), ("tower", things), ("gorge", things), ("light", spots)):
                    if not on.get(kd):
                        h = where.find(q[0], q[1], .5, kd)
                        if h:
                            on[kd] = h[1][2]
            # Hills are smaller and views shorter in the East: a real stretch of ridge or shore counts by itself there.
            if not on and sc < 22 and f.get("rg", 0) < .8 and f.get("lk", 0) < .8 and f.get("wa", 0) < 1.5 and sc < (12 if bk[1] >= -96 else 22):
                continue
            p = r["p"]
            cells = list(map(tuple, np.round(p * [1600, 1000]).astype(int)))
            if gone and sum(q in gone for q in cells) > len(cells) * .4:
                f["ret"] = 1
            for q in p[::3]:
                for kd in ("fall", "hot", "camp", "view"):
                    if not on.get(kd):
                        h = spots.find(q[0], q[1], .5, kd)
                        if h:
                            on[kd] = h[1][2]      # "" = it has no name
            if "lk" in f and lk:
                on["lake"] = max(set(lk), key=lk.count)
            if on:
                f["on"] = on
            # the nearest town or village, in a straight line from the closest point of the road
            t = p[::10]
            f["rm"] = min(99, int(np.hypot((t[:, :1] - towns[None, :, 0]) * 110.57, (t[:, 1:] - towns[None, :, 1]) * 111.32 * math.cos(math.radians(la))).min()))
            nm = r["n"]
            if not nm:
                hi = p[int(m["e"].argmax())]
                h = named.find(hi[0], hi[1], 4)
                if h:
                    f["nr"] = h[1][2]
                else:
                    d = np.hypot((towns[:, 0] - hi[0]) * 110.57, (towns[:, 1] - hi[1]) * 111.32 * math.cos(math.radians(la)))
                    f["nr"] = town[int(d.argmin())][2] if d.min() <= 25 else ""
                if r["off"]:
                    f["of"] = r["off"]
            # stretches as fractions of the line, so they still fit the thinned line
            f["sg"] = {k: [round(a / (len(p) - 1), 3), round(b / (len(p) - 1), 3)] for k, (a, b) in seg.items()}
            if "ps" in f:
                f["ps"] = round(f["ps"] / (len(p) - 1), 3)
            rows.append((sc, {"n": nm, "km": round(r["km"], 1), "r": r["r"], "t": 1 if r["trk"] else 0, **f, "g": poly6(thin(p, 25))}))
        # the best overall, and the best for each thing asked, so a lake road isn't pushed out by ridges
        rows.sort(key=lambda q: -q[0])
        keep = {id(q[1]): q for q in rows[:KEEP_CELL]}
        for k in ("rg", "al", "su", "wa", "lk", "ic", "vw", "up", "se", "sv", "wv", "rm"):
            for q in sorted((q for q in rows if k in q[1]), key=lambda q: -q[1][k])[:25]:
                keep[id(q[1])] = q
        for q in rows:
            if q[1].get("on", {}).keys() & {"mine", "tower", "gorge", "light"}:
                keep[id(q[1])] = q
        res = [q[1] for q in sorted(keep.values(), key=lambda q: -q[0])]
        return bk, len(rs), res

    global ONE
    ONE = one
    # one process per square, a few at once (fork: they share the roads already read)
    with multiprocessing.get_context("fork").Pool(int(os.environ.get("AT_ONCE", "4")), maxtasksperchild=8) as ex:
        for k, (bk, had, res) in enumerate(ex.imap_unordered(run_one, sorted(blocks))):
            if res:
                name = f"{bk[0]}_{bk[1]}"
                json.dump({"v": 1, "roads": res}, open(f"{out}/{name}.json", "w"), ensure_ascii=False, separators=(",", ":"))
                index[name] = len(res)
                high[name] = max(q["el"][1] for q in res)
                total += len(res)
            if k % 20 == 0:
                print(f"{k + 1}/{len(blocks)} squares, {total} roads kept, {time.time() - t1:.0f} s", flush=True)
    json.dump({"v": 2, "built": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()), "cells": index, "hi": high}, open(f"{out}/index.json", "w"), separators=(",", ":"))
    json.dump({"v": 1, "places": sorted(places.values(), key=lambda x: -x[3])}, open(f"{out}/places.json", "w"), ensure_ascii=False, separators=(",", ":"))
    print(f"Done: {len(places)} places, {total} roads in {len(index)} squares, {time.time() - t0:.0f} s")
    if not box and total < 3000:
        sys.exit("Too few roads: something went wrong, nothing to save")


if __name__ == "__main__":
    cmd = sys.argv[1] if len(sys.argv) > 1 else ""
    if cmd == "ingest":
        ingest(sys.argv[2], sys.stdin)
    elif cmd == "zones":
        ingest_zones(sys.argv[2], sys.argv[3:])
    elif cmd == "areas":
        ingest_areas(sys.argv[2])
    elif cmd == "build":
        build(sys.argv[2])
    else:
        sys.exit(__doc__)
