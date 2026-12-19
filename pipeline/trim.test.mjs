// Tests for trim.mjs — run with: node --test pipeline/trim.test.mjs   (needs ffmpeg)
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {existsSync, mkdirSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {after, test} from 'node:test';
import {root} from './check.mjs';
import {trim} from './trim.mjs';

const name = `trim-test-${process.pid}`, dir = join(root, 'projects', name), read = file => JSON.parse(readFileSync(join(dir, file), 'utf8'));
after(() => rmSync(dir, {recursive: true, force: true}));
const seconds = file => Number(spawnSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=duration', '-of', 'csv=p=0', join(dir, file)], {encoding: 'utf8'}).stdout);

// A clip edited the fast way (pipeline/precut.mjs) has its clean cut in footage.mp4 and no edit/clean.mp4.
test('a clip cut straight to footage.mp4 can be trimmed, and trimmed again, and keeps its corrected words', () => {
  mkdirSync(join(dir, 'edit'), {recursive: true});
  const made = spawnSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc=s=108x192:r=30:d=4', '-f', 'lavfi', '-i', 'sine=f=220:d=4', '-pix_fmt', 'yuv420p', '-shortest', join(dir, 'footage.mp4')], {encoding: 'utf8'});
  assert.equal(made.status, 0, made.stderr);
  const words = ['one', 'two', 'three', 'four'].map((text, i) => ({text, start: i, end: i + 1}));
  writeFileSync(join(dir, 'edit/words.json'), JSON.stringify(words));
  // the captions' words, corrected since the cut: "one" is two words
  writeFileSync(join(dir, 'words.json'), JSON.stringify([{text: 'On', start: 0, end: .5}, {text: 'E.', start: .5, end: 1}, ...words.slice(1)]));
  writeFileSync(join(dir, 'edit/edl.json'), JSON.stringify({output: 'footage.mp4', fps: 30, duration: {before: 5, after: 4}, segments: [{in: 0, out: 4, at: 0, length: 4}], cuts: []}));
  writeFileSync(join(dir, 'storyboard.json'), JSON.stringify({footage: {file: 'footage.mp4', duration: 4}, captionBreaks: [2], sections: [{id: 'a', start: 0, end: 2}, {id: 'b', start: 2, end: 4}]}));

  trim(name, [[1, 2]], {log: () => {}});
  for (const file of ['edit/clean.mp4', 'footage.mp4']) assert.ok(Math.abs(seconds(file) - 3) < .05, `${file} is ${seconds(file)} s`);
  assert.ok(Math.abs(seconds('edit/before-trims/clean.mp4') - 4) < .05, 'the untouched clip is kept');
  assert.deepEqual(read('edit/words.json').map(w => w.text), ['one', 'three', 'four']);
  assert.deepEqual(read('words.json').map(w => w.text), ['On', 'E.', 'three', 'four'], 'corrected words stay corrected');
  assert.deepEqual(read('storyboard.json').captionBreaks, [2], 'the break moves to the next word kept, "three"');
  assert.deepEqual(read('storyboard.json').sections.map(s => [s.start, s.end]), [[0, 1], [1, 3]]);

  trim(name, [[2, 3]], {log: () => {}});
  for (const file of ['edit/clean.mp4', 'footage.mp4']) assert.ok(Math.abs(seconds(file) - 2) < .05, `${file} is ${seconds(file)} s`);
  assert.ok(Math.abs(seconds('edit/before-trims/clean.mp4') - 4) < .05, 'the first trim’s copy is not replaced');
  assert.ok(!existsSync(join(dir, 'edit/.trimmed.mp4')));
});
