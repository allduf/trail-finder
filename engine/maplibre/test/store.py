#!/usr/bin/env python3
# store-size.patch: the map store's size at app start, the engine's own code against the patched one, both read out of
# the engine's source, on a full store (500 MB). With no saved area the patched size must come within 6% and read at least
# 100 times less; with a saved area it must be the engine's own sum, to the byte. Fails on the original (alex 2026-12-22:
# the first map 3-8 s late at each app start).
# Usage: store.py original.cpp patched.cpp    (Python's own sqlite3 only)
import os, random, re, sqlite3, sys, tempfile, time

def body(path):
    s = open(path).read(); i = s.index("OfflineDatabase::initAmbientCacheSize()"); return s[i:s.index("\n}\n", i)]
def queries(path):
    b = body(path); out = []; i = b.find("getStatement(")
    while i >= 0:
        out.append("".join(re.findall(r'"(.*?)"', b[i:b.index(") };", i)]))); i = b.find("getStatement(", i + 1)
    return out
def size(c, path):
    # The patched code: if its first query (any saved row?) answers 0, the size from the page counts; else the engine's sum.
    q = queries(path)
    if len(q) == 2 and "freelist_count" in body(path):
        assert q[0].startswith("SELECT EXISTS"), "the first query must only ask whether there is a saved row"
        if c.execute(q[0]).fetchone()[0] == 0:
            g = lambda k: c.execute("PRAGMA " + k).fetchone()[0]; return max(g("page_size") * (g("page_count") - g("freelist_count")), 0)
        q = q[1:]
    assert len(q) == 1, "unexpected queries in initAmbientCacheSize"
    return c.execute(q[0]).fetchone()[0] or 0
def schema():
    return open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "store-schema.sql")).read()
def reads():
    m = open("/proc/self/io").read(); return int(re.search(r"syscr: (\d+)", m)[1])

orig, new = sys.argv[1], sys.argv[2]
assert queries(orig)[0] in queries(new), "the engine's own sum changed in the patch"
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
    def ask(path):
        c = sqlite3.connect(p, isolation_level=None); r = reads(); t0 = time.time(); v = size(c, path)
        out = (v, reads() - r, time.time() - t0); c.close(); return out
    for name, more in (("no saved area", None), ("a 100 MB saved area", 100)):
        if more: d.execute("INSERT INTO regions(definition) VALUES('{}')"); fill(more, 1)
        else: fill(500)
        a, b = ask(orig), ask(new)
        print(f"{name}: engine {a[0] / 1e6:.0f} MB in {a[1]} reads ({a[2]:.2f} s), patched {b[0] / 1e6:.0f} MB in {b[1]} reads ({b[2]:.2f} s)")
        if more and b[0] != a[0]: bad.append(f"{name}: not the engine's own sum")
        if not more and abs(b[0] - a[0]) > 0.06 * a[0]: bad.append(f"{name}: the size is off by more than 6%")
        if not more and b[1] * 100 > a[1]: bad.append(f"{name}: still reads the whole store")
    # A saved area's tiles deleted again (the area deleted): back to the page counts, and no saved row left behind.
    d.execute("DELETE FROM region_tiles"); d.execute("DELETE FROM regions")
    a, b = ask(orig), ask(new)
    print(f"saved area deleted: engine {a[0] / 1e6:.0f} MB in {a[1]} reads, patched {b[0] / 1e6:.0f} MB in {b[1]} reads")
    if abs(b[0] - a[0]) > 0.06 * a[0] or b[1] * 100 > a[1]: bad.append("saved area deleted: not the page counts")
    # A saved font or style only (region_resources, no saved tile) still counts as a saved area.
    d.execute("INSERT INTO regions(definition) VALUES('{}')"); d.execute("INSERT INTO resources(url,kind,data,accessed) VALUES('https://f/0-255.pbf',4,x'00',1790000000)")
    d.execute("INSERT INTO region_resources VALUES(2,last_insert_rowid())")
    a, b = ask(orig), ask(new)
    if b[0] != a[0]: bad.append("a saved resource only: not the engine's own sum")
    d.close()
print("\n".join("✗ " + b for b in bad) or "✓ store size")
sys.exit(1 if bad else 0)
