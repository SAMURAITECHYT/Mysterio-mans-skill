"""Sound pass v3: beds with a baked level shape, and layered transition sounds.

Run: uv run --no-project --with numpy --with scipy python sound_v3.py
Writes assets/audio/v3/*.wav. Beds go in Borumi at volume_filter -6, no fades, no looping.

The tables S and FX below are the worked example from one 13-minute video (its sections, tracks and lines).
Copy this file into the video's borumi/src/ folder and replace them with the new video's.

Borumi exports MONO. A wide stereo track loses level when its two sides are added, so every level here is
measured on the mono sum. VOICE and GAIN below were measured on this project with sound_measure.py:
set them again from its printout on a new project, after the first export.

What is different from the older flat version (v2), and why (two outside sound reviews):
- v2 pressed every bed flat at one loudness with most of the bass off, so different tracks sounded alike
  and nothing ever built. v3 keeps half of each track's own rise and fall (within 3 dB either way).
- every bed carries a level shape: up on a silent card, down for a punch line, a slow rise into the next chapter.
- fades are short (0.25 s in, 0.35 s out), so there is no hole in the music at a chapter card.
"""
import glob
import subprocess
from pathlib import Path

import numpy as np
from scipy.io import wavfile
from scipy.ndimage import gaussian_filter1d, maximum_filter1d
from scipy.signal import lfilter

SR = 48000
VOICE = -19.6    # loudness of the voice alone in the Borumi mix (LUFS, gated)
GAIN = -8.8      # what volume_filter -6 really does to a bed in the mix (dB, on the mono sum)
CLOSEST = 16.0   # while someone talks, music never comes closer to the voice than this over 3 s (dB)
ROOT = Path(__file__).resolve().parents[2]
A = ROOT / "assets" / "audio"
N = A / "es_dec19b"
OUT = A / "v3"
OUT.mkdir(exist_ok=True)

