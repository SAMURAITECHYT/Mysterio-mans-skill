#!/usr/bin/env node
// The instant first draft of a raw take: mistakes and silences out, and one plain picture per sentence, in seconds.
//   node pipeline/instant.mjs <video file> <out folder> [--words words.json] [--language pt-BR] [--drop 12-15,40] [--keep 3-4] [--precut <folder>]
// No new video is written: draft.json lists the stretches of the recording that stay, and a player skips between them.
// Once the cut is approved, `node pipeline/graphics.mjs` makes exactly that cut for real and puts graphics on it.
// --language: the language spoken, as a locale code (pipeline/languages.json). Left out, it is CONTENTSKILLS_LANGUAGE, else
//           the user's own (settings me.language), else English. English is heard as before; any other language by the
//           multilingual model of pipeline/transcribe.py.
// --words: the words already heard (words.json of an earlier draft), so that trying another cut takes under a second.
// --precut: start making the cut for real in that folder, in the background, as soon as it is known what is cut
//           (pipeline/precut.mjs). The user will most likely approve it, and then graphics.mjs finds the footage waiting.
//   node pipeline/instant.mjs --warm        only load the speech model, so the first draft after a start is quick too
//   node pipeline/instant.mjs --serve       keep the speech model loaded for the drafts to come (pipeline/listen.py --serve);
//                                           runs until stopped. Drafts use it when it is there and work without it.
// Writes into the folder: words.json, draft.json (pipeline/instant.py), 01.jpg ... (one per scene) and grid.jpg.
import {spawn, spawnSync} from 'node:child_process';
import {copyFileSync, existsSync, mkdirSync, readFileSync, rmSync} from 'node:fs';
import {connect} from 'node:net';
import {join, resolve} from 'node:path';
import {effectsPython, root, transcribeModels, transcribePython} from './tools.mjs';
import {spokenCode, transcriptMatchesLanguage} from './cut.mjs';
import {settings} from './settings.mjs';

// A socket's path may not be long (104 characters on a Mac): where it is too long the listener does not start, and every draft loads the model itself.
const SOCKET = join(root, '.tools', 'listener.sock'), FACE_MODEL = join(root, 'library/models/yunet/face_detection_yunet_2026may.onnx');
const sh = (command, args, what) => new Promise((ok, bad) => { const child = spawn(command, args, {stdio: ['ignore', 'ignore', 'pipe']}); let stderr = ''; child.stderr.on('data', d => stderr += d);
  child.on('error', e => bad(Error(`${what} failed: ${e.message}`))); child.on('close', code => code === 0 ? ok() : bad(Error(stderr.trim().split('\n').slice(-6).join('\n') || `${what} failed.`))); });
/** Asks the listener that is kept running; null when there is none (or it went away), so the caller listens itself. */
const ask = (source, output) => new Promise(ok => {
  if (!existsSync(SOCKET)) return ok(null);
  let text = ''; const socket = connect(SOCKET), none = () => ok(null);
  socket.on('error', none); socket.on('connect', () => socket.write(JSON.stringify({source, output}) + '\n'));
  socket.on('data', d => text += d); socket.on('end', () => { try { ok(JSON.parse(text)); } catch { none(); } });
});

