// Tests for thumbnails.mjs — run with: node --test pipeline/thumbnails.test.mjs
// The choice is tested on made-up measurements, with no video. The last test runs the whole command on a small video it
// makes itself (needs ffmpeg and the effects tools that setup installs; skipped without them).
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {after, test} from 'node:test';
import {effectsPython, root} from './tools.mjs';
import {pickFrames, readArgs, reasonFor, scoreFrames, thumbnails} from './thumbnails.mjs';

/** One measured moment, as pipeline/thumbnails.py writes it: an ordinary, well-lit, steady picture unless told otherwise. */
const moment = (t, over = {}) => ({t, frame: Math.round(t * 30), sharpness: 400, motion: .02, change: .02, brightness: .5, contrast: .22, dark: .01, bright: .01, face: null, ...over});
/** Moments every `step` seconds up to `seconds`, each changed by `over(t)`. */
const video = (seconds, step, over = () => ({})) => Array.from({length: Math.round(seconds / step)}, (_, i) => +(i * step).toFixed(3)).map(t => moment(t, over(t)));
const times = picks => picks.map(f => f.t);
const apart = picks => Math.min(...picks.slice(1).map((f, i) => f.t - picks[i].t));

test('a sharp, steady frame with a face scores above a soft one, a moving one and one without a face', () => {
  const [good, soft, moving, faceless, flash, black] = scoreFrames([
    moment(0, {face: {area: .08}}), moment(1, {sharpness: 20, face: {area: .08}}), moment(2, {motion: .2, face: {area: .08}}), moment(3),
    moment(4, {brightness: .97, contrast: .03, bright: .99}), moment(5, {brightness: .01, contrast: .01, dark: 1}),
    ...video(20, 1).map(f => ({...f, t: f.t + 6})),          // the rest of the video: what "sharp" and "calm" are measured against
  ]);
  for (const worse of [soft, moving, faceless]) assert.ok(good.score > worse.score + .1, `${good.score} against ${worse.score}`);
  assert.ok(soft.scores.sharp < .3 && moving.scores.steady === 0 && faceless.scores.face === 0);
  assert.deepEqual([good.blank, flash.blank, black.blank], [false, true, true]);
  assert.equal(reasonFor(good), 'sharp, steady, face in frame, good contrast');
  assert.equal(reasonFor(moving), 'sharp, face in frame, good contrast');
});

test('the shortlist is made of the sharp, steady moments', () => {
  const good = new Set([2, 6.5, 11, 17.5]);
  const scored = scoreFrames(video(20, .5, t => good.has(t) ? {sharpness: 900, motion: .01} : t % 2 ? {sharpness: 40} : {motion: .15}));
  assert.deepEqual(times(pickFrames(scored, 4, 20)), [...good]);
});

test('no two picks are from the same moment, however good its neighbours, and the count is honoured', () => {
  // The best frames of the whole video sit together between 10 and 12 seconds.
  const scored = scoreFrames(video(60, .2, t => t >= 10 && t < 12 ? {sharpness: 2000, motion: .005, face: {area: .1}} : {}));
  const picks = pickFrames(scored, 12, 60);
  assert.equal(picks.length, 12);
  assert.deepEqual(times(picks), [...times(picks)].sort((a, b) => a - b), 'in the order they come in the video');
  assert.ok(apart(picks) >= 2.5 - 1e-9, `the closest two are ${apart(picks)} s apart; 12 picks of a minute stay 2.5 s apart`);
  assert.equal(picks.filter(f => f.t >= 10 && f.t < 12).length, 1);
  // A short video: a second apart, never closer.
  assert.ok(apart(pickFrames(scoreFrames(video(8, .2)), 6, 8)) >= 1 - 1e-9);
});

test('one scene cannot take every place while other scenes have frames', () => {
  // Four scenes of ten seconds; every frame of the first scores above every frame of the others.
  const scenes = t => ({...(t > 0 && t % 10 === 0 ? {change: .4} : {}), ...(t < 10 ? {sharpness: 1500, face: {area: .1}} : {sharpness: 300})});
  const scored = scoreFrames(video(40, .5, scenes));
  assert.deepEqual([...new Set(scored.map(f => f.scene))], [0, 1, 2, 3]);
  assert.deepEqual(pickFrames(scored, 4, 40).map(f => f.scene), [0, 1, 2, 3]);
  assert.deepEqual(pickFrames(scored, 8, 40).map(f => f.scene), [0, 0, 1, 1, 2, 2, 3, 3]);
  // A scene too short for its share leaves its places to the others: the count is still met.
  const short = scoreFrames(video(30, .5, t => t === 29 ? {change: .4} : {}));
  const picks = pickFrames(short, 6, 30);
  assert.equal(picks.length, 6);
  assert.deepEqual(picks.map(f => f.scene), [0, 0, 0, 0, 0, 1]);
  // Four places and three scenes, each scoring below the one before: every scene has its first place before any has a second.
  const three = scoreFrames(video(30, .5, t => ({...(t > 0 && t % 10 === 0 ? {change: .4} : {}), sharpness: t < 10 ? 1500 : t < 20 ? 700 : 300})));
  assert.deepEqual(pickFrames(three, 4, 30).map(f => f.scene), [0, 0, 1, 2]);
});

