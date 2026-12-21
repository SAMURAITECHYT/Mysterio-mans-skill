// The side margin: what a tall phone trims off a 9:16 video (56 px a side in Instagram on an iPhone) never holds caption letters.
import test from 'node:test';
import assert from 'node:assert/strict';
import {fitCaption, placeCaption} from '../library/_shared/placement.js';

const TRIM = 56;
/** Where the caption's sides land once it is moved by dx and scaled about its own centre. */
const sides = ([x0, , x1], {dx, scale}) => { const c = (x0 + x1) / 2, half = (x1 - x0) * scale / 2; return [c + dx - half, c + dx + half]; };

test('a caption of any width stays out of the strip a tall phone trims, high and low in the frame', () => {
  for (const y of [260, 1480]) for (let width = 200; width <= 1600; width += 20) {
    const rect = [540 - width / 2, y, 540 + width / 2, y + 120];
    for (const [name, place] of [['placed', placeCaption], ['fixed', fitCaption]]) {
      const [left, right] = sides(rect, place(rect, {}));
      assert.ok(left >= TRIM && right <= 1080 - TRIM, `${name}, ${width} px wide at y ${y}: x ${left.toFixed(1)} to ${right.toFixed(1)}`);
    }
  }
});

test('a caption that already fits between the margins keeps its size and its place', () => {
  const rect = [160, 1480, 920, 1600];
  assert.deepEqual(fitCaption(rect), {dx: 0, scale: 1});
});
