// Tests for cache.mjs: what makes a kept frame or a kept moment of the graphics map count as changed.
// Run with: node --test pipeline/cache.test.mjs
import {after, test} from 'node:test';
import assert from 'node:assert/strict';
import {copyFileSync, mkdirSync, readFileSync, rmSync, utimesSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {fileStamp, footageFrameKeys, mapKeys} from './cache.mjs';
import {buildFootageTimeline} from './timeline.js';
import {root} from './tools.mjs';

const example = join(root, 'examples/talking-head'), read = name => JSON.parse(readFileSync(join(example, name), 'utf8'));
const words = read('words.json').words, faces = read('faces.json');
const project = `cache-test-${process.pid}`, dir = join(root, 'projects', project);
mkdirSync(join(dir, 'out'), {recursive: true});
after(() => rmSync(dir, {recursive: true, force: true}));

const board = change => { const storyboard = read('storyboard.json'); change?.(storyboard); return storyboard; };
const lineOf = storyboard => buildFootageTimeline(storyboard, words, faces);
const framesOf = storyboard => Math.floor(lineOf(storyboard).duration * lineOf(storyboard).format.fps);
const keysOf = async storyboard => { const timeline = lineOf(storyboard); return (await footageFrameKeys(project, storyboard, timeline, {scale: .5, frames: framesOf(storyboard), words: timeline.words, edl: null})).keys; };
const mapOf = async (storyboard, frames = Array.from({length: framesOf(storyboard)}, (_, i) => i)) => { const timeline = lineOf(storyboard); return mapKeys(project, storyboard, timeline, {rate: 5, count: Math.ceil(timeline.duration * 5 - 1e-9), edl: null, frames}); };
const changed = (a, b) => a.flatMap((key, i) => key === b[i] ? [] : [i]);

test('a file written out again with the same content is the same file', () => {
  const font = join(dir, 'a.woff2'), copy = join(dir, 'b.woff2'), other = join(dir, 'c.woff2');
  writeFileSync(font, Buffer.from([0, 1, 2, 3])); copyFileSync(font, copy); utimesSync(copy, 1, 1);
  writeFileSync(other, Buffer.from([0, 1, 2, 4]));
  assert.equal(fileStamp(copy), fileStamp(font));
  assert.notEqual(fileStamp(other), fileStamp(font));
});

test('the graphics map is not needed while captions are hidden', async () => {
  const hidden = board(s => { s.captionTrack = [{start: 0, end: s.footage.duration, hide: true}]; });
  assert.equal((await mapOf(hidden)).needed.filter(Boolean).length, 0);
  assert.ok((await mapOf(board())).needed.filter(Boolean).length > 0);
});

test('one picture needs only the moments its own caption is placed by', async () => {
  const at = words[10].start + .01, {needed} = await mapOf(board(s => { delete s.captionTrack; }), [Math.round(at * 30)]);
  const used = needed.flatMap((on, i) => on ? [i / 5] : []);
  assert.ok(used.length > 0 && used.length < 30, `${used.length} moments`);
  assert.ok(used.every(t => Math.abs(t - at) < 5), used.join(' '));
});

test('a graphic changed in one scene leaves the moments of the others as they were', async () => {
  const last = board().overlays.reduce((a, b) => b.start > a.start ? b : a), index = board().overlays.findIndex(o => o.start === last.start && o.piece === last.piece);
  const a = await mapOf(board()), b = await mapOf(board(s => { s.overlays[index].props = {...s.overlays[index].props, changed: true}; }));
  const moved = changed(a.keys, b.keys).map(i => i / 5);
  assert.ok(moved.length > 0);
  assert.ok(moved.every(t => t >= last.start && t < last.end), moved.join(' '));
});

test('a caption is drawn again only when its own part of the graphics map changes', async () => {
  const storyboard = board(s => { delete s.captionTrack; }), count = Math.ceil(lineOf(storyboard).duration * 5 - 1e-9), file = join(dir, 'out/occupancy.json');
  const write = frames => writeFileSync(file, JSON.stringify({fps: 5, cols: 4, rows: 1, cell: 20, frames}));
  const empty = new Array(count).fill('00'); write(empty);
  const before = await keysOf(storyboard), spot = Math.round(words[10].start * 5), full = [...empty]; full[spot] = 'f0'; write(full);
  const redrawn = changed(before, await keysOf(storyboard)).map(i => i / 30);
  assert.ok(redrawn.length > 0);
  assert.ok(redrawn.every(t => Math.abs(t - spot / 5) < 5), `${redrawn[0]} to ${redrawn.at(-1)}`);
});

test('a caption span that changes only the size draws its captions again', async () => {
  const plain = board(s => { s.captionTrack = [{start: 2, end: 4, size: 1}]; }), big = board(s => { s.captionTrack = [{start: 2, end: 4, size: 1.8}]; });
  const redrawn = changed(await keysOf(plain), await keysOf(big)).map(i => i / 30);
  assert.ok(redrawn.length > 0);
  assert.ok(redrawn.every(t => t >= 2 && t < 4), `${redrawn[0]} to ${redrawn.at(-1)}`);
});

test('a caption is drawn again only when the face moves under its own phrase', async () => {
  const bare = s => { delete s.captionTrack; s.zooms = []; s.layouts = []; s.overlays = []; }, at = words[10].start;
  const before = await keysOf(board(bare));
  const zoomed = changed(before, await keysOf(board(s => { bare(s); s.zooms = [{start: at, end: at + 1, scale: 1.3}]; }))).map(i => i / 30);
  const split = changed(before, await keysOf(board(s => { bare(s); s.layouts = [{at: at + 1, to: 'bottom', ramp: 0}, {at: at + 2, to: 'full', ramp: 0}]; }))).map(i => i / 30);
  for (const redrawn of [zoomed, split]) {
    assert.ok(redrawn.length > 0);
    assert.ok(redrawn.every(t => t > at - .1 && t < at + 5), `${redrawn[0]} to ${redrawn.at(-1)}`);
  }
});