try {
  if (process.argv[2] === '--warm') process.exit(spawnSync(transcribePython(), [join(root, 'pipeline/listen.py'), '--warm', transcribeModels()], {stdio: 'ignore'}).status ?? 1);
  if (process.argv[2] === '--serve') {
    const listener = spawn(transcribePython(), [join(root, 'pipeline/listen.py'), '--serve', SOCKET, transcribeModels()], {stdio: 'ignore'});
    const stop = () => { listener.kill(); rmSync(SOCKET, {force: true}); process.exit(0); };
    process.on('SIGTERM', stop); process.on('SIGINT', stop); process.on('SIGHUP', stop);
    await new Promise(ok => listener.on('close', ok)); rmSync(SOCKET, {force: true}); process.exit(1);
  }
  const argv = process.argv.slice(2), valued = ['--words', '--drop', '--keep', '--precut', '--language'];
  const [video, folder] = argv.filter((a, i) => !a.startsWith('--') && !valued.includes(argv[i - 1]));
  if (!video || !folder) throw Error('Usage: node pipeline/instant.mjs <video file> <out folder> [--words words.json] [--language <code>] [--drop 12-15,40] [--keep 3-4]');
  const source = resolve(video), out = resolve(folder), words = join(out, 'words.json'), value = name => argv.includes(name) ? argv[argv.indexOf(name) + 1] : undefined;
  if (argv.includes('--language') && (!value('--language') || value('--language').startsWith('--'))) {
    throw Error('Usage: node pipeline/instant.mjs <video file> <out folder> [--words words.json] [--language <code>] [--drop 12-15,40] [--keep 3-4]');
  }
  // A code that is not one is refused in a sentence, before a model is loaded.
  const language = value('--language') || process.env.CONTENTSKILLS_LANGUAGE || settings().me?.language || 'en-US';
  const whisper = spokenCode(language, value('--language') ? '--language' : process.env.CONTENTSKILLS_LANGUAGE ? 'CONTENTSKILLS_LANGUAGE' : 'me.language');
  const since = t => ((Date.now() - t) / 1000).toFixed(1), began = Date.now();
  mkdirSync(out, {recursive: true}); rmSync(join(out, '.cut.json'), {force: true});
  // The words of an earlier draft are used again only if they were heard in this language: once the language is changed
  // (in the settings, or with --language), the recording is heard again. Nothing is printed about it: the first line
  // this prints is the summary of the cut, and the tools read it there.
  const given = value('--words') ? resolve(value('--words')) : null, usable = given && transcriptMatchesLanguage(given, language);
  if (usable) { if (given !== words) copyFileSync(given, words); }
  else if (whisper !== 'en') {
    // Parakeet and listen.py are English-only; use the pinned multilingual Whisper model for other languages.
    await sh(transcribePython(), [join(root, 'pipeline/transcribe.py'), source, words, transcribeModels(), '--language', whisper], 'Hearing the words');
  } else {
    const answer = await ask(source, words);
    if (answer?.error) throw Error(answer.error);
    if (!answer) await sh(transcribePython(), [join(root, 'pipeline/listen.py'), source, words, transcribeModels()], 'Hearing the words');
  }
  const heard = since(began), t = Date.now();
  const cutting = sh(effectsPython(), [join(root, 'pipeline/instant.py'), source, words, out, FACE_MODEL, ...['--drop', '--keep'].flatMap(f => value(f) ? [f, value(f)] : [])], 'Cutting');
  cutting.catch(() => {});
  if (value('--precut')) {
    // As soon as it is known what is cut: stop a cut still being made of an earlier draft, and start this one's.
    const pre = resolve(value('--precut')), known = join(out, '.cut.json'); let over = false; cutting.finally(() => { over = true; }).catch(() => {});
    while (!existsSync(known) && !over) await new Promise(ok => setTimeout(ok, 15));
    if (existsSync(known)) {
      try { const old = JSON.parse(readFileSync(join(pre, 'job.json'), 'utf8')).pid; process.kill(old); } catch {}
      rmSync(pre, {recursive: true, force: true}); mkdirSync(join(pre, 'draft'), {recursive: true});
      copyFileSync(known, join(pre, 'draft/draft.json')); copyFileSync(words, join(pre, 'draft/words.json'));
      spawn(process.execPath, [join(root, 'pipeline/precut.mjs'), source, join(pre, 'draft'), pre], {stdio: 'ignore', detached: true, cwd: root}).unref();
    }
  }
  await cutting; rmSync(join(out, '.cut.json'), {force: true});
  const draft = JSON.parse(readFileSync(join(out, 'draft.json'), 'utf8'));
  console.log(`${draft.duration.before}s -> ${draft.duration.after}s, ${draft.scenes.length} scenes, in ${since(began)} s (words ${heard} s, cut and pictures ${since(t)} s)`);
  // Word numbers, so that another cut can be asked for with --drop and --keep.
  draft.scenes.forEach((s, i) => console.log(`${i + 1}. ${s.at.toFixed(1)}s, words ${s.words[0]}-${s.words[1]}: ${s.text}`));
  for (const r of draft.removed) console.log(`Removed (${r.reason}): "${r.text}"`);
} catch (error) { console.error(error.message); process.exitCode = 1; }
