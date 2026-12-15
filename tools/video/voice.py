# Video maker, step 2: one voice clip per line (the "say" text), in the app's video voice.
#   python voice.py tools/video/videos/<name>.json <out dir>
# Makes a few takes of each line with Chatterbox, listens back to each with Whisper and keeps the take whose words
# match the line best (no dropped or mumbled words). A line whose text has not changed keeps its clip, so editing one
# line only redoes that line. Needs: pip install chatterbox-tts faster-whisper. The voice sample is VOICE_REF
# (default: the project's v8 voice, not in this public repo).
import json, os, re, sys, hashlib, difflib, subprocess
os.environ.setdefault("TQDM_DISABLE", "1")
import numpy as np

SPEC = json.load(open(sys.argv[1]))
OUT = os.path.join(sys.argv[2] if len(sys.argv) > 2 else f"out/video/{SPEC['name']}", "vo")
REF = os.environ.get("VOICE_REF", "/mnt/project-files/promo-video/v8.wav")
TAKES = int(os.environ.get("TAKES", "4"))
os.makedirs(OUT, exist_ok=True)

lines = [(l["id"], l["say"]) for l in SPEC["lines"] if l.get("say")]
if SPEC.get("end", {}).get("say"): lines.append(("end", SPEC["end"]["say"]))
# Words the voice says better spelled another way ("Taw-tun" for Tyaughton); the check compares with the spoken spelling.
SAY = SPEC.get("pronounce", {})
def spoken(t):
    for a, b in SAY.items(): t = re.sub(r"\b%s\b" % re.escape(a), b, t)
    return t
key = lambda t: hashlib.sha1(f"{t}|{REF}|v1".encode()).hexdigest()[:12]
def done(n, t):
    k = f"{OUT}/{n}.key"
    return os.path.exists(f"{OUT}/{n}.wav") and os.path.exists(k) and open(k).read() == key(spoken(t))
todo = [(n, t) for n, t in lines if not done(n, t)]
if not todo: print("voice: every line already done"); sys.exit()

import torch, torchaudio as ta, perth
if perth.PerthImplicitWatermarker is None: perth.PerthImplicitWatermarker = perth.DummyWatermarker
from chatterbox.tts import ChatterboxTTS
from faster_whisper import WhisperModel
tts = ChatterboxTTS.from_pretrained(device="cpu"); asr = WhisperModel("small.en", device="cpu", compute_type="int8")
US = {"color": "colour", "colors": "colours", "colored": "coloured", "center": "centre", "meters": "metres", "kilometers": "kilometres"}   # Whisper writes US spelling
norm = lambda s: [US.get(w, w) for w in re.sub(r"[^a-z0-9 ]", "", s.lower().replace("-", " ")).split()]

def trim(f):   # cut the silence (and any breath) before and after the words
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", f, "-af", "silenceremove=start_periods=1:start_threshold=-45dB,areverse,silenceremove=start_periods=1:start_threshold=-45dB,areverse", f + ".t.wav"], check=True)
    os.replace(f + ".t.wav", f)

for n, t in todo:
    text = spoken(t); best = None
    for k in range(TAKES):
        torch.manual_seed(100 + k)
        w = tts.generate(text, audio_prompt_path=REF, exaggeration=0.7, cfg_weight=0.4)
        f = f"{OUT}/{n}_take{k}.wav"; ta.save(f, w, tts.sr); trim(f)
        a = np.frombuffer(subprocess.check_output(["ffmpeg", "-v", "error", "-i", f, "-ac", "1", "-ar", "16000", "-f", "f32le", "-"]), np.float32)
        heard = " ".join(s.text.strip() for s in asr.transcribe(a)[0])
        score = difflib.SequenceMatcher(None, norm(text), norm(heard)).ratio()
        print(f"{n} take {k}: {score:.3f} | {heard}", flush=True)
        if best is None or score > best[0]: best = (score, f, heard)
        if score >= 0.97: break
    os.replace(best[1], f"{OUT}/{n}.wav"); open(f"{OUT}/{n}.key", "w").write(key(text))
    json.dump({"said": t, "heard": best[2], "score": round(best[0], 3)}, open(f"{OUT}/{n}.json", "w"))
    for x in os.listdir(OUT):
        if x.startswith(n + "_take"): os.remove(f"{OUT}/{x}")
print("voice: done")
