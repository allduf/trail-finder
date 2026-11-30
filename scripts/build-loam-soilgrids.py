# Local ground for the Loam index (data/loam-ground.json). Run by hand: the soil map changes rarely, so this is a one-off.
#   pip install rasterio numpy && python3 scripts/build-loam-soilgrids.py
# alex (Squamish, 2026-11-29): a trail at Loam index 62 rode as prime loam on the wet side; "every region should have
# the prime index at a different score based on the ground composition and how much water that ground can absorb".
# data/loam-soil.json gives each spot the weather model's own soil type (DWD ICON, coarse: Squamish and Whistler are both
# "sandy loam"). This reads ISRIC SoilGrids (250 m soil map, here its 1 km average; CC BY 4.0): sand, clay, organic carbon
# and stones in the top 15 cm, and works out how much water the real ground holds between wilting point and field
# capacity (Saxton and Rawls 2006, stones hold none). Ground that holds less water than the usual ground in Canada (the
# middle value of this map) drains sooner, so it stays prime at a higher reading: the index there is moved down, and up
# for ground that holds more. (Compared with the middle value, not the model's soil type: the map's water holding hardly
# follows the model's types, so that would move nearly all of Canada down.) SoilGrids reads Squamish (Diamond Head) about
# 9% under Whistler, as alex found; the size of the move (K) is a first estimate, and rider reports
# (scripts/build-loam-tune.mjs, data/loam-calibration.json) correct it per zone. Every 0.1 degrees (the same grid as data/loam-soil.json), to keep the file small.
# Each spot is one letter: "A" + (move + 10), so "K" is no move; "." where SoilGrids has no soil (water, ice, rock).
# Needs files.isric.org (the cloud container reaches it; set CURL_CA_BUNDLE if a proxy is in the way).
import json
import numpy as np, rasterio
from rasterio.warp import transform

SRC = "/vsicurl/https://files.isric.org/soilgrids/latest/data_aggregated/1000m/{p}/{p}_{d}_mean_1000.tif"
LAT0, LAT1, LON0, LON1, STEP = 41.5, 60.0, -141.0, -52.0, 0.1
K = 30       # index points for ground holding 100% more (or less) water than the middle value: 10% is 3 points
MAX = 4      # never move the number more than this from soil alone

def awc(S, C, OM, Rv):
    OM = np.minimum(OM, 8.0)   # the equations hold up to 8% organic matter
    t15 = -0.024 * S + 0.487 * C + 0.006 * OM + 0.005 * S * OM - 0.013 * C * OM + 0.068 * S * C + 0.031
    wp = t15 + (0.14 * t15 - 0.02)
    t33 = -0.251 * S + 0.195 * C + 0.011 * OM + 0.006 * S * OM - 0.027 * C * OM + 0.452 * S * C + 0.299
    fc = t33 + (1.283 * t33 ** 2 - 0.374 * t33 - 0.015)
    return (fc - wp) * (1 - Rv)

lats = np.arange(LAT0, LAT1 + 1e-9, STEP)
lons = np.arange(LON0, LON1 + 1e-9, STEP)
A, B = np.meshgrid(lats, lons, indexing="ij")
# 5 x 5 points in each square, so each spot is the mean of its square (about 8 by 11 km), not one 1 km pixel.
off = np.array([-2, -1, 0, 1, 2]) * STEP / 5
pl = (A[..., None, None] + off[:, None] + 0 * off[None, :]).reshape(-1)
pn = (B[..., None, None] + 0 * off[:, None] + off[None, :]).reshape(-1)

def read(p, d):
    with rasterio.open(SRC.format(p=p, d=d)) as r:
        xs, ys = transform("EPSG:4326", r.crs, pn.tolist(), pl.tolist())
        xs, ys = np.array(xs), np.array(ys)
        win = rasterio.windows.from_bounds(xs.min(), ys.min(), xs.max(), ys.max(), r.transform).round_offsets().round_lengths()
        a = r.read(1, window=win).astype(float)
        a[a == r.nodata] = np.nan
        t = r.window_transform(win)
        col = np.floor((xs - t.c) / t.a).astype(int)
        row = np.floor((ys - t.f) / t.e).astype(int)
        ok = (row >= 0) & (row < a.shape[0]) & (col >= 0) & (col < a.shape[1])
        v = np.full(len(xs), np.nan)
        v[ok] = a[row[ok], col[ok]]
        print("read", p, d, a.shape)
        return np.nanmean(v.reshape(len(lats), len(lons), len(off) ** 2), axis=2)

def top(p):   # the top 15 cm, weighted toward the surface as the index is (0-5 cm and 5-15 cm)
    return (read(p, "0-5cm") * 5 + read(p, "5-15cm") * 4) / 9

S, C = top("sand") / 1000, top("clay") / 1000
OM = top("soc") / 100 * 1.72          # dg/kg of carbon to % organic matter
Rv = top("cfvo") / 1000                # volume of stones
real = awc(S, C, OM, Rv)

mid = float(np.nanmedian(real))
move = np.clip(np.round(K * (real - mid) / mid), -MAX, MAX)
rows = ["".join("." if np.isnan(m) else chr(ord("A") + int(m) + 10) for m in r) for r in move]
out = {"v": 1, "src": "ISRIC SoilGrids 2.0 (CC BY 4.0), 1 km average of the 250 m map; Saxton and Rawls 2006 water holding",
       "k": K, "mid": round(mid, 4), "lat0": LAT0, "lon0": LON0, "step": STEP, "rows": rows}
json.dump(out, open("data/loam-ground.json", "w"), separators=(",", ":"))
vals, n = np.unique(move[~np.isnan(move)], return_counts=True)
print("Wrote data/loam-ground.json:", dict(zip(vals.astype(int).tolist(), n.tolist())))
