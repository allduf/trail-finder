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
GIVEN = {l["id"]: l["voice"] for l in SPEC["lines"] if l.get("voice")}   # a clip recorded before (or alex's own voice)
if SPEC.get("end", {}).get("voice"): GIVEN["end"] = SPEC["end"]["voice"]
given = lambda n: os.path.join(os.path.dirname(os.path.abspath(sys.argv[1])), GIVEN[n])
def key(t, n):   # a given clip counts by its file and when it was saved, so a new recording is picked up
    g = f"{given(n)}|{os.path.getmtime(given(n))}" if n in GIVEN else REF
    return hashlib.sha1(f"{t}|{g}|v1".encode()).hexdigest()[:12]
def done(n, t):
    k = f"{OUT}/{n}.key"
    j = f"{OUT}/{n}.json"
    return os.path.exists(f"{OUT}/{n}.wav") and os.path.exists(k) and open(k).read() == key(spoken(t), n) and os.path.exists(j) and "words" in json.load(open(j))
todo = [(n, t) for n, t in lines if not done(n, t)]
if not todo: print("voice: every line already done"); sys.exit()

import torch, torchaudio as ta, perth
if perth.PerthImplicitWatermarker is None: perth.PerthImplicitWatermarker = perth.DummyWatermarker
from chatterbox.tts import ChatterboxTTS
from faster_whisper import WhisperModel
tts = ChatterboxTTS.from_pretrained(device="cpu") if any(l[0] not in GIVEN for l in todo) else None; asr = WhisperModel("small.en", device="cpu", compute_type="int8")
US = {"color": "colour", "colors": "colours", "colored": "coloured", "center": "centre", "meters": "metres", "kilometers": "kilometres"}   # Whisper writes US spelling
norm = lambda s: [US.get(w, w) for w in re.sub(r"[^a-z0-9 ]", "", s.lower().replace("-", " ")).split()]

def trim(f):   # cut the silence (and any breath) before and after the words
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", f, "-af", "silenceremove=start_periods=1:start_threshold=-45dB,areverse,silenceremove=start_periods=1:start_threshold=-45dB,areverse", f + ".t.wav"], check=True)
    os.replace(f + ".t.wav", f)

def word_times(t, hw):
    """When each written word of the line is said: the script's words (as written, for the captions) matched to the
    words Whisper heard, with the times of the matching heard words; a word it didn't match gets a time between."""
    shown = t.split(); parts = []   # each shown word -> its spoken pieces ("Tyaughton" -> "taw", "tun")
    for i, w in enumerate(shown):
        for q in norm(spoken(w)) or [""]: parts.append((i, q))
    heardn = [(norm(w) or [""])[0] for w, _, _ in hw]
    at = [[None, None] for _ in shown]
    for tag, i1, i2, j1, j2 in difflib.SequenceMatcher(None, [q for _, q in parts], heardn, autojunk=False).get_opcodes():
        if tag in ("equal", "replace"):
            for k in range(min(i2 - i1, j2 - j1)):
                i = parts[i1 + k][0]; _, a, b = hw[j1 + k]
                at[i][0] = a if at[i][0] is None else min(at[i][0], a); at[i][1] = b if at[i][1] is None else max(at[i][1], b)
    end = hw[-1][2] if hw else 1.0
    for i in range(len(at)):   # fill gaps evenly between the known neighbours
        if at[i][0] is None:
            a = next((at[j][1] for j in range(i - 1, -1, -1) if at[j][1] is not None), 0.0)
            j = next((j for j in range(i + 1, len(at)) if at[j][0] is not None), None)
            b = at[j][0] if j is not None else end; gap = (j if j is not None else len(at)) - i
            at[i] = [a + (b - a) * 0 / gap, a + (b - a) / gap]
    return [[w, round(a, 3), round(b, 3)] for w, (a, b) in zip(shown, at)]

for n, t in todo:
    text = spoken(t); best = None
    for k in range(1 if n in GIVEN else TAKES):
        if n in GIVEN:   # still listened to: the check needs to know it says the line
            f = f"{OUT}/{n}_take0.wav"; subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", given(n), f], check=True)
        else:
            torch.manual_seed(100 + k)
            w = tts.generate(text, audio_prompt_path=REF, exaggeration=0.7, cfg_weight=0.4)
            f = f"{OUT}/{n}_take{k}.wav"; ta.save(f, w, tts.sr); trim(f)
        a = np.frombuffer(subprocess.check_output(["ffmpeg", "-v", "error", "-i", f, "-ac", "1", "-ar", "16000", "-f", "f32le", "-"]), np.float32)
        segs = list(asr.transcribe(a, word_timestamps=True)[0])
        heard = " ".join(s.text.strip() for s in segs); hw = [(w.word, w.start, w.end) for s in segs for w in (s.words or [])]
        for x, y in SPEC.get("heard", {}).items(): heard = re.sub(r"(?<!\w)%s(?!\w)" % re.escape(x), y, heard, flags=re.I)   # names Whisper spells its own way ("Laluit")
        score = difflib.SequenceMatcher(None, norm(text), norm(heard)).ratio()
        print(f"{n} take {k}: {score:.3f} | {heard}", flush=True)
        if best is None or score > best[0]: best = (score, f, heard, hw)
        if score >= 0.97: break
    os.replace(best[1], f"{OUT}/{n}.wav"); open(f"{OUT}/{n}.key", "w").write(key(text, n))
    json.dump({"said": t, "heard": best[2], "score": round(best[0], 3), "words": word_times(t, best[3])}, open(f"{OUT}/{n}.json", "w"))
    for x in os.listdir(OUT):
        if x.startswith(n + "_take"): os.remove(f"{OUT}/{x}")
print("voice: done")
