#!/usr/bin/env python3
# store-size.patch: the map store's size at app start, the engine's own code against the patched one, both read out of
# the engine's source, on a full store (500 MB). With no saved area the patched size must come within 6%; with a saved
# area it must be the engine's own sum, to the byte, read from the patch's index. Both must read at least 100 times less
# (alex 2026-12-22: the first map 3-8 s late at each app start). Fails on the original.
# Usage: store.py original.cpp patched.cpp    (Python's own sqlite3 only)
import os, random, re, sqlite3, sys, tempfile, time

def body(path):
    s = open(path).read(); i = s.index("OfflineDatabase::initAmbientCacheSize()"); return s[i:s.index("\n}\n", i)]
def queries(path):
    b = body(path); out = []; i = b.find("getStatement(")
    while i >= 0:
        out.append("".join(re.findall(r'"(.*?)"', b[i:b.index(") };", i)]))); i = b.find("getStatement(", i + 1)
    return out
def indexes(path):
    # The patch's own indexes, made at the app's start (setMaximumAmbientCacheSize) when there is a saved row.
    s = open(path).read(); i = s.index("OfflineDatabase::setMaximumAmbientCacheSize("); b = s[i:s.index("\n}\n", i)]
    return ["".join(re.findall(r'"(.*?)"', x)) for x in re.findall(r"db->exec\((.*?)\);", b, re.S)]
def size(c, path, index=True):
    # The patched code: if its first query (any saved row?) answers 0, the size from the page counts; else the engine's sum.
    q = queries(path)
    if len(q) == 2 and "freelist_count" in body(path):
        assert q[0].startswith("SELECT EXISTS"), "the first query must only ask whether there is a saved row"
        if c.execute(q[0]).fetchone()[0] == 0:
            g = lambda k: c.execute("PRAGMA " + k).fetchone()[0]; return max(g("page_size") * (g("page_count") - g("freelist_count")), 0)
        q = q[1:]
        if index:
            for x in indexes(path): c.execute(x)
    assert len(q) == 1, "unexpected queries in initAmbientCacheSize"
    return c.execute(q[0]).fetchone()[0] or 0
def schema():
    return open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "store-schema.sql")).read()
def reads():
    m = open("/proc/self/io").read(); return int(re.search(r"syscr: (\d+)", m)[1])

orig, new = sys.argv[1], sys.argv[2]
acc = "+ IFNULL(LENGTH(accessed), 0) "   # 10 digits: counted as 10 in the patch, so reading a tile doesn't write the index
if queries(new)[-1] not in (queries(orig)[0], queries(orig)[0].replace(acc, "+ 10 ")): sys.exit("✗ the engine's own sum changed in the patch")
print("SQLite", sqlite3.sqlite_version)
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
    def ask(path, index=True):
        c = sqlite3.connect(p, isolation_level=None); r = reads(); t0 = time.time(); v = size(c, path, index)
        out = (v, reads() - r, time.time() - t0); c.close(); return out
    def both(name, saved, first=False):
        a = ask(orig)
        if first:
            m, b0 = ask(new, False), os.path.getsize(p)
            if m[0] != a[0]: bad.append(f"{name}: without the index (a full phone) not the engine's own sum")
            o = ask(new); print(f"{name}: the index made in {o[1]} reads ({o[2]:.2f} s; the engine's sum {a[2]:.2f} s), {(os.path.getsize(p) - b0) / 1e6:.1f} MB")
            if o[1] > a[1] * 2.2: bad.append(f"{name}: making the index reads the store more than twice")
        b = ask(new)
        print(f"{name}: engine {a[0] / 1e6:.1f} MB in {a[1]} reads ({a[2]:.2f} s), patched {b[0] / 1e6:.1f} MB in {b[1]} reads ({b[2]:.2f} s)")
        if saved and b[0] != a[0]: bad.append(f"{name}: not the engine's own sum")
        if not saved and abs(b[0] - a[0]) > 0.06 * a[0]: bad.append(f"{name}: the size is off by more than 6%")
        if a[1] > 5000 and b[1] * 100 > a[1]: bad.append(f"{name}: still reads the whole store")
    # Bytes written by reading 300 kept tiles writes (each one's "accessed"), and keeping 300 new ones.
    def writes(n):
        w = lambda: int(re.search(r"wchar: (\d+)", open("/proc/self/io").read())[1])
        a = w()
        for i in range(300): d.execute("UPDATE tiles SET accessed=? WHERE id=?", (1795000000 + n + i, 1 + n + i * 37))
        b = w()
        for i in range(300): d.execute("INSERT INTO tiles(url_template,pixel_ratio,z,x,y,data,accessed) VALUES('https://put',1,1,?,?,?,1795000000)", (i, n, blob[:12000]))
        return b - a, w() - b
    fill(500); both("no saved area", False)
    d.execute("INSERT INTO regions(definition) VALUES('{}')"); fill(100, 1)
    r0, p0 = writes(0); both("a 100 MB saved area", True, True); r1, p1 = writes(1)
    print(f"writes with the index: reading a tile x{r1 / r0:.2f}, keeping a new one x{p1 / p0:.2f}")
    if r1 > r0 * 1.03: bad.append("reading a kept tile writes the index")
    if p1 > p0 * 1.3: bad.append("keeping a new tile writes over 30% more")
    both("after more tiles read and kept", True)
    # A saved area's tiles deleted again (the area deleted): back to the page counts. The index stays, and serves the next one.
    d.execute("DELETE FROM region_tiles"); d.execute("DELETE FROM regions"); both("saved area deleted", False)
    # A saved font or style only (region_resources, no saved tile) still counts as a saved area.
    d.execute("INSERT INTO regions(definition) VALUES('{}')"); d.execute("INSERT INTO resources(url,kind,data,accessed) VALUES('https://f/0-255.pbf',4,x'00',1790000000)")
    d.execute("INSERT INTO region_resources VALUES(2,last_insert_rowid())"); both("a saved font only", True)
    if [x[0] for x in d.execute("PRAGMA integrity_check")] != ["ok"]: bad.append("the store is damaged")
    # The store deleted and made again (the engine does that to a damaged one): the index comes back with the next saved area.
    d.close(); os.remove(p); d = sqlite3.connect(p, isolation_level=None); d.executescript(schema())
    d.execute("INSERT INTO regions(definition) VALUES('{}')"); fill(80); fill(20, 1); both("a new store", True, True)
    d.close()
print("\n".join("✗ " + b for b in bad) or "✓ store size")
sys.exit(1 if bad else 0)
