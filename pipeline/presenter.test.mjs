// The presenter's acting (library/_shared/presenters): gestures land where and when the storyboard says, the body never
// jumps from one frame to the next, and the Lottie file written from them is whole.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {dirname, join} from 'node:path';
import {test} from 'node:test';
import {fileURLToPath} from 'node:url';

const HERE = join(dirname(fileURLToPath(import.meta.url)), '../library/_shared/presenters');
const {ACTS, BUILD, FPS, perform} = await import(join(HERE, 'acts.js')), {puppet} = await import(join(HERE, 'mushroom/puppet.js'));
const json = name => JSON.parse(readFileSync(join(HERE, 'mushroom', name), 'utf8'));
const STAGE = {x: 400, bottom: 0, scale: .9, duration: 4, words: [{start: .2}, {start: .6}, {start: 1.1}, {start: 1.9}]};
const DEG = Math.PI / 180;

/** Where a fingertip is in the frame, worked out from the tracks the way the puppet draws them (body lean about the feet included). */
function fingertip({tracks: T}, t, side) {
  const f = Math.round(t * FPS), n = side < 0 ? 'L' : 'R', s = T[n + 's'][f] * DEG, e = s + T[n + 'e'][f] * DEG, h = e + T[n + 'h'][f] * DEG;
  const x = side * (BUILD.shoulder[0] + BUILD.upper * Math.sin(s) + BUILD.fore * Math.sin(e) + 82 * Math.sin(h)), y = BUILD.shoulder[1] + BUILD.upper * Math.cos(s) + BUILD.fore * Math.cos(e) + 82 * Math.cos(h);
  const a = T.lean[f] * DEG, q = T.squash[f], px = x * (1 + q * .7), py = (y - 585) * (1 - q);
  return [T.x[f] + .9 * (px * Math.cos(a) - py * Math.sin(a)), T.ground[f] + .9 * (px * Math.sin(a) + py * Math.cos(a) - 15 - T.y[f])];
}

test('a press touches its target with the fingertip at the moment it names', () => {
  for (const to of [[620, 1260], [250, 1300], [500, 1400]]) {
    const show = perform({...STAGE, acts: [{at: 2, do: 'press', to}]}), [x, y] = fingertip(show, 2, to[0] < STAGE.x ? -1 : 1);
    assert.ok(Math.hypot(x - to[0], y - to[1]) < 45, `finger at ${x.toFixed(0)}, ${y.toFixed(0)}, target ${to}`);
  }
});

test('a point is aimed along the line to its target', () => {
  for (const to of [[900, 900], [60, 1000], [950, 1700]]) {
    const show = perform({...STAGE, words: [], acts: [{at: 1, do: 'point', to}]}), side = to[0] < STAGE.x ? -1 : 1, f = Math.round(1.6 * FPS), T = show.tracks, n = side < 0 ? 'L' : 'R';
    const tip = fingertip(show, 1.6, side), arm = (T[n + 's'][f] + T[n + 'e'][f] + T[n + 'h'][f]) * DEG, lean = T.lean[f] * DEG, [vx, vy] = [side * Math.sin(arm), Math.cos(arm)];
    const way = [vx * Math.cos(lean) - vy * Math.sin(lean), vx * Math.sin(lean) + vy * Math.cos(lean)], line = [to[0] - tip[0], to[1] - tip[1]], off = Math.acos((way[0] * line[0] + way[1] * line[1]) / Math.hypot(...line)) / DEG;
    assert.ok(off < 14, `the finger is ${off.toFixed(0)} degrees off ${to}`);
  }
});

test('gestures that cut into each other never make the body jump between two frames', () => {
  const names = Object.keys(ACTS), acts = names.map((name, i) => ({at: .3 + i * .17, do: name, to: [600, 1250]}));
  const {tracks: T} = perform({...STAGE, acts, spots: [{at: .8, x: 800}, {at: 1.0, x: 200}, {at: 1.5, x: 700, walk: .5}, {at: 1.7, x: 300}]});
  const most = track => Math.max(...track.map((v, i) => i ? Math.abs(v - track[i - 1]) : 0));
  for (const [name, limit] of [['x', 110], ['y', 70], ['squash', .25], ['lean', 6], ['head', 6], ['Ls', 26], ['Le', 26], ['Rs', 26], ['Re', 26]]) assert.ok(most(T[name]) < limit, `${name} moves ${most(T[name]).toFixed(1)} in one frame`);
});

test('the Lottie file has every parent it names, finite numbers and keyframes in order', () => {
  const show = perform({...STAGE, acts: Object.keys(ACTS).map((name, i) => ({at: i * .2, do: name, to: [600, 1250]}))});
  const file = puppet(show, {body: json('body.json'), mouth: json('mouth.json')}, {open: new Float32Array(show.frames), round: new Uint8Array(show.frames)}, {width: 1080, height: 1920, scale: .9});
  const ids = new Set(file.layers.map(l => l.ind)); assert.equal(ids.size, file.layers.length);
  for (const l of file.layers) if (l.parent) assert.ok(ids.has(l.parent), `${l.nm} hangs on a layer that is not there`);
  let animated = 0;
  (function walk(v) {
    if (typeof v === 'number') return assert.ok(Number.isFinite(v));
    if (!v || typeof v !== 'object') return;
    if (v.a === 1 && Array.isArray(v.k)) { animated += 1; for (let i = 1; i < v.k.length; i++) assert.ok(v.k[i].t > v.k[i - 1].t); }
    Object.values(v).forEach(walk);
  })(file);
  assert.ok(animated > 30, `only ${animated} properties move`);
});

test('a gesture that does not exist, or has no target, is named with what to write instead', () => {
  assert.throws(() => perform({...STAGE, acts: [{at: 1, do: 'moonwalk'}]}), /acts\[0\].*"moonwalk".*wave/s);
  assert.throws(() => perform({...STAGE, acts: [{at: 1, do: 'point'}]}), /"to": \[x, y\]/);
  assert.throws(() => perform({...STAGE, acts: [{do: 'wave'}]}), /needs "at"/);
});
