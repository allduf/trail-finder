# Video maker: real footage shots (alex's own camera, including 360 video from an Insta360), turned into phone-shape
# frames the editor blends with the app shots.
#   python clip.py tools/video/videos/<name>.json <out dir>
# A line with "clip" in the shot list:
#   "clip": {"file": "ride.mp4", "from": 12.0, "to": 18.5}                      a normal video: cropped to fill the phone
#   "clip": {"file": "ride360.mp4", "from": 12, "to": 18.5, "v360": true,
#            "look": [{"at": 0, "yaw": 0, "pitch": -10, "fov": 100}, {"at": 6.5, "yaw": 80, "pitch": -5, "fov": 80}]}
# A 360 video must be the flat (equirectangular) MP4 exported from Insta360 Studio, not the camera's .insv files.
# "look" says where the camera points: yaw (left/right, degrees), pitch (up/down), fov (how wide), at seconds from
# "from"; between two looks it turns smoothly.
import json, math, os, subprocess, sys

SPEC = json.load(open(sys.argv[1]))
OUT = sys.argv[2] if len(sys.argv) > 2 else f"out/video/{SPEC['name']}"
W, H = (v * SPEC.get("dsf", 3) for v in SPEC.get("size", [430, 932])); W, H = W - W % 2, H - H % 2
FPS = 60
ease = lambda u: u * u * (3 - 2 * u)

def look_at(looks, t):
    if t <= looks[0]["at"]: return looks[0]
    for a, b in zip(looks, looks[1:]):
        if a["at"] <= t <= b["at"]:
            u = ease((t - a["at"]) / max(1e-6, b["at"] - a["at"]))
            dy = (b["yaw"] - a["yaw"] + 180) % 360 - 180   # turn the short way round
            return {k: a[k] + (dy if k == "yaw" else b[k] - a[k]) * u for k in ("yaw", "pitch", "fov")}
    return looks[-1]

for ln in SPEC["lines"]:
    c = ln.get("clip")
    if not c: continue
    d = f"{OUT}/clips/{ln['id']}"; os.makedirs(d, exist_ok=True)
    for x in os.listdir(d): os.remove(f"{d}/{x}")
    a, b = float(c.get("from", 0)), c.get("to")
    cut = ["-ss", str(a), "-i", c["file"]] + (["-t", str(float(b) - a)] if b is not None else [])
    if c.get("v360"):
        looks = c.get("look") or [{"at": 0, "yaw": 0, "pitch": 0, "fov": 90}]
        vf = lambda L: 2 * math.degrees(math.atan(math.tan(math.radians(L["fov"]) / 2) * H / W))
        L0 = look_at(looks, 0)
        cmds = f"{d}/look.cmd"
        with open(cmds, "w") as f:   # the camera's direction for every frame
            n = int(((float(b) if b is not None else a + 60) - a) * FPS)
            for i in range(n + 1):
                L = look_at(looks, i / FPS)
                f.write(f"{i / FPS:.4f} v360 yaw {L['yaw']:.3f}, v360 pitch {L['pitch']:.3f}, v360 h_fov {L['fov']:.3f}, v360 v_fov {vf(L):.3f};\n")
        chain = f"fps={FPS},sendcmd=f={cmds},v360=input=e:output=flat:w={W}:h={H}:yaw={L0['yaw']}:pitch={L0['pitch']}:h_fov={L0['fov']}:v_fov={vf(L0):.3f}:interp=lanczos"
    else:
        chain = f"fps={FPS},scale={W}:{H}:force_original_aspect_ratio=increase:flags=lanczos,crop={W}:{H}"
    subprocess.run(["ffmpeg", "-v", "error", "-y", *cut, "-vf", chain, "-q:v", "2", f"{d}/%05d.jpg"], check=True)
    print("clip", ln["id"], len(os.listdir(d)) - (1 if c.get("v360") else 0), "frames")
