import subprocess, sys, json, time, os, re, numpy as np
from faster_whisper import WhisperModel

wav, out = sys.argv[1], sys.argv[2]
prev = -1
while True:
    sz = os.path.getsize(wav) if os.path.exists(wav) else 0
    if sz > 0 and sz == prev:
        break
    prev = sz
    time.sleep(5)

raw = subprocess.run(["ffmpeg", "-v", "error", "-i", wav, "-ac", "1", "-ar", "16000", "-f", "s16le", "-"],
                     capture_output=True, check=True).stdout
x = np.frombuffer(raw, dtype=np.int16).astype(np.float32) / 32768.0
hop = 160
n = len(x) // hop
rms = np.sqrt((x[: n * hop].reshape(n, hop) ** 2).mean(axis=1) + 1e-12)

model = WhisperModel("small.en", device="cpu", compute_type="int8")
segs, _ = model.transcribe(x, word_timestamps=True, vad_filter=False, condition_on_previous_text=False)
words = [(int(w.start * 1000), int(w.end * 1000), w.word.strip(), round(w.probability, 2))
         for s in segs for w in (s.words or [])]
cov = np.zeros(n, dtype=bool)
for a, b, _, _ in words:
    cov[a // 10: b // 10 + 1] = True
lvl = float(np.median(rms[cov]))
quiet = rms < 0.12 * lvl

# runs of sound separated by quiet
runs = []
i = 0
while i < n:
    if not quiet[i]:
        j = i
        while j < n and not quiet[j]:
            j += 1
        runs.append([i, j])
        i = j
    else:
        i += 1
# merge runs separated by < 60 ms quiet
m = [runs[0]]
for r in runs[1:]:
    if r[0] - m[-1][1] < 6:
        m[-1][1] = r[1]
    else:
        m.append(r)

def ctx(t0, t1):
    pv = [w[2] for w in words if w[1] <= t0 + 200][-4:]
    nx = [w[2] for w in words if w[0] >= t1 - 200][:4]
    return " ".join(pv) + " || " + " ".join(nx)

print("dur_ms", n * 10, "lvl", round(lvl, 4))
print("--- isolated short bursts (<=200ms, >=100ms quiet each side)")
bursts = []
for k in range(1, len(m) - 1):
    a, b = m[k]
    if (b - a) <= 20 and a - m[k - 1][1] >= 10 and m[k + 1][0] - b >= 10 and a * 10 > 20000:
        pk = float(rms[a:b].max() / lvl)
        if pk >= 0.3:
            bursts.append((a * 10, b * 10, round(pk, 2), (a - m[k - 1][1]) * 10, (m[k + 1][0] - b) * 10))
            print(a * 10, b * 10, (b - a) * 10, round(pk, 2), "gapL", (a - m[k - 1][1]) * 10, "gapR", (m[k + 1][0] - b) * 10, "|", ctx(a * 10, b * 10))
print("--- repeats")
norm = lambda w: re.sub(r"[^a-z0-9']", "", w.lower())
for i in range(len(words) - 1):
    if norm(words[i][2]) and norm(words[i][2]) == norm(words[i + 1][2]):
        print("R1", words[i][0], words[i + 1][1], " ".join(w[2] for w in words[max(0, i - 3):i + 5]))
for i in range(len(words) - 3):
    if norm(words[i][2]) and norm(words[i][2]) == norm(words[i + 2][2]) and norm(words[i + 1][2]) == norm(words[i + 3][2]):
        print("R2", words[i][0], words[i + 3][1], " ".join(w[2] for w in words[max(0, i - 3):i + 7]))
print("--- long words (>900ms) and low-prob words")
for a, b, w, p in words:
    if b - a > 900 or p < 0.35:
        print(a, b, b - a, p, w, "|", ctx(a, b))
print("--- word gaps >=300ms (start end len peak mean)")
for k in range(len(words) - 1):
    a, b = words[k][1], words[k + 1][0]
    if b - a >= 300 and a > 20000:
        seg = rms[a // 10: b // 10]
        print(a, b, b - a, round(float(seg.max() / lvl), 2), round(float(seg.mean() / lvl), 2), "|", ctx(a, b))
print("--- quiet runs >=260ms")
i = 0
while i < n:
    if quiet[i]:
        j = i
        while j < n and quiet[j]:
            j += 1
        if (j - i) * 10 >= 260 and i * 10 > 20000:
            print(i * 10, j * 10, (j - i) * 10, "|", ctx(i * 10, j * 10))
        i = j
    else:
        i += 1
json.dump({"lvl": lvl, "words": words, "bursts": bursts}, open(out, "w"))
