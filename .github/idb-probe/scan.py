# Counts the dropped ride's points still in the database files, by their exact times stored as 8-byte numbers.
import os, struct, sys, sqlite3
root, label = sys.argv[1:3]
want = {struct.pack("<d", 1798402410000 + i * 1000): i for i in range(3000)}
print("=====", label, flush=True)
for d, _, fs in os.walk(root):
    if "IndexedDB" not in d: continue
    for f in fs:
        if "sqlite" not in f: continue
        p = os.path.join(d, f)
        try: b = open(p, "rb").read()
        except OSError as e: print(p, e); continue
        if len(b) == 0: print(0, f); continue
        found, at = set(), 0
        pre = struct.pack("<d", 1798402410000)[5:]
        while (at := b.find(pre, at)) >= 0:
            k = b[at - 5:at + 3]
            if k in want: found.add(want[k])
            at += 1
        info = ""
        if f.endswith("sqlite3"):
            info = "pages %d, page size %d, free pages %d, autovacuum %d" % (*struct.unpack(">I", b[28:32]), struct.unpack(">H", b[16:18])[0], struct.unpack(">I", b[36:40])[0], struct.unpack(">I", b[52:56])[0])
        print(f"{len(b)} bytes, points of the dropped ride found: {len(found)} of 3000", info, "/".join(p.split("/")[-3:]), flush=True)
