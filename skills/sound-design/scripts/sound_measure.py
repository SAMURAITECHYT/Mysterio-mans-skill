"""Measure a Borumi audio export against the beds from sound_v3.py.

Run: uv run --no-project --with numpy --with scipy python sound_measure.py <mix.wav>
For each music bed it finds the real gain Borumi applied, takes the music out of the mix to get the voice alone,
and prints how far the music sits under the voice. Then: loudness of the whole mix, silences, and how loud each hit is.
"""
import subprocess
import sys

import numpy as np
from scipy.io import wavfile
from scipy.signal import fftconvolve, lfilter

from sound_v3 import FX, KB, OUT, S, SR

def mono(path):
    cmd = ["ffmpeg", "-v", "error", "-i", str(path), "-ac", "1", "-ar", str(SR), "-f", "f32le", "-"]
    return np.frombuffer(subprocess.run(cmd, capture_output=True, check=True).stdout, np.float32).astype(np.float64)


def blocks(x, win=0.4, hop=0.1):
    y = x
    for b, a in KB:
        y = lfilter(b, a, y)
    p = np.concatenate([[0.0], np.cumsum(y ** 2)])
    c = np.arange(0, max(len(x) - int(win * SR), 1), int(hop * SR))
    return -0.691 + 10 * np.log10((p[c + int(win * SR)] - p[c]) / (win * SR) + 1e-12)


def gated(x):
    L = blocks(x)
    L = L[L > -70]
    if not len(L):
        return -99.0
    rel = 10 * np.log10(np.mean(10 ** (L / 10))) - 10
    return 10 * np.log10(np.mean(10 ** (L[L > rel] / 10)))


mix = mono(sys.argv[1])
print(f"mix {len(mix) / SR:.2f}s")
print("section      gain  voice  music(mid / loud 3s)  under voice (mid / at loudest)")
for name, f, a, b, off, target, fi, fo, env in S:
    sr, bed = wavfile.read(OUT / f"{name}.wav")
    bed = bed.astype(np.float64).mean(1) / 32768
    i0 = int(a / 1000 * SR)
    seg = mix[i0:i0 + len(bed)]
    bed = bed[:len(seg)]
    k = slice(int(8 * SR), int(min(28, len(bed) / SR - 6) * SR))          # away from the transition sounds
    cc = fftconvolve(seg[k], bed[k][::-1], "full")
    lag = int(np.argmax(np.abs(cc))) - (len(bed[k]) - 1)
    if abs(lag) > SR // 10:
        lag = 0
    sh = np.roll(bed, lag)
    g = float(np.dot(seg[k], sh[k]) / np.dot(sh[k], sh[k]))
    voice = seg - g * sh
    m3 = blocks(g * sh, 3.0)[20:-20]
    v, mu, hi = gated(voice), np.median(m3), np.percentile(m3, 97)
    print(f"{name:11s} {20 * np.log10(abs(g) + 1e-9):5.1f}  {v:5.1f}  {mu:5.1f} / {hi:5.1f}          {v - mu:4.1f} / {v - hi:4.1f}   lag {lag}")

cmd = ["ffmpeg", "-nostats", "-i", sys.argv[1], "-af", "ebur128=peak=true", "-f", "null", "-"]
out = subprocess.run(cmd, capture_output=True, text=True).stderr.split("Summary:")[-1]
print(" ".join(out.split()))
h = int(0.02 * SR)
e = 10 * np.log10(np.add.reduceat(mix ** 2, np.arange(0, len(mix), h)) / h + 1e-12)
quiet = e < -40
run = 0
for i, q in enumerate(np.append(quiet, False)):
    if q:
        run += 1
    else:
        if run * 0.02 >= 0.35:
            print(f"silence {(i - run) * 0.02:.2f} to {i * 0.02:.2f}s ({run * 0.02:.2f}s)")
        run = 0
w = int(0.2 * SR)
print("effect       at      real gain   loudest 0.2 s of the effect alone")
for name, at, vf in FX:
    sr, fx = wavfile.read(OUT / f"{name}.wav")
    fx = fx.astype(np.float64).mean(1) / 32768
    i0 = int(at / 1000 * SR)
    seg = mix[i0:i0 + len(fx)]
    g = abs(float(np.dot(seg, fx[:len(seg)]) / np.dot(fx, fx)))
    p = np.concatenate([[0.0], np.cumsum((g * fx) ** 2)])
    r = 10 * np.log10(((p[w:] - p[:-w]) / w).max() + 1e-12) if len(fx) > w else 10 * np.log10(p[-1] / len(fx) + 1e-12)
    print(f"{name:11s} {at / 1000:7.2f}s  {20 * np.log10(g + 1e-9):5.1f} dB (set {vf:3d})   {r:6.1f} dBFS")
