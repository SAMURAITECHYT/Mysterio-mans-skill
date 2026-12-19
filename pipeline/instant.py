"""What the instant first draft keeps of a recording, and one plain picture per sentence. Called by pipeline/instant.mjs.
  python pipeline/instant.py <video> <words.json> <out dir> <face model> [--drop 12-15,40] [--keep 3-4]
Writes <out dir>/draft.json, 01.jpg ... and grid.jpg. What goes is decided by pipeline/cut.py, as in the careful cut;
then the silence the word times hide is taken off each stretch, measured in the sound.
"""
import contextlib, io, json, math, os, runpy, subprocess, sys, time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import cv2
import numpy as np

options = {'--drop': '', '--keep': ''}      # (pipeline/instant.mjs also takes --words and --precut)
plain, rest = [], iter(sys.argv[1:])
for a in rest:
    if a in options: options[a] = next(rest, '')
    else: plain.append(a)
if len(plain) < 4: sys.exit(__doc__)
source, words_file, out, face_model = plain[0], plain[1], Path(plain[2]), plain[3]
RATE, QUIET, TAIL, HEAD = 16000, .3, .16, .07      # seconds: the shortest silence that goes; what stays after a word, and before the next

# The sound for the silences is read while the cut is planned.
hearing = subprocess.Popen(['ffmpeg', '-v', 'error', '-i', source, '-vn', '-ac', '1', '-ar', str(RATE), '-af', 'aresample=async=1:first_pts=0', '-f', 'f32le', '-'], stdout=subprocess.PIPE, stderr=subprocess.DEVNULL)
heard = []
reading = __import__('threading').Thread(target=lambda: heard.append(hearing.stdout.read())); reading.start()

# pipeline/cut.py plans the cut, run in this process: a second Python would load its libraries again.
plan_file = out / '.plan.json'
said = io.StringIO()
argv = sys.argv
sys.argv = [str(Path(__file__).with_name('cut.py')), source, words_file, str(plan_file), *[x for k, v in options.items() if v for x in (k, v)]]
try:
    with contextlib.redirect_stdout(said), contextlib.redirect_stderr(said): runpy.run_path(sys.argv[0], run_name='__main__')
except SystemExit as stop:
    if stop.code not in (None, 0): hearing.kill(); sys.exit('Planning the cut failed.\n' + (said.getvalue() + str(stop.code))[-800:])
except Exception:
    hearing.kill(); sys.exit('Planning the cut failed.\n' + (said.getvalue() + __import__('traceback').format_exc())[-800:])
finally:
    sys.argv = argv
plan = json.loads(plan_file.read_text()); plan_file.unlink()
fps = plan['fps']

