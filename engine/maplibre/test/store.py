#!/usr/bin/env python3
# store-size.patch: the map store's size at app start, the engine's own query against the patched one, both read out of
# the engine's source, on a full store (500 MB) with and without a saved area. The patched one must come within 6% and read
# at least 10 times less with no saved area. Fails on the original (alex 2026-12-23: "Map load slowly", 3D blank).
# Usage: store.py original.cpp patched.cpp    (Python's own sqlite3 only)
import os, random, re, sqlite3, sys, tempfile, time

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
    # Saved areas only (Fable's second look, 2026-12-23): the engine counts 0 kept bytes there, so the patched size is
    # all estimate error. Never more than 60 bytes a saved tile counted as kept (that could fill the cap and drop every
    # kept tile), and never more than 150 bytes a tile under (the store would grow past its cap by that much).
    for lo, hi, url, n in ((50, 300, kinds[0][0], 60000), (1000, 4000, kinds[0][0], 30000), (4100, 9000, kinds[3][0], 12000), (5000, 30000, kinds[1][0], 6000), (80000, 130000, kinds[3][0], 1500)):
        p = os.path.join(t, f"saved-{lo}.db"); d = sqlite3.connect(p, isolation_level=None)
        d.execute("PRAGMA auto_vacuum=INCREMENTAL"); d.executescript(schema()); d.execute("INSERT INTO regions(definition) VALUES('{}')"); d.execute("BEGIN")
        for i in range(n):
            size = random.randint(lo, hi); o = random.randint(0, len(blob) - size)
            c = d.execute("INSERT INTO tiles(url_template,pixel_ratio,z,x,y,expires,etag,data,compressed,accessed,must_revalidate) VALUES(?,1,15,?,?,1800000000,'\"abc123\"',?,0,?,0)",
                          (url, i, random.randint(0, 16000), blob[o:o + size], 1790000000 + i))
            d.execute("INSERT INTO region_tiles VALUES(1,?)", (c.lastrowid,))
        d.execute("COMMIT"); d.close()
        c = sqlite3.connect(p, isolation_level=None); v = c.execute(query(new)).fetchone()[0] or 0
        if pages:
            g = lambda k: c.execute("PRAGMA " + k).fetchone()[0]; v = g("page_size") * (g("page_count") - g("freelist_count")) - v
        c.close(); per = v / n
        print(f"saved only, {n} tiles of {lo}-{hi} B: patched kept size {v / 1e6:+.1f} MB ({per:+.0f} B a tile)")
        if per > 60 or per < -150: bad.append(f"saved only, {lo}-{hi} B tiles: {per:+.0f} B a tile counted as kept")
print("\n".join("✗ " + b for b in bad) or "✓ store size")
sys.exit(1 if bad else 0)
