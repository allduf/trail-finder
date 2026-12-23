#!/usr/bin/env python3
# store-size.patch: the map store's size at app start, the engine's own query against the patched one, both read out of
# the engine's source, on a full store (500 MB) with and without a saved area. The patched one must come within 6% and read
# at least 10 times less with no saved area. Fails on the original (alex 2026-12-23: "Map load slowly", 3D blank).
# Usage: store.py original.cpp patched.cpp    (Python's own sqlite3 only)
import math, os, random, re, sqlite3, sys, tempfile, time

def body(path):
    s = open(path).read(); i = s.index("OfflineDatabase::initAmbientCacheSize()"); return s[i:s.index("return nullptr;", i)]
def query(path):
    b = body(path); i = b.index("getStatement("); return "".join(re.findall(r'"(.*?)"', b[i:b.index(") };", i)]))
def schema():
    return open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "store-schema.sql")).read()
def reads():
    m = open("/proc/self/io").read(); return int(re.search(r"syscr: (\d+)", m)[1])

orig, new = sys.argv[1], sys.argv[2]
pages = "freelist_count" in body(new)
random.seed(1); bad = []
with tempfile.TemporaryDirectory() as t:
    p = os.path.join(t, "cache.db"); d = sqlite3.connect(p, isolation_level=None)
    d.execute("PRAGMA auto_vacuum=INCREMENTAL"); d.executescript(schema()); blob = os.urandom(1 << 20)
    kinds = [("https://a/{z}/{x}/{y}", 5, 13), ("https://b/{z}/{x}/{y}", 8, 20), ("https://heights/{z}/{x}/{y}", 80, 130), ("https://c/{z}/{y}/{x}?token=" + "A" * 90, 10, 20)]
    def fill(mb, region=None):
        n = tot = 0; d.execute("BEGIN")
        while tot < mb * 1e6:
            u, lo, hi = random.choices(kinds, (35, 30, 8, 27))[0]; size = random.randint(lo * 1024, hi * 1024); o = random.randint(0, len(blob) - size)
            c = d.execute("INSERT INTO tiles(url_template,pixel_ratio,z,x,y,expires,etag,data,compressed,accessed,must_revalidate) VALUES(?,1,?,?,?,1800000000,'\"abc123\"',?,0,?,0)",
                          (u, 15 if region else 14, n, random.randint(0, 16000), blob[o:o + size], 1790000000 + n // 20))
            if region: d.execute("INSERT INTO region_tiles VALUES(?,?)", (region, c.lastrowid))
            n += 1; tot += size
        d.execute("COMMIT")
    def ask(path, paged):
        c = sqlite3.connect(p, isolation_level=None); r = reads(); t0 = time.time(); v = c.execute(query(path)).fetchone()[0] or 0
        if paged:
            g = lambda k: c.execute("PRAGMA " + k).fetchone()[0]; v = max(g("page_size") * (g("page_count") - g("freelist_count")) - v, 0)
        out = (v, reads() - r, time.time() - t0); c.close(); return out
    for name, more in (("no saved area", None), ("a 100 MB saved area", 100)):
        if more: d.execute("INSERT INTO regions(definition) VALUES('{}')"); fill(more, 1)
        else: fill(500)
        a, b = ask(orig, False), ask(new, pages)
        print(f"{name}: engine {a[0] / 1e6:.0f} MB in {a[1]} reads ({a[2]:.2f} s), patched {b[0] / 1e6:.0f} MB in {b[1]} reads ({b[2]:.2f} s)")
        if abs(b[0] - a[0]) > 0.06 * a[0]: bad.append(f"{name}: the size is off by more than 6%")
        if b[1] * (4 if more else 10) > a[1]: bad.append(f"{name}: still reads the whole store")
    d.close()
    # Saved areas only (two second looks, 2026-12-23): the engine counts 0 kept bytes there, so the patched size is all
    # estimate error. A saved tile must never count as kept (too high a kept size can make evict() drop every kept tile
    # and refuse new ones), and at most 2.5 KB a tile under (the store can then grow past its cap by that much). The first
    # try's flat 900 B was off by -729 to +1,736 B a tile here. Shapes: tile lengths in bands, fixed (worst packing),
    # skewed, long etags, random order, two areas sharing tiles, resources, and saved rows left among evicted kept ones.
    E = '"' + "a" * 32 + '"'
    def saved(name, n, size, url=kinds[0][0], etag='"abc123"', modified=None, rnd=False, areas=1, res=False, among=0):
        p = os.path.join(t, "saved.db")
        if os.path.exists(p): os.remove(p)
        d = sqlite3.connect(p, isolation_level=None); d.execute("PRAGMA auto_vacuum=INCREMENTAL"); d.executescript(schema())
        for a in range(areas): d.execute("INSERT INTO regions(definition) VALUES('{}')")
        d.execute("BEGIN")
        for i in range(n * (among + 1)):
            keep = among == 0 or i % (among + 1) == 0; l = size() if keep else random.randint(5000, 20000); o = random.randint(0, len(blob) - l)
            if res:
                c = d.execute("INSERT INTO resources(url,kind,expires,modified,etag,data,compressed,accessed,must_revalidate) VALUES(?,4,1800000000,?,?,?,0,?,0)",
                              (f"https://fonts/{i}/{random.randint(0, 10 ** 7)}.pbf", modified, etag, blob[o:o + l], 1790000000 + i))
                for a in range(areas): d.execute("INSERT INTO region_resources VALUES(?,?)", (a + 1, c.lastrowid))
                continue
            z = random.randint(8, 14) if rnd else 15; x = random.randint(0, 1 << z) if rnd else i
            c = d.execute("INSERT OR IGNORE INTO tiles(url_template,pixel_ratio,z,x,y,expires,modified,etag,data,compressed,accessed,must_revalidate) VALUES(?,1,?,?,?,1800000000,?,?,?,0,?,0)",
                          (url, z, x, random.randint(0, 16000), modified, etag, blob[o:o + l], 1790000000 + i))
            if keep:
                for a in range(areas): d.execute("INSERT OR IGNORE INTO region_tiles VALUES(?,?)", (a + 1, c.lastrowid))
        d.execute("COMMIT")
        if among: d.execute("DELETE FROM tiles WHERE id NOT IN (SELECT tile_id FROM region_tiles)"); d.execute("PRAGMA incremental_vacuum")
        d.close(); c = sqlite3.connect(p, isolation_level=None); v = c.execute(query(new)).fetchone()[0] or 0
        if pages:
            g = lambda k: c.execute("PRAGMA " + k).fetchone()[0]; v = g("page_size") * (g("page_count") - g("freelist_count")) - v
        c.close(); return v / n
    U = lambda lo, hi: (lambda: random.randint(lo, hi))
    shapes = [(f"{lo}-{hi} B", 8000, U(lo, hi), {}) for lo, hi in ((50, 300), (1000, 4000), (4100, 9000), (5000, 30000))]
    shapes += [("80-130 KB", 600, U(80000, 130000), {})]
    shapes += [(f"all {l} B", 3000, U(l, l), {"etag": E, "modified": 1766000000}) for l in (999, 1999, 2500, 3900, 5999, 6000, 8000, 12000, 40000, 200000)]
    shapes += [(f"skewed, middle {m} B", 8000, (lambda m, s: lambda: max(60, int(random.lognormvariate(math.log(m), s))))(m, s), {"etag": E, "modified": 1766000000})
               for m, s in ((2300, 0.15), (2300, 0.3), (6300, 0.1), (800, 0.5), (15000, 0.6))]
    shapes += [("1-4 KB, long address, random order", 8000, U(1000, 4000), {"etag": E, "modified": 1766000000, "rnd": True, "url": kinds[3][0]}),
               ("4-9 KB, two areas", 6000, U(4100, 9000), {"areas": 2}), ("50-300 B resources", 6000, U(50, 300), {"res": True}),
               ("1-4 KB resources", 3000, U(1000, 4000), {"res": True}), ("100-300 B among evicted", 3000, U(100, 300), {"among": 10}),
               ("2-3.9 KB among evicted", 3000, U(2000, 3900), {"among": 3})]
    worst = [0, -1e9]
    for name, n, size, kw in shapes:
        per = saved(name, n, size, **kw); worst = [min(worst[0], per), max(worst[1], per)]
        if per > 0 or per < -2500: bad.append(f"saved only, {name}: {per:+.0f} B a saved tile counted as kept")
    print(f"saved only, {len(shapes)} store shapes: {worst[0]:+.0f} to {worst[1]:+.0f} B a saved tile counted as kept")
print("\n".join("✗ " + b for b in bad) or "✓ store size")
sys.exit(1 if bad else 0)
