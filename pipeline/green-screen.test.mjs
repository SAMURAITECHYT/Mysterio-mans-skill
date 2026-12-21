// node --test pipeline/green-screen.test.mjs   (the cut-out itself needs the installed tools: from the run folder, .pipeline/; skipped without them)
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {test} from 'node:test';
import {beatsOf, captionLane, placeSpeaker, shotsOf, speakerOf, trackOf, underFrames} from '../templates/green-screen-talking-head/build.mjs';
import {boxCaption, captionBox} from '../library/_shared/placement.js';
import {effectsPython, root} from './tools.mjs';

let skip = false; try { effectsPython(); } catch (error) { skip = error.message; }

const say = (text, from = 0, each = .4) => text.split(' ').map((t, i) => ({text: t, start: from + i * each, end: from + i * each + each * .9}));
/** `n` frames with the face in one place: [change, cx, cy, w, h]. */
const still = (n, cx = .5, cy = .5, w = .4, change = 1) => Array.from({length: n}, () => [change, cx, cy, w, w * .75]);
const joined = (...shots) => shots.flatMap((shot, i) => i ? [[40, ...shot[0].slice(1)], ...shot.slice(1)] : shot);

test('a jump cut starts a new shot; a fast hand does not', () => {
  assert.deepEqual(shotsOf(joined(still(30), still(30, .58), still(30, .5, .5, .46))), [0, 30, 60]);
  const waving = still(60); waving[25] = [40, .5, .5, .4, .3];                        // the picture jumps, the face stays where it was
  assert.deepEqual(shotsOf(waving), [0]);
  const moving = still(60, .5, .5, .4, 12).map((f, i) => [12, .5 + i * .004, .5, .4, .3]);
  assert.deepEqual(shotsOf(moving), [0], 'a head that moves steadily is one shot');
});

test('the face lands where it was asked for, and the take reaches the edge it stands on', () => {
  const right = speakerOf(), left = speakerOf({side: 'left'});
  for (const [cx, w] of [[.5, .4], [.42, .55], [.6, .35]]) for (const want of [right, left]) {
    const spot = placeSpeaker(still(20, cx, .5, w), 0, 20, want), width = 1080 * spot.scale, height = 1920 * spot.scale;
    assert.ok(Math.abs(spot.scale * w - want.size) < .002, 'the size asked for');
    if (want.side === 'right') assert.ok(spot.x + width >= 1079 && spot.x > 0, `right edge at ${spot.x + width}`);
    else assert.ok(spot.x <= 0 && spot.x + width < 1080, `left edge at ${spot.x}`);
    assert.ok(spot.y + height >= 1919, 'no gap under the body');
    const centre = (spot.x + cx * width) / 1080;
    assert.ok(Math.abs(centre - want.x) < .13, `face at ${centre}, asked for ${want.x}`);
  }
  assert.equal(placeSpeaker([[1, null]], 0, 1, right), null);
});

test('the captions stay beside the face, clear of the edge a phone trims and of the app’s buttons', () => {
  for (const side of ['right', 'left']) {
    const seen = still(60), spot = placeSpeaker(seen, 0, 60, speakerOf({side})), track = trackOf(seen, [{from: 0, to: 60, ...spot}]), lane = captionLane(track, side);
    const [, x, , w] = track[0];
    if (side === 'right') assert.ok(lane.x >= 56 && lane.x + lane.width < x * 1080, 'left of the face');
    else assert.ok(lane.x > (x + w) * 1080 && lane.x + lane.width <= 945, 'right of the face, left of the buttons');
  }
  assert.equal(captionLane([[0, .2, .5, .6, .4, 0]], 'right'), null, 'no room beside a face in the middle');
});

test('a word too wide for the lane gets smaller, and every word sits in its middle', () => {
  const box = captionBox({captionPlacement: {x: 76, y: 1470, width: 400, height: 170}});
  for (const [left, top, right, bottom] of [[340, 1500, 640, 1590], [140, 1500, 940, 1590]]) {
    const {dx, dy, scale} = boxCaption([left, top, right, bottom], box);
    assert.ok((right - left) * scale <= 400.01);
    assert.ok(Math.abs((left + right) / 2 + dx - 276) < .01 && Math.abs((top + bottom) / 2 + dy - 1555) < .01);
  }
  assert.equal(captionBox({captionPlacement: 'fixed'}), null);
});

test('a background that is too long, a little short, or much too short', () => {
  assert.deepEqual(underFrames(4, 10), {frames: [0, 1, 2, 3], ending: 'cut'});
  assert.deepEqual(underFrames(4, 10, {start: 5}).frames, [5, 6, 7, 8]);
  assert.deepEqual(underFrames(5, 3), {frames: [0, 1, 2, 2, 2], ending: 'hold'});
  const again = underFrames(150, 60); assert.equal(again.ending, 'again'); assert.deepEqual([again.frames[59], again.frames[60], again.frames[149]], [59, 0, 29]);
  assert.deepEqual([...new Set(underFrames(90, 1).frames)], [0]);
});