# name, file, start ms, end ms, offset in the track (s), dB under the voice (middle of the bed), fade in, fade out,
# level shape: (video time in s, dB), straight lines between points
S = [
    ("01_hook", N / "ES_Code of Violence - Dian Shuai.mp3", 0, 70500, 40.0, 18, 0.12, 0.12,
     [(20.55, 0), (20.85, -8), (22.15, -8), (22.55, 0),            # "That's the mistake."
      (31.52, 0), (31.60, -10), (31.90, -10), (31.98, 0),          # a breath after "made me pause"
      (40.40, 0), (40.60, -6), (41.9, -6), (45.0, 0),              # "But here's the catch."
      (46.40, 0), (46.50, -14), (47.15, -14), (47.30, 0),          # "...total hype."
      (63.9, 0), (69.5, 2.0)]),                                    # rise into "Let's find out."
    ("02_panic", N / "ES_Estimations - Christoffer Moe Ditlevsen.mp3", 70620, 129000, 24.6, 18, 0.04, 0.35,
     [(70.62, 6), (71.7, 6), (72.3, 0), (122, 0), (128.6, 2.0)]),  # loud on the silent card, then under the voice
    ("03_test1", N / "ES_Impasse - Silver Maple.mp3", 129196, 167830, 23.4, 18, 0.25, 0.3,
     [(160.8, 0), (160.95, -7), (161.9, -7), (163.5, 0), (167.6, 2.0)]),  # "But hold on"
    ("04_pin", N / "ES_Brute Force - Sonum.mp3", 168028, 215400, 8.73, 18, 0.25, 0.3, [(168.0, 0)]),   # no rise: the music changes mid-chapter here, no card
    ("05_demos", A / "ES_Signal Containment - Out To The World.mp3", 215500, 252950, 120, 18, 0.3, 0.33,
     [(246, 0), (252, 2.0)]),                                      # runs to the boom, so no dead air before it
    ("06_skeptic", N / "ES_Like Moths to a Flame - Alec Slayne.mp3", 255700, 292150, 54.8, 18.5, 0.5, 0.3,
     [(286, 0), (291.9, 2.0)]),
    ("07_verge", A / "ES_Out There - Out To The World.mp3", 292350, 392260, 20, 18.5, 0.25, 0.35,
     [(313.25, 0), (313.33, -6), (313.72, -6), (313.95, 0),        # a beat before "Personal data."
      (350, 0), (380, 1.0), (392.3, 1.0)]),
    ("08_risk", N / "ES_Superior - Silver Maple.mp3", 392463, 445850, 57.3, 18.5, 0.25, 0.35, [(437.5, 0), (445.6, 2)]),
    ("09_lips", A / "ES_Mindscape - Lennon Hutton.mp3", 446055, 537320, 0, 19, 0.25, 0.35,
     [(463.8, 0), (463.9, -5), (464.6, -5), (464.8, 0),            # "completely failed"
      (520.6, 0), (520.7, -5), (522.1, -5), (522.3, 0),            # "Pasta!"
      (531, 0), (537, 2)]),
    ("10_eyes", A / "ES_Ghosting - Christoffer Moe Ditlevsen.mp3", 537525, 603480, 16, 18.5, 0.25, 0.35,
     [(561.3, 0), (561.4, -8), (561.85, -8), (562.0, 0),         # half a second down before the shredder reveal
      (597, 0), (603.2, 2)]),
    ("11_check", A / "ES_Fragment - Lennon Hutton.mp3", 603685, 635260, 0, 18.5, 0.25, 0.35, [(627.8, 0), (634.9, 1.5)]),
    ("12_tips", A / "ES_Motion Clarity - Out To The World.mp3", 635465, 753790, 0, 19, 0.25, 0.35,
     [(646.3, 0), (646.8, 2), (648.2, 2), (648.8, 0),              # up for a moment as each tip starts, then back:
      (673.1, 0), (673.6, 2), (675.0, 2), (675.6, 0),              # no staircase, a bed that ends louder than it began
      (718.6, 0), (719.1, 2), (720.5, 2), (721.1, 0), (748, 0), (753.6, 2.0)]),   # reads as "too loud" late in the section
    ("13_end", A / "ES_Bulletin World - Out To The World (from 0m18).mp3", 753995, 802767, 0, 18.5, 0.25, 2.6,
     [(774.6, 0), (774.9, -4), (777.9, -4), (779.4, 0)]),          # "this is the worst that AI will ever be"
]
# effects: file in v3/, start ms, volume_filter. Each transition starts its own "hit at" seconds before the card.
FX = [("t_a", 1770, -9), ("acc_shred", 9000, -3), ("acc_taps", 11580, -3), ("acc_scan", 14600, -3),
      ("t_a", 67570, -5), ("t_b", 125596, -3), ("t_c", 165478, -3), ("boom_short", 252950, -5),
      ("t_b", 288750, -3), ("t_a", 389413, -5), ("t_c", 443505, -5), ("t_b", 533925, -6), ("t_a", 600635, -5),
      ("t_light", 632465, -6), ("whoosh_tip", 646770, -3), ("whoosh_tip", 673510, -3), ("whoosh_tip", 719070, -3),
      ("t_a", 750945, -5)]
KB = [([1.53512485958697, -2.69169618940638, 1.19839281085285], [1.0, -1.69065929318241, 0.73248077421585]),
      ([1.0, -2.0, 1.0], [1.0, -1.99004745483398, 0.99007225036621])]
EQ = "highpass=f=110,highpass=f=90,bass=g=-6:f=220:t=q:w=0.6,equalizer=f=2500:t=q:w=0.8:g=-2"


def load(path, start=0.0, dur=None, af=None):
    cmd = ["ffmpeg", "-v", "error", "-ss", str(start)] + (["-t", str(dur)] if dur else [])
    cmd += ["-i", str(path), "-ac", "2", "-ar", str(SR)] + (["-af", af] if af else []) + ["-f", "f32le", "-"]
    return np.frombuffer(subprocess.run(cmd, capture_output=True, check=True).stdout, np.float32).reshape(-1, 2).astype(np.float64)


def short_term(x, win, hop=0.1):
    y = x
    for b, a in KB:
        y = lfilter(b, a, y, axis=0)
    p = np.concatenate([[0.0], np.cumsum((y ** 2).sum(1))])
    c = np.arange(0, len(x), int(hop * SR))
    lo, hi = np.maximum(c - int(win * SR / 2), 0), np.minimum(c + int(win * SR / 2), len(x))
    return c, -0.691 + 10 * np.log10((p[hi] - p[lo]) / (hi - lo) + 1e-12)


def st(x, win, hop=0.1):
    """Loudness of the mono sum, which is what Borumi puts in the video."""
    return short_term(x.mean(1, keepdims=True), win, hop)


