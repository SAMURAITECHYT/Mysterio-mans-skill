// node --test pipeline/precut.test.mjs
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {facesOfCut} from './precut.mjs';

// Two kept stretches of a recording, looked at 5 times a second (pipeline/faces_raw.py): the face sits left in the first, right in the second.
const raw = {rate: 5, stretches: [{from: 2, boxes: Array.from({length: 6}, () => [.2, .3, .2, .2])}, {from: 9, boxes: [[.6, .3, .2, .2], null, [.6, .3, .2, .2], [.6, .3, .2, .2], [.6, .3, .2, .2], [.6, .3, .2, .2]]}]};
const segments = [{in: 2, out: 3, at: 0}, {in: 9, out: 10, at: 1}];

test('the face track follows the cut, not the recording', () => {
  const {faces, line} = facesOfCut(raw, segments, 30, 60);
  assert.equal(faces.track.length, 30);                                   // every other frame, as pipeline/faces.py writes it
  assert.equal(faces.duration, 2);
  assert.ok(Math.abs(faces.track[0][1] - .2) < 1e-6);                     // the first stretch's face
  const late = faces.track.at(-1);
  assert.ok(late[1] > .5, 'after the join the track has moved to the second stretch');
  assert.ok(faces.bounds.x <= .2001 && faces.bounds.x + faces.bounds.w >= late[1] + late[3] - 1e-6);
  assert.match(line, /^Face found in \d+ of 30 sampled frames/);
});

test('a look that found no face is bridged by its neighbours', () => {
  const {faces} = facesOfCut(raw, segments, 30, 60);
  assert.ok(faces.track.every(sample => sample.slice(1, 5).every(Number.isFinite)));
  assert.ok(Math.max(...faces.track.map(sample => sample[5])) <= .2, 'no sample is far from a look that saw the face');
});

test('a recording with no face in it says so', () => {
  assert.throws(() => facesOfCut({rate: 5, stretches: [{from: 0, boxes: [null, null]}]}, [{in: 0, out: 1, at: 0}], 30, 30), /No face found/);
});
