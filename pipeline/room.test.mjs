// Tests for "room": the graphics scaled into the space above a presenter (or clear of a caption band), in a real page.
// Run with: node --test pipeline/room.test.mjs   (needs the headless browser that setup installs)
import {after, test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdirSync, rmSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {openDraft} from './browser.mjs';
import {browserBinary, root} from './tools.mjs';

let skip = false; try { browserBinary(); } catch (error) { skip = error.message; }
const W = 1080, H = 1920, made = [];
after(() => { for (const name of made) rmSync(join(root, 'projects', name), {recursive: true, force: true}); });

// minimal centres its pieces' root with a transform, and sets it again when the slot is measured; a UI kit's pieces have none
const SLOTS = {
  centred: {piece: 'scenes/glow-icon'},
  'opted-out': {piece: 'scenes/glow-icon', room: false},
  plain: {piece: 'overlays/terminal', theme: 'ui/claude'},
};
const PRESENTER = {name: 'mushroom', x: 850, height: 560, bottom: -20};

/** Where the piece of each shot sits in the frame once the page has settled: {shot: [x, y, width, height]}. */
async function places(id, extra) {
  const name = `room-test-${process.pid}-${id}`, dir = join(root, 'projects', name); made.push(name); mkdirSync(dir, {recursive: true});
  const shots = Object.entries(SLOTS).map(([id, background]) => ({id, narration: 'One short line.', duration: 1, candidates: [{background, status: 'usable'}]}));
  writeFileSync(join(dir, 'storyboard.json'), JSON.stringify({title: 'Room', theme: 'minimal', captions: 'top-line', format: {width: W, height: H, fps: 30}, shots, ...extra}));
  const draft = await openDraft(name, {width: W, height: H, scale: .1}), found = {};
  try {
    for (const [n, shot] of shots.entries()) {
      await draft.evaluate(`window.draft.seek(${n + .6})`);
      found[shot.id] = await draft.evaluate(`new Promise(done => requestAnimationFrame(() => requestAnimationFrame(() => {
        const slot = document.querySelector('.shot.on .bg'), box = slot.querySelector(':scope > .room > *') ?? slot.firstElementChild, r = box.getBoundingClientRect();
        done([r.x, r.y, r.width, r.height].map(Math.round));
      })))`);
    }
  } finally { await draft.close(); }
  return found;
}
/** The whole frame scaled by `k` around a point `x`, `y` (shares of the frame). */
const scaled = (k, x = .5, y = .13) => [W * x * (1 - k), H * y * (1 - k), W * k, H * k].map(Math.round);
const FULL = [0, 0, W, H];

test('a presenter\'s "room" scales every kind of piece, except a slot that opts out', {skip}, async () => {
  assert.deepEqual(await places('presenter', {presenter: {...PRESENTER, room: .78}}), {centred: scaled(.78), 'opted-out': FULL, plain: scaled(.78)});
});

test('a room of 1 leaves every piece where it was', {skip}, async () => {
  assert.deepEqual(await places('one', {presenter: {...PRESENTER, room: 1}}), {centred: FULL, 'opted-out': FULL, plain: FULL});
});

test('the storyboard\'s own "room" scales around its origin, with no presenter', {skip}, async () => {
  assert.deepEqual(await places('storyboard', {room: {scale: .86, origin: '50% 6%'}}), {centred: scaled(.86, .5, .06), 'opted-out': FULL, plain: scaled(.86, .5, .06)});
});