def db(v):
    return 20 * np.log10(max(v, 1e-9))


def save(name, x):
    wavfile.write(OUT / f"{name}.wav", SR, (np.clip(x, -0.99, 0.99) * 32767).astype(np.int16))


def beds():
    for name, f, a, b, off, under, fi, fo, env in S:
        target = VOICE - under - GAIN
        d = (b - a) / 1000
        x = load(f, off, d, EQ)
        assert len(x) >= d * SR * 0.995, (name, "track too short", len(x) / SR, d)
        c, L = st(x, 4.0)
        dev = np.clip(gaussian_filter1d(L, 30) - np.median(L), -30, 12)
        tt = np.arange(len(dev)) - len(dev) / 2
        climb = np.polyfit(tt, dev, 1)[0] * tt                     # a track that keeps climbing under speech reads as
        g = np.clip(np.clip(0.5 * (dev - climb), -3, 3) - dev, -30, 12)   # "louder and louder": keep its phrases, drop its climb
        x = x * 10 ** (np.interp(np.arange(len(x)), c, g) / 20)[:, None]
        c2, M = st(x, 0.3, 0.02)                           # single hits that stick out of the bed
        cut = gaussian_filter1d(np.minimum(0, (np.median(M) + 7 - M) * 0.6), 3)
        x = x * 10 ** (np.interp(np.arange(len(x)), c2, cut) / 20)[:, None]
        c, L = st(x, 4.0)
        x *= 10 ** ((target - np.median(L)) / 20)
        t = a / 1000 + np.arange(len(x)) / SR
        pts = sorted(env)
        x *= 10 ** (np.interp(t, [p[0] for p in pts], [p[1] for p in pts]) / 20)[:, None]
        # never closer to the voice than CLOSEST over 3 s while someone is talking;
        # a shape point of +4 dB or more marks a silent card, where the music may come up
        shape = np.interp(t, [p[0] for p in pts], [p[1] for p in pts])
        c, Q = st(x, 3.0)
        over = np.where(shape[np.minimum(c, len(x) - 1)] >= 4, 0, np.minimum(0, VOICE - CLOSEST - GAIN - Q))
        x = x * 10 ** (np.interp(np.arange(len(x)), c, gaussian_filter1d(over, 8)) / 20)[:, None]
        # single peaks stop at -7 dBFS in the file
        pk = maximum_filter1d(np.abs(x).max(1), int(0.01 * SR))
        x = x * gaussian_filter1d(np.minimum(1, 10 ** (-7 / 20) / np.maximum(pk, 1e-9)), int(0.004 * SR))[:, None]
        n1, n2 = int(fi * SR), int(fo * SR)
        x[:n1] *= (np.sin(np.linspace(0, np.pi / 2, n1)) ** 2)[:, None]
        x[-n2:] *= (np.cos(np.linspace(0, np.pi / 2, n2)) ** 2)[:, None]
        save(name, x)
        _, Q = st(x, 3.0)
        m = slice(20, -20)
        u = VOICE - GAIN - Q[m]
        n3 = len(u) // 3
        print(f"{name:11s} {d:6.1f}s under voice {np.median(u):4.1f} dB (closest {u.min():4.1f}, farthest {np.percentile(u, 95):4.1f}),"
              f" first third {np.median(u[:n3]):4.1f}, last third {np.median(u[-n3:]):4.1f}, peak {db(np.abs(x).max()):5.1f}")


def one(pattern, folder=A):
    hits = glob.glob(str(folder / pattern))
    assert len(hits) == 1, (pattern, hits)
    return hits[0]


def hit_level(x):
    h = int(0.2 * SR)
    p = np.concatenate([[0.0], np.cumsum((x ** 2).mean(1))])
    return 10 * np.log10(((p[h:] - p[:-h]) / h).max() + 1e-12)


def place(buf, x, at, gain_db=0.0):
    i = int(round(at * SR))
    if i < 0:
        x, i = x[-i:], 0
    n = min(len(x), len(buf) - i)
    buf[i:i + n] += x[:n] * 10 ** (gain_db / 20)


