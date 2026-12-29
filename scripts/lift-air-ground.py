# The ground's height under points, as the phones' native 3D map draws it (scripts/build-lift-air.mjs): Mapterhorn
# Terrarium 512 px tiles at zoom 12, the heights source and zoom of NativeBaseStyles.swift / TrailMapScreen.java, read
# between pixels the way the map does. Reads [[lng, lat], ...] as JSON on stdin, writes [height m, ...].
# Needs Python 3 with Pillow (WebP).
import io, json, math, sys, time, urllib.request
from PIL import Image

Z, SIZE = 12, 512
tiles = {}

def tile(x, y):
    k = (x, y)
    if k not in tiles:
        url = f"https://tiles.mapterhorn.com/{Z}/{x}/{y}.webp"
        for i in range(4):
            try:
                req = urllib.request.Request(url, headers={"User-Agent": "trail-finder lift data (https://github.com/allduf/trail-finder)"})
                im = Image.open(io.BytesIO(urllib.request.urlopen(req, timeout=30).read())).convert("RGB")
                tiles[k] = im.load()
                break
            except Exception:
                if i == 3: raise
                time.sleep(2 * 2 ** i)
    return tiles[k]

def at(px, py):
    t = tile(px // SIZE, py // SIZE)
    r, g, b = t[px % SIZE, py % SIZE]
    return r * 256 + g + b / 256 - 32768

def ground(lng, lat):
    n = 2 ** Z * SIZE
    s = math.sin(math.radians(lat))
    x = (lng + 180) / 360 * n - 0.5
    y = (0.5 - math.log((1 + s) / (1 - s)) / (4 * math.pi)) * n - 0.5
    x0, y0 = math.floor(x), math.floor(y)
    fx, fy = x - x0, y - y0
    return (at(x0, y0) * (1 - fx) * (1 - fy) + at(x0 + 1, y0) * fx * (1 - fy) +
            at(x0, y0 + 1) * (1 - fx) * fy + at(x0 + 1, y0 + 1) * fx * fy)

pts = json.load(sys.stdin)
json.dump([round(ground(p[0], p[1]), 1) for p in pts], sys.stdout)
