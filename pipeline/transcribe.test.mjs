// Tests for what pipeline/transcribe.py checks before it loads a speech model — run with:
//   node --test pipeline/transcribe.test.mjs   (needs ffmpeg and the installed transcriber: run it from the run folder, .pipeline/;
//   where it is not installed, the tests are skipped)
// Nothing is downloaded: the transcriber runs offline, and the tests that need the English model are skipped without it.
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {existsSync, mkdirSync, mkdtempSync, readdirSync, realpathSync, rmSync, symlinkSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {after, test} from 'node:test';
import {root, transcribeModels, transcribePython} from './tools.mjs';

let skip = false; try { transcribePython(); transcribeModels(); } catch (error) { skip = error.message; }
const dir = mkdtempSync(join(tmpdir(), 'transcribe-test-')), sound = join(dir, 'tone.wav');
after(() => rmSync(dir, {recursive: true, force: true}));
spawnSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'sine=frequency=220:duration=1', '-ar', '16000', '-ac', '1', sound]);

/** transcribe.py on a second of tone, with `models` as its model folder and no network: {status, said}. */
function hear(models, ...flags) {
  const r = spawnSync(transcribePython(), [join(root, 'pipeline/transcribe.py'), sound, join(dir, 'words.json'), models, ...flags], {encoding: 'utf8', env: {...process.env, HF_HUB_OFFLINE: '1'}});
  return {status: r.status, said: r.stdout + r.stderr};
}
/** A model folder of its own, laid out as an older install has it (faster-whisper-<name>/). */
const folder = name => { const models = mkdtempSync(join(dir, 'models-')), to = join(models, `faster-whisper-${name}`); mkdirSync(to); return {models, to}; };
/** That folder with the installed model's own files in it (links, nothing is copied); null when the model is not installed. */
function installed(name) {
  const snapshots = join(transcribeModels(), `models--Systran--faster-whisper-${name}`, 'snapshots');
  const from = existsSync(snapshots) && readdirSync(snapshots).map(s => join(snapshots, s)).find(s => existsSync(join(s, 'model.bin')));
  if (!from) return null;
  const made = folder(name);
  for (const file of readdirSync(from)) symlinkSync(realpathSync(join(from, file)), join(made.to, file));
  return made;
}

test('a model folder whose files are not the pinned ones is refused before anything is loaded', {skip}, () => {
  const {models, to} = folder('small');
  for (const file of ['config.json', 'model.bin', 'tokenizer.json', 'vocabulary.txt']) writeFileSync(join(to, file), 'not the model');
  const changed = hear(models, '--language', 'pt');
  assert.equal(changed.status, 1);
  assert.match(changed.said, /^Whisper model "small" checksum mismatch for config\.json .*Refusing to load unverified model\.$/m);
  assert.doesNotMatch(changed.said, /Traceback/);

  rmSync(join(to, 'config.json'));
  const missing = hear(models, '--language', 'pt');
  assert.equal(missing.status, 1);
  assert.match(missing.said, /^Whisper model "small" is missing expected file "config\.json"/m);
});

test('a file the loader would read in place of a verified one is refused, though every pinned file is right', {skip}, t => {
  const made = installed('small.en');
  if (!made) return t.skip('the English speech model is not installed');
  assert.equal(hear(made.models).status, 0, 'the installed model itself passes the check and loads');
  for (const extra of ['vocabulary.json', 'preprocessor_config.json']) {
    writeFileSync(join(made.to, extra), '{}');
    const r = hear(made.models);
    assert.equal(r.status, 1, extra);
    assert.match(r.said, new RegExp(`holds "${extra.replace('.', '\\.')}", which is not part of the pinned model`));
    rmSync(join(made.to, extra));
  }
  // What the loader does not read does not matter.
  writeFileSync(join(made.to, 'README.md'), 'notes');
  assert.equal(hear(made.models).status, 0);
});

test('a model that is not on this computer and cannot be fetched says so in a sentence', {skip}, () => {
  const r = hear(mkdtempSync(join(dir, 'empty-')), '--language', 'pt');
  assert.equal(r.status, 1);
  assert.match(r.said, /^The speech model for languages other than English \("small", about 480 MB\) is not on this computer yet and could not be downloaded from huggingface\.co/m);
  assert.doesNotMatch(r.said, /Traceback/);
});

test('Greek is heard by the large-v3 model its row in languages.json names, other languages by small', {skip}, () => {
  const greek = hear(mkdtempSync(join(dir, 'empty-')), '--language', 'el');
  assert.equal(greek.status, 1);
  assert.match(greek.said, /^The speech model \("large-v3", about 3 GB\) is not on this computer yet and could not be downloaded from huggingface\.co/m);
  const portuguese = hear(mkdtempSync(join(dir, 'empty-')), '--language', 'pt');
  assert.match(portuguese.said, /\("small", about 480 MB\)/);
});

test('a large-v3 folder whose files are not the pinned ones is refused before anything is loaded', {skip}, () => {
  const {models, to} = folder('large-v3');
  for (const file of ['config.json', 'model.bin', 'preprocessor_config.json', 'tokenizer.json', 'vocabulary.json']) writeFileSync(join(to, file), 'not the model');
  const r = hear(models, '--language', 'el');
  assert.equal(r.status, 1);
  assert.match(r.said, /^Whisper model "large-v3" checksum mismatch for config\.json .*Refusing to load unverified model\.$/m);
  assert.doesNotMatch(r.said, /Traceback/);
});