def fade(x, fi=0.0, fo=0.0):
    x = x.copy()
    n1, n2 = int(fi * SR), int(fo * SR)
    if n1:
        x[:n1] *= np.linspace(0, 1, n1)[:, None]
    if n2:
        x[-n2:] *= (np.cos(np.linspace(0, np.pi / 2, n2)) ** 2)[:, None]
    return x


def peak_to(x, level):
    return x * 10 ** ((level - db(np.abs(x).max())) / 20)


def effects():
    ta = load(one("ES_Designed, Riser, Build, Suspenseful*"))                 # rise, hit at 3.05 s, full range
    tb = load(one("ES_Designed, Riser, Epic, Big, Dark*"))                    # rise, hit at 3.6 s, almost all sub bass
    tc = load(one("ES_Designed, Riser, Transition, Fast*"))                   # rise, hit at 2.55 s, almost all sub bass
    cym = load(one("ES_Designed, Riser, Cymbal, Reverse*", N), af="highpass=f=500")   # air, loudest at 3.00 s
    whoosh = load(one("ES_Swooshes, Whoosh, Designed, Swoosh, Light*", N))    # loudest at 0.74 s
    boom = load(one("ES_Designed, Boom, Cinematic*"))
    hit = fade(ta[int(2.95 * SR):], 0.05, 0.4)                                # the hit and its tail, to lay on the sub ones
    out = {}
    # A: the rise that already worked, plus air on top so a phone speaker hears it coming
    buf = np.zeros((len(ta), 2))
    place(buf, ta, 0)
    place(buf, peak_to(cym, db(np.abs(ta).max()) - 12), 3.05 - 3.00)
    out["t_a"] = (fade(buf, 0, 0.3), 3.05)
    # B and C: sub rise 6 dB under a full-range hit with a tail, plus air
    for key, src, at in (("t_b", tb, 3.6), ("t_c", tc, 2.55)):
        sub = fade(src[:int((at + 0.35) * SR)], 0, 0.3)
        buf = np.zeros((int((at - 0.1) * SR) + len(hit), 2))
        place(buf, hit, at - 0.1)
        place(buf, sub, 0, hit_level(hit) - 6 - hit_level(sub))
        place(buf, peak_to(cym, db(np.abs(hit).max()) - 12), at - 3.00)
        out[key] = (buf, at)
    # light: air and a soft whoosh, no sub, for the good-news chapter
    buf = np.zeros((int(4.0 * SR), 2))
    place(buf, peak_to(cym, -8), 0.0)
    place(buf, peak_to(whoosh, -6), 3.0 - 0.74 + 0.05)
    out["t_light"] = (fade(buf, 0, 0.2), 3.0)
    out["boom_short"] = (fade(boom[:int(1.3 * SR)], 0, 0.85), 0.1)
    for key, (x, at) in out.items():
        x = x * 10 ** ((-14 - hit_level(x)) / 20)                             # -14 in the file, -20 at volume_filter -3
        save(key, x)
        lo = np.abs(np.fft.rfft(x.mean(1)))
        fr = np.fft.rfftfreq(len(x), 1 / SR)
        print(f"{key:11s} {len(x) / SR:5.2f}s hit at {at:.2f}s, peak {db(np.abs(x).max()):5.1f}, under 120 Hz {100 * (lo[fr < 120] ** 2).sum() / (lo ** 2).sum():3.0f}%,"
              f" over 1 kHz {100 * (lo[fr > 1000] ** 2).sum() / (lo ** 2).sum():3.0f}%")
    # three small accents for the three claims in the hook, and a soft whoosh for each tip
    shred = load(one("ES_Machines, Office, Paper Shredder*", N), 0.12, 0.73)
    tap = load(one("ES_Communications, Cellphone, Stylus Pen*", N), 0, 0.2)
    scan = load(one("ES_User Interface, Data, Processing, Scan*", N), 0, 0.8)
    taps = np.zeros((int(0.5 * SR), 2))
    place(taps, tap, 0.0)
    place(taps, tap, 0.24, -2)
    for key, x, level in (("acc_shred", fade(shred, 0.03, 0.15), -16), ("acc_taps", fade(taps, 0, 0.05), -14),
                          ("acc_scan", fade(scan, 0.01, 0.1), -16), ("whoosh_tip", whoosh, -13)):
        save(key, peak_to(x, level))
        print(f"{key:11s} {len(x) / SR:5.2f}s peak {level}")


if __name__ == "__main__":
    beds()
    effects()
