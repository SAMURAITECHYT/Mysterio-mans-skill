// Tests for what cut.py drops from a recording, by the language it was heard in — run with:
//   node --test pipeline/cut.test.mjs   (needs ffmpeg and the installed tools: run it from the run folder, .pipeline/;
//   where they are not installed, the tests are skipped)
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {after, test} from 'node:test';
import {effectsPython, root} from './tools.mjs';

let skip = false; try { effectsPython(); } catch (error) { skip = error.message; }
const dir = mkdtempSync(join(tmpdir(), 'cut-test-')), sound = join(dir, 'take.mp4');
after(() => rmSync(dir, {recursive: true, force: true}));
spawnSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=gray:s=160x90:r=30:d=8', '-f', 'lavfi', '-i', 'sine=frequency=220:duration=8', '-shortest', '-pix_fmt', 'yuv420p', sound]);

/** What cut.py would drop of these words, said one after the other: ["um: filler", ...]. `language` as a transcriber writes it. */
function dropped(text, language) {
  const words = text.split(' ').map((t, i) => ({text: t, start: +(i * .45).toFixed(3), end: +(i * .45 + .4).toFixed(3)}));
  const file = join(dir, 'words.json'), out = join(dir, 'plan.json');
  writeFileSync(file, JSON.stringify({source: 'take.mp4', ...(language ? {language} : {}), duration: 8, words}));
  const r = spawnSync(effectsPython(), [join(root, 'pipeline/cut.py'), sound, file, out], {encoding: 'utf8'});
  assert.equal(r.status, 0, r.stderr);
  return JSON.parse(readFileSync(out, 'utf8')).allWords.filter(w => w.dropped).map(w => `${w.text}: ${w.dropped}`);
}

test('an English recording loses its fillers and stutters, with or without a language in the words file', {skip}, () => {
  const expected = ['um,: filler', 'the: stutter', 'like,: filler'];
  assert.deepEqual(dropped('So um, we mix the the flour, like, slowly.'), expected);
  assert.deepEqual(dropped('So um, we mix the the flour, like, slowly.', 'en'), expected);
});

test('a recording in another language keeps the words that are fillers only in English', {skip}, () => {
  // "um" is "a" in Portuguese, "er" is "he" in German.
  assert.deepEqual(dropped('Hoje vou fazer um bolo, ah, que delícia.', 'pt'), []);
  assert.deepEqual(dropped('Dann sagt er, like, mm, das ist gut.', 'de'), []);
});

test('words of another language are told apart by their own letters, and a stutter is still found', {skip}, () => {
  assert.deepEqual(dropped('A avó avô chegaram cedo.', 'pt'), []);      // stripped to a-z these two were one word, said twice
  assert.deepEqual(dropped('Isso é é muito bom.', 'pt'), ['é: stutter']);      // and "é" was no word at all
  assert.deepEqual(dropped('これ これ は 本 です。', 'ja'), ['これ: stutter']);
});

test('a Greek recording loses its own hesitations and keeps its words', {skip}, () => {
  assert.deepEqual(dropped('Λοιπόν εεε, πίνε νερό, εμ, κάθε μέρα.', 'el'), ['εεε,: filler', 'εμ,: filler']);
  assert.deepEqual(dropped('Λοιπόν εεε, πίνε νερό, εμ, κάθε μέρα.', 'pt'), []);      // the Greek list is for Greek only
});
