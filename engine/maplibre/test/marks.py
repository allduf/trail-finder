#!/usr/bin/env python3
# quick-open.patch: the "last used" marks of the map store, the engine's own code against the patched one, both read out
# of its source. Every picture read from the phone was marked with a write of its own, through to the disk, and the next
# picture waited behind it (alex's iPhone, 2027-01-01: 46 pictures already on the phone took 2 to 5 s). Patched: a picture
# marked less than 3 days ago is only read; an older one is marked as before, so the oldest still go first.
# Usage: marks.py original.cpp patched.cpp    (Python's own sqlite3 only)
import os, re, sqlite3, sys, tempfile

DAY = 86400; NOW = 1800000000
AGES = [0, 1, 2.9, 3.1, 30, -40]   # days since the last mark; -40: made while the phone's clock was ahead
def mark(path, fn):
    s = open(path).read(); i = s.index("OfflineDatabase::" + fn + "("); i = s.index("getStatement(", i)
    q = "".join(re.findall(r'"(.*?)"', s[i:s.index(";", i)])); assert q.startswith("UPDATE"), q; return q
def schema(): return open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "store-schema.sql")).read()
def written(): return int(re.search(r"wchar: (\d+)", open("/proc/self/io").read())[1])

def run(path):
    tile, res = mark(path, "getTile"), mark(path, "getResource")
    with tempfile.TemporaryDirectory() as t:
        d = sqlite3.connect(os.path.join(t, "cache.db"), isolation_level=None); d.executescript(schema())
        for i, age in enumerate(AGES):
            d.execute("INSERT INTO tiles(url_template,pixel_ratio,z,x,y,data,compressed,accessed,must_revalidate) VALUES('u',1,9,?,1,x'00',0,?,0)", (i, int(NOW - age * DAY)))
            d.execute("INSERT INTO resources(url,kind,data,compressed,accessed,must_revalidate) VALUES(?,1,x'00',0,?,0)", ("r%d" % i, int(NOW - age * DAY)))
        out = []
        for i in range(len(AGES)):
            n, w = d.total_changes, written()
            d.execute(tile, (NOW, "u", 1, i, 1, 9)); d.execute(res, (NOW, "r%d" % i))
            out.append((d.total_changes - n, written() - w))
        kept = [r[0] for r in d.execute("SELECT accessed FROM tiles ORDER BY x")]; d.close()
        return out, kept

(o, _), (n, kept) = run(sys.argv[1]), run(sys.argv[2])
bad = []
if any(c != 2 for c, _ in o): bad.append("the engine as it was no longer marks every read: this test needs another look")
if [c for c, _ in n] != [0, 0, 0, 2, 2, 2]: bad.append(f"marks written for pictures used {AGES} days ago: {[c for c, _ in n]}")
if any(w > 200 for c, w in n if c == 0): bad.append(f"a picture used lately still writes to the disk: {n}")
if any(k != NOW for k in kept[3:]): bad.append("an old picture read again isn't marked as used")
print(f"reading 2 kept entries writes {o[0][1]} bytes before, {n[0][1]} after")
if bad: sys.exit("✗ " + "; ".join(bad))
print("✓ a picture used in the last 3 days is read with no write, an older one is marked")
