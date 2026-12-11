# Puts the test's settings (sports=...) into the .xctestrun file xcodebuild made, so the test reads them on the iPhone
# (Test Lab runs the .xctestrun as it is). Usage: python3 set-env.py File.xctestrun sports=ski:mtb
import plistlib, sys

path, pairs = sys.argv[1], dict(a.split("=", 1) for a in sys.argv[2:])
with open(path, "rb") as f:
    p = plistlib.load(f)
hits = 0
def walk(o):
    global hits
    if isinstance(o, dict):
        if o.get("BlueprintName") == "RealIPhoneTests" or "TestBundlePath" in o and "RealIPhoneTests" in str(o.get("TestBundlePath")):
            for key in ("EnvironmentVariables", "TestingEnvironmentVariables"):
                o.setdefault(key, {}).update(pairs)
            hits += 1
        for v in o.values():
            walk(v)
    elif isinstance(o, list):
        for v in o:
            walk(v)
walk(p)
if not hits:
    sys.exit("RealIPhoneTests isn't in " + path)
with open(path, "wb") as f:
    plistlib.dump(p, f)
print(f"Set {pairs} for RealIPhoneTests in {path}")