test('each part of the background comes up on its words and waits on its last frame', () => {
  const words = [...say('Number one is email.'), ...say('Content skills does it.', 3)];
  const beats = beatsOf([{says: 'number one', from: 0, to: 1}, {says: 'ContentSkills', from: 5}], words, 180, 300);
  assert.deepEqual(beats, [{at: 0, from: 0, to: 30}, {at: 90, from: 150, to: 300}]);
  const {frames} = underFrames(180, 300, {beats});
  assert.equal(frames.length, 180); assert.deepEqual([frames[0], frames[29], frames[89], frames[90], frames[179]], [0, 29, 29, 150, 239]);
  assert.deepEqual(beatsOf([{at: 0, from: 1}, {at: 2, from: 4}], words, 180, 300).map(b => b.to), [120, 300], 'a part runs up to where the next one starts');
});

test('mistakes in a spec are said plainly', () => {
  const words = say('Number one is email.');
  assert.throws(() => beatsOf([{says: 'banana', from: 0}], words, 180, 300), /could not hear "banana"/);
  assert.throws(() => beatsOf([{from: 0}], words, 180, 300), /needs "says"/);
  assert.throws(() => beatsOf([{at: 0, from: 40}], words, 180, 300), /from 0 to 10\.0/);
  assert.throws(() => beatsOf([{at: 2, from: 0}, {at: 1, from: 2}], words, 180, 300), /in the order they are said/);
  assert.throws(() => beatsOf([{at: 9, from: 0}], words, 180, 300), /after the video ends/);
  assert.throws(() => speakerOf({side: 'top'}), /"right" or "left"/);
  assert.throws(() => speakerOf({size: 2}), /from 0\.15 to 0\.5/);
});

// A dark head whose matte reaches 30 px out onto the wall, and a white jacket, in front of a white wall.
test('the wall seen through loose hair goes; a white jacket in front of the white wall stays', {skip}, () => {
  const program = `
import json, sys
import cv2, numpy as np
sys.path.insert(0, 'library/_shared')
from lighting import clear_hair
img = np.full((1280, 720, 3), 235, np.uint8); mask = np.zeros((1280, 720), np.float32)
cv2.ellipse(img, (360, 500), (190, 250), 0, 0, 360, (35, 40, 50), -1); cv2.ellipse(img, (360, 530), (120, 170), 0, 0, 360, (120, 150, 205), -1)
cv2.ellipse(mask, (360, 500), (200, 280), 0, 0, 360, 1, -1)
cv2.rectangle(img, (0, 560), (150, 1280), (222, 226, 228), -1); cv2.rectangle(mask, (0, 560), (150, 1280), 1, -1)
out, picture = clear_hair(img, mask, (.5, .42, .34, .25))
print(json.dumps({'rim': float(out[226:242, 330:390].mean()), 'hair': float(out[300:340, 300:420].mean()), 'face': float(out[480:600, 280:440].mean()),
  'jacket': float(out[600:660, 10:140].mean()), 'untouched': bool((picture[480:600, 280:440] == img[480:600, 280:440]).all())}))`;
  const run = spawnSync(effectsPython(), ['-c', program], {encoding: 'utf8', cwd: root, env: {...process.env, PYTHONDONTWRITEBYTECODE: '1'}});
  assert.equal(run.status, 0, run.stderr);
  const seen = JSON.parse(run.stdout);
  assert.ok(seen.rim < .15, `the pale rim over the head: ${seen.rim}`);
  for (const part of ['hair', 'face', 'jacket']) assert.ok(seen[part] > .97, `${part}: ${seen[part]}`);
  assert.ok(seen.untouched, 'the face keeps its own colours');
});

// One frame where the model sees nobody, between frames half a second away that do: clothes it lost come back, but beside the
// head nothing may, or the places the hair has been hang there as wisps.
test('clothes are found again in frames half a second away; the hair is not', {skip}, () => {
  const program = `
import json, sys
import numpy as np
sys.path.insert(0, 'library/_shared')
import lighting
lighting._face = lambda img, frame: (.5, .4, .3, .2)
class Told(lighting.SteadyPerson):
    asked = 0
    def _look(self, index): self.asked = index; return super()._look(index)
    def _both_ways(self, img, w, h, face):
        prob = np.full((h, w), float(abs(self.asked - 40) >= 8), np.float32); prob[int(.35 * h):int(.45 * h), int(.4 * w):int(.6 * w)] = 1; return prob
noise = np.random.default_rng(1).integers(90, 110, (640, 360, 3), np.uint8)
mask, _ = Told(lambda i: noise).mask(40)
print(json.dumps({'beside the head': float(mask[200:290, 10:80].mean()), 'shoulder': float(mask[420:600, 10:350].mean())}))`;
  const run = spawnSync(effectsPython(), ['-c', program], {encoding: 'utf8', cwd: root, env: {...process.env, PYTHONDONTWRITEBYTECODE: '1'}});
  assert.equal(run.status, 0, run.stderr);
  const seen = JSON.parse(run.stdout);
  assert.ok(seen['beside the head'] < .1, `beside the head: ${seen['beside the head']}`);
  assert.ok(seen.shoulder > .9, `the shoulder: ${seen.shoulder}`);
});