test('a video with fewer usable moments than asked for gives what it has', () => {
  const few = scoreFrames([moment(0), moment(2), moment(4)]);
  assert.deepEqual(times(pickFrames(few, 12, 5)), [0, 2, 4]);
  // Moments closer than a second are one moment; a blank frame is never offered.
  assert.deepEqual(times(pickFrames(scoreFrames([moment(0), moment(.4), moment(.8), moment(3, {contrast: .01, dark: 1})]), 12, 4)).length, 1);
  assert.deepEqual(pickFrames(scoreFrames([moment(0, {contrast: .005, dark: 1})]), 12, 1), []);
  // A video that is plain from end to end still gets its frames, said to be plain; one single tone has nothing to offer.
  const plain = scoreFrames([moment(0, {contrast: .03}), moment(2, {contrast: .04}), moment(4, {contrast: .002, dark: 1})]);
  assert.deepEqual(plain.map(f => f.blank), [true, true, true]);
  assert.deepEqual(times(pickFrames(plain, 12, 5)), [0, 2]);
  assert.equal(reasonFor(pickFrames(plain, 12, 5)[0]), 'a plain picture: the video has none with more in it');
  // With one clear moment in it, the plain ones are left out again.
  assert.deepEqual(times(pickFrames(scoreFrames([moment(0, {contrast: .03}), moment(2), moment(4, {contrast: .04})]), 12, 5)), [2]);
  assert.deepEqual(pickFrames([], 12, 0), []);
});

test('the arguments are a project name and a count from 4 to 24, and nothing else', () => {
  assert.deepEqual(readArgs(['my-video']), {project: 'my-video', count: 12});
  assert.deepEqual(readArgs(['my-video', '--count', '4']), {project: 'my-video', count: 4});
  assert.deepEqual(readArgs(['my-video', '--count', '24']), {project: 'my-video', count: 24});
  for (const count of ['3', '25', '99', '0', '-5', '8.5', '1e1', 'twelve', '']) assert.throws(() => readArgs(['my-video', '--count', count]), /--count takes a whole number from 4 to 24/, count);
  for (const bad of [[], ['../other'], ['-x'], ['My Video'], ['my-video', '--count'], ['my-video', '--sheet', '8'], ['my-video', '--count', '8', 'more'], ['my-video', 'other']]) assert.throws(() => readArgs(bad), /Usage/, bad.join(' '));
});

let skip = false; try { effectsPython(); } catch (error) { skip = error.message; }
const name = `thumbnails-test-${process.pid}`, dir = join(root, 'projects', name), folder = join(dir, 'out', 'thumbnails'), lock = join(dir, 'out', '.make.lock');
after(() => rmSync(dir, {recursive: true, force: true}));
const size = file => spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', file], {encoding: 'utf8'}).stdout.trim();

test('the command writes the numbered frames, the sheet and the list, and a second run leaves no number behind', {skip}, async () => {
  mkdirSync(join(dir, 'out'), {recursive: true});
  await assert.rejects(thumbnails(name, 4), /must be made first/);
  assert.deepEqual(readdirSync(join(dir, 'out')), [], 'nothing is written without a video');

  // Ten seconds: a test card with a counter, a second of black from 4 to 5, then colour bars.
  const part = (source, seconds) => ['-f', 'lavfi', '-i', `${source}=s=270x480:r=30:d=${seconds}`];
  const made = spawnSync('ffmpeg', ['-v', 'error', '-y', ...part('testsrc2', 4), ...part('color', 1), ...part('smptebars', 5), '-filter_complex', 'concat=n=3:v=1:a=0', '-pix_fmt', 'yuv420p', join(dir, 'out/cut.mp4')], {encoding: 'utf8'});
  assert.equal(made.status, 0, made.stderr);

  const first = await thumbnails(name, 8);
  assert.ok(first.frames.length > 4 && first.frames.length <= 8, `${first.frames.length} frames`);
  const files = result => [...result.frames.map(f => f.file), 'sheet.jpg', 'thumbnails.json'].sort();
  assert.deepEqual(readdirSync(folder).sort(), files(first));
  assert.deepEqual(first.frames.map(f => f.file), first.frames.map((_, i) => `${String(i + 1).padStart(2, '0')}.jpg`));
  for (const f of first.frames) {
    assert.equal(size(join(folder, f.file)), '270,480', 'a pick is the video’s full size');
    assert.ok(f.t < 3.95 || f.t > 5, `a black frame was offered, at ${f.t} s`);
    assert.ok(f.reason.length > 0 && f.score >= 0 && f.score <= 1);
  }
  assert.deepEqual(JSON.parse(readFileSync(join(folder, 'thumbnails.json'), 'utf8')), first);

  const second = await thumbnails(name, 4);
  assert.equal(second.frames.length, 4);
  assert.deepEqual(readdirSync(folder).sort(), files(second), 'the first run’s higher numbers are gone');
  assert.ok(!existsSync(join(dir, 'out', '.thumbnails-new')));
  assert.ok(!existsSync(lock), 'the render lock is given back when a run ends');

  // While another run holds the project's render lock (here: this test's parent process, which is alive), a run stops
  // at once, says who holds it, and touches neither the lock nor the shortlist that is there.
  const held = JSON.stringify({pid: process.ppid, command: `make ${name}`, started: new Date().toISOString()}) + '\n';
  writeFileSync(lock, held);
  await assert.rejects(thumbnails(name, 8), new RegExp(`another render of ${name} is running \\(pid ${process.ppid}: make ${name}`));
  assert.equal(readFileSync(lock, 'utf8'), held);
  assert.deepEqual(readdirSync(folder).sort(), files(second));
  assert.ok(!existsSync(join(dir, 'out', '.thumbnails-new')));
  rmSync(lock);
});
