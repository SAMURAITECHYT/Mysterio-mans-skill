"""Stage 1b: narrate a storyboard with the free local Kokoro voice, in the video's language (pipeline/languages.json).
Writes projects/<name>/voice/<shot>.wav and voice/voice.json (durations + word timings).
Run through `npm run voice <project>`; no network or paid call is made.

  python voice.py <project dir> <models dir> [--language pt-BR]              the storyboard's Kokoro voice (default: the language's voice)
  python voice.py <project dir> <models dir> [--language pt-BR] --fallback   the offline fallback, used when the Microsoft voice cannot run

Kokoro v1.0 speaks English, Portuguese (Brazil), Spanish, French and Italian here (voices such as pf_dora, pm_alex, pm_santa
for pt-BR); a language with no row for "kokoro" in languages.json has no offline voice. It has no word durations, so word
timings are shared out by letter count.
"""
import json, re, sys
from pathlib import Path
import numpy as np
import soundfile as sf
import onnxruntime as ort
from kokoro_onnx import Kokoro
from phonemizer import phonemize
from voice_languages import entry, language_arg

project, models = Path(sys.argv[1]), Path(sys.argv[2])
fallback = '--fallback' in sys.argv[3:]
storyboard = json.loads((project / 'storyboard.json').read_text(encoding='utf-8'))
language = language_arg()
row = entry(language).get('kokoro')
if not row:
    sys.exit(f'The offline Kokoro voice has no {language} voice. Use the Microsoft voice for this language (voice.provider "microsoft"), and check the internet connection.')
if fallback:
    # The storyboard's voice may be a Microsoft voice name: the fallback always uses the language's own Kokoro voice.
    settings = {'provider': 'kokoro', 'voice': row['voice'], 'lang': row['lang'], 'language': language, 'speed': float(storyboard.get('voice', {}).get('speed', 1.0))}
else:
    settings = {'provider': 'kokoro', 'voice': row['voice'], 'lang': row['lang'], 'speed': 1.0, **storyboard.get('voice', {}), 'language': language}
if settings['provider'] != 'kokoro':
    sys.exit(f"Only the local 'kokoro' voice is wired here (storyboard asks for '{settings['provider']}').")
lang = settings['lang']
out = project / 'voice'; out.mkdir(exist_ok=True)
index_file = out / 'voice.json'
previous = json.loads(index_file.read_text(encoding='utf-8')) if index_file.exists() else {}
same_voice = False  # decided below, once the voice is known

options = ort.SessionOptions(); options.intra_op_num_threads = 4
session = ort.InferenceSession(str(models / 'kokoro-v1.0.onnx'), sess_options=options, providers=['CPUExecutionProvider'])
kokoro = Kokoro.from_session(session, str(models / 'voices-v1.0.bin'))
if settings['voice'] not in kokoro.get_voices():
    # A voice from the older Kokoro model (such as af_maple) is not in this one: use the language's own voice.
    print(f"  note: Kokoro has no voice named {settings['voice']}; using {row['voice']}.", file=sys.stderr)
    settings['voice'] = row['voice']
same_voice = all(previous.get(k) == settings[k] for k in ('provider', 'voice', 'speed', 'lang', 'language'))

def spread(tokens, duration):
    """Fallback timing: share the real duration between words by letter count."""
    weights = [len(t) + 2 for t in tokens]; total = sum(weights); at = 0.0; words = []
    for token, weight in zip(tokens, weights):
        end = at + duration * weight / total; words.append({'text': token, 'start': round(at, 3), 'end': round(end, 3)}); at = end
    return words

shots = {}
for shot in storyboard['shots']:
    # A shot id becomes a file name here: the same rule as the check (pipeline/timeline.js), so it cannot name a path.
    if not re.fullmatch(r'[a-z0-9-]+', str(shot.get('id') or '')):
        sys.exit(f"Shot {str(shot.get('id'))[:40]!r} needs an \"id\" made of lowercase letters, digits and dashes. Run the check on the storyboard first.")
    text = (shot.get('narration') or '').strip()
    if not text: continue
    old = previous.get('shots', {}).get(shot['id'])
    if same_voice and old and old['text'] == text and (out / old['file']).exists():
        shots[shot['id']] = old; print(f"  {shot['id']}: unchanged, kept"); continue
    raw = phonemize(text, language=lang, preserve_punctuation=True, with_stress=True).strip()
    if lang.startswith('en'):
        # English-only fixes: the phonemizer's rhotic and schwa symbols. Portuguese symbols must stay as they are.
        raw = raw.replace('ɚ', 'əɹ').replace('ɝ', 'ɜːɹ').replace('ɐ', 'ə').replace('ɬ', 'l')
    phones = ''.join(c for c in raw if c in kokoro.tokenizer.vocab)
    audio, rate = kokoro.create(phones, voice=settings['voice'], speed=settings['speed'], lang=lang, is_phonemes=True, sentence_pause=.12, clause_pause=.05)
    duration = len(audio) / rate
    tokens = text.split()
    words, timing = spread(tokens, duration), 'spread'
    file = f"{shot['id']}.wav"
    sf.write(out / file, audio, rate, subtype='PCM_16')
    shots[shot['id']] = {'text': text, 'file': file, 'duration': round(duration, 3), 'timing': timing, 'words': words}
    print(f"  {shot['id']}: {duration:.2f}s, {len(words)} words ({timing} timing)", flush=True)

index_file.write_text(json.dumps({**settings, 'shots': shots}, indent=2, ensure_ascii=False) + '\n', encoding='utf-8')
print(f"Narrated {len(shots)} shots with Kokoro {settings['voice']} ({lang}) -> {out.name}/")
