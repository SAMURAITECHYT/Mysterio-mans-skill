"""Stage 1b (free, online): narrate a storyboard with a Microsoft neural voice through Edge's read-aloud service.
No key and no credits, but it needs the internet. voice.mjs falls back to the local Kokoro Portuguese voice when this fails.
Writes projects/<name>/voice/<shot>.wav and voice/voice.json (durations + word timings), like voice.py.

  python voice_microsoft.py <project dir> [--language pt-BR]     narrate (only new or changed lines are sent again)

The language (--language, from the storyboard's "language" or the user's settings) picks the voice: pipeline/languages.json.
Storyboard, to choose another voice of that language: "voice": {"provider": "microsoft", "voice": "pt-BR-AntonioNeural", "speed": 1.0}
Brazilian Portuguese voices: pt-BR-FranciscaNeural (female), pt-BR-AntonioNeural (male), pt-BR-ThalitaMultilingualNeural.
"speed" is applied afterwards with ffmpeg atempo (pitch kept), like the other voices; word timings are scaled to match.
"""
import asyncio, base64, json, re, subprocess, sys, tempfile
from pathlib import Path

import edge_tts

from voice_languages import entry, language_arg


def words_from_boundaries(events):
    """WordBoundary events come in 100 ns ticks: turn them into seconds."""
    return [{'text': text, 'start': offset / 1e7, 'end': (offset + duration) / 1e7} for text, offset, duration in events]


async def synthesize(text, voice):
    communicate = edge_tts.Communicate(text, voice, boundary='WordBoundary')
    audio, events = b'', []
    async for chunk in communicate.stream():
        if chunk['type'] == 'audio': audio += chunk['data']
        elif chunk['type'] == 'WordBoundary': events.append((chunk['text'], chunk['offset'], chunk['duration']))
    if not audio: raise RuntimeError('Microsoft returned no audio')
    return audio, words_from_boundaries(events)


def main():
    project = Path(sys.argv[1])
    storyboard = json.loads((project / 'storyboard.json').read_text(encoding='utf-8'))
    language = language_arg()
    s = {'provider': 'microsoft', 'language': language, 'speed': 1.0, **storyboard.get('voice', {})}
    s['language'] = language
    s['voice'] = s.get('voice') or entry(language)['microsoft']
    if not s['voice'].startswith(language + '-'):
        print(f"  note: the voice {s['voice']} is not a {language} voice, so it will not speak {language} well.", file=sys.stderr)
    if s['provider'] != 'microsoft': sys.exit(f"voice_microsoft.py narrates only the 'microsoft' provider (storyboard asks for '{s['provider']}').")
    out = project / 'voice'; out.mkdir(exist_ok=True)
    index_file = out / 'voice.json'
    previous = json.loads(index_file.read_text(encoding='utf-8')) if index_file.exists() else {}
    same_voice = all(previous.get(k) == s.get(k) for k in ('provider', 'voice', 'language'))
    speed = float(s['speed'])
    shots, sent = {}, 0
    for shot in storyboard['shots']:
        # A shot id becomes a file name here: the same rule as the check (pipeline/timeline.js), so it cannot name a path.
        if not re.fullmatch(r'[a-z0-9-]+', str(shot.get('id') or '')):
            sys.exit(f"Shot {str(shot.get('id'))[:40]!r} needs an \"id\" made of lowercase letters, digits and dashes. Run the check on the storyboard first.")
        text = (shot.get('narration') or '').strip()
        if not text: continue
        raw = out / f"{shot['id']}.ms.json"
        old = json.loads(raw.read_text(encoding='utf-8')) if raw.exists() else None
        if not (same_voice and old and old.get('text') == text):
            audio, words = asyncio.run(synthesize(text, s['voice']))
            old = {'text': text, 'audio': base64.b64encode(audio).decode(), 'words': words}
            raw.write_text(json.dumps(old), encoding='utf-8'); sent += 1
        file = f"{shot['id']}.wav"
        with tempfile.NamedTemporaryFile(suffix='.mp3', delete=False) as tmp:
            tmp.write(base64.b64decode(old['audio'])); tmp.close()
            subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', tmp.name, '-af', f'atempo={speed}', '-ar', '44100', '-ac', '1', str(out / file)], check=True)
        Path(tmp.name).unlink(missing_ok=True)
        duration = float(subprocess.run(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', str(out / file)],
                                        capture_output=True, text=True).stdout)
        tokens = text.split()
        words = [{'text': w['text'], 'start': round(w['start'] / speed, 3), 'end': round(w['end'] / speed, 3)} for w in old['words']]
        if len(words) == len(tokens):
            for w, t in zip(words, tokens): w['text'] = t
            timing = 'model'
        else:
            # Share the real duration between the words by letter count, the same fallback as the Kokoro voice.
            weights = [len(t) + 2 for t in tokens]; total = sum(weights); at = 0.0; words = []
            for token, weight in zip(tokens, weights):
                end = at + duration * weight / total; words.append({'text': token, 'start': round(at, 3), 'end': round(end, 3)}); at = end
            timing = 'spread'
        shots[shot['id']] = {'text': text, 'file': file, 'duration': round(duration, 3), 'timing': timing, 'words': words}
        print(f"  {shot['id']}: {duration:.2f}s, {len(words)} words ({timing} timing)", flush=True)
    index_file.write_text(json.dumps({**s, 'shots': shots}, indent=2, ensure_ascii=False) + '\n', encoding='utf-8')
    print(f"Narrated {len(shots)} shots with Microsoft {s['voice']} at x{speed} -> {out.name}/  ({sent} sent to Microsoft this run)")


if __name__ == '__main__':
    main()