# ---- silences: loudness every 20 ms; quiet is nearer the room's level than the voice's
reading.join()
if hearing.wait() or not heard or not heard[0]: sys.exit('Reading the sound of the recording failed.')
audio = np.frombuffer(heard[0], dtype=np.float32)
hop = RATE // 50
level = 20 * np.log10(np.maximum(1e-6, np.sqrt(np.mean(audio[:len(audio) // hop * hop].reshape(-1, hop) ** 2, axis=1))))
room, voice = np.percentile(level, 10), np.percentile(level, 95)
loud = level > room + (voice - room) * .35
segments = []      # whole frames of the recording, [from, to)
for s in plan['segments']:
    on = np.flatnonzero(loud[int(s['in'] * 50):min(len(loud), math.ceil(s['out'] * 50))]) + int(s['in'] * 50)
    if not len(on): continue
    for run in np.split(on, np.flatnonzero(np.diff(on) > QUIET * 50) + 1):
        if len(run) < 4: continue      # under 0.08 s of sound: a click
        a = max(round(s['in'] * fps), math.floor((run[0] / 50 - HEAD) * fps), segments[-1][1] if segments else 0)
        b = min(round(s['out'] * fps), math.ceil(((run[-1] + 1) / 50 + TAIL) * fps))
        if b > a: segments.append([a, b])
if not segments: sys.exit('Nothing is left of this recording after the cut.')
segments = [[a / fps, b / fps] for a, b in segments]
# What is cut is known from here on; the pictures below take half a second more. pipeline/instant.mjs starts the real
# cut (pipeline/precut.mjs) on this file, in the background, without waiting for them.
identity = {'id': str(int(time.time() * 1000)), 'source': Path(source).name, 'fps': fps, 'drop': options['--drop'], 'keep': options['--keep'], 'segments': [{'in': round(a, 4), 'out': round(b, 4)} for a, b in segments]}
(out / '.cut.json.part').write_text(json.dumps(identity)); (out / '.cut.json.part').replace(out / '.cut.json')

# ---- one scene a sentence, timed as the cut plays. One under 0.9 s joins the sentence before it.
kept = [w for w in plan['allWords'] if not w['dropped']]
def played(x):
    at = 0
    for a, b in segments:
        if x < a: return at
        if x <= b: return at + x - a
        at += b - a
    return at
total = sum(b - a for a, b in segments)
scenes, line = [], []
for w in kept:
    line.append(w)
    if not (w['text'].rstrip('"\'').endswith(('.', '!', '?')) or w is kept[-1]): continue
    text = ' '.join(x['text'] for x in line)
    if scenes and played(line[-1]['end']) - played(line[0]['start']) < .9: scenes[-1].update(text=scenes[-1]['text'] + ' ' + text, out=line[-1]['end'], words=[scenes[-1]['words'][0], line[-1]['n']])
    else: scenes.append({'at': round(played(line[0]['start']), 3), 'in': line[0]['start'], 'out': line[-1]['end'], 'text': text, 'words': [line[0]['n'], line[-1]['n']]})
    line = []
for i, s in enumerate(scenes):
    if i == 0: s['at'] = 0.0
    s['end'] = scenes[i + 1]['at'] if i + 1 < len(scenes) else round(total, 3)

# ---- the pictures: a few frames round the middle of each sentence, and of those the one with the eyes most open.
# Each picture is its own short read (a seek decodes from the keyframe before it, so the window is kept short), all at
# once on every core; faces are found at half size, and OpenCV keeps to one thread a picture so they do not fight.
W, H, LOOK, AROUND = 360, 640, 4, .4
cv2.setNumThreads(1)
for old in out.glob('*.jpg'): old.unlink()
def eyes(frame, detector):
    """How open the eyes are: how tall the dark of each eye is (iris and pupil; a shut eye is a thin line of lashes)."""
    _, faces = detector.detect(cv2.resize(frame, (W // 2, H // 2), interpolation=cv2.INTER_AREA))
    if faces is None or not len(faces): return 0
    faces = faces * 2
    f = max(faces, key=lambda f: f[2] * f[3]); grey = cv2.cvtColor(frame, cv2.COLOR_BGR2GRAY).astype(np.float32)
    apart = math.hypot(f[4] - f[6], f[5] - f[7]); w, h = max(3, int(apart * .16)), max(3, int(apart * .17)); score = []
    for x, y in ((f[4], f[5]), (f[6], f[7])):
        x, y = int(x), int(y); patch = grey[max(0, y - h):y + h + 1, max(0, x - w):x + w + 1]
        if patch.size == 0: return 0
        score.append(float(np.mean(patch < np.percentile(patch, 90) * .55)))
    return min(score)
def picture(job):
    i, s = job; middle, half = (s['in'] + s['out']) / 2, min(AROUND, (s['out'] - s['in']) / 2)
    a, b = next(((a, b) for a, b in segments if a <= middle <= b), min(segments, key=lambda g: abs((g[0] + g[1]) / 2 - middle)))
    start, stop = max(a, middle - half), min(b, middle + half)
    if stop - start < .1: start, stop = a, b
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-threads', '2', '-ss', f'{start:.3f}', '-t', f'{stop - start:.3f}', '-i', source, '-vf', f'fps={LOOK / (stop - start):.3f},scale={W}:{H}:force_original_aspect_ratio=increase,crop={W}:{H}', '-f', 'rawvideo', '-pix_fmt', 'bgr24', '-'], capture_output=True).stdout
    frames = np.frombuffer(raw, dtype=np.uint8); frames = frames[:len(frames) // (W * H * 3) * (W * H * 3)].reshape(-1, H, W, 3)
    if not len(frames): return
    detector = cv2.FaceDetectorYN.create(face_model, '', (W // 2, H // 2), .6, .3, 20)
    s['picture'] = f'{i + 1:02d}.jpg'
    cv2.imwrite(str(out / s['picture']), frames[int(np.argmax([eyes(f, detector) for f in frames]))], [cv2.IMWRITE_JPEG_QUALITY, 88])
with ThreadPoolExecutor(min(16, os.cpu_count() or 8)) as pool: list(pool.map(picture, enumerate(scenes)))
drawn = [cv2.imread(str(out / s['picture'])) for s in scenes if s.get('picture')]
if drawn:
    cols, gap = min(5, len(drawn)), 12; rows = math.ceil(len(drawn) / cols)
    sheet = np.full((rows * (H + gap) + gap, cols * (W + gap) + gap, 3), 255, np.uint8)
    for i, f in enumerate(drawn): y, x = gap + i // cols * (H + gap), gap + i % cols * (W + gap); sheet[y:y + H, x:x + W] = f
    cv2.imwrite(str(out / 'grid.jpg'), sheet, [cv2.IMWRITE_JPEG_QUALITY, 85])

(out / 'draft.json').write_text(json.dumps({**identity, 'duration': {'before': round(plan['duration']['before'], 2), 'after': round(total, 2)}, 'scenes': scenes,
    'removed': plan['removed'], 'words': [{'n': w['n'], 'text': w['text'], **({'dropped': w['dropped']} if w['dropped'] else {})} for w in plan['allWords']]}, indent=1) + '\n')
