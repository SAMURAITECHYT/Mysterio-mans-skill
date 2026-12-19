// node --test pipeline/scenes.test.mjs
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {captionStep, fillScenes, liveMisses, sceneKey, shownFor, toDraw, windowsOf} from './scenes.js';

const sections = [0, 4, 8].map((at, i) => ({id: `scene-${i + 1}`, start: at, end: at + 4}));
const full = {at: 0, to: 'full', ramp: 0}, text = (start, end, words) => ({start, end, piece: 'captions/x', props: {words}});
const plain = () => ({footage: {file: 'footage.mp4', duration: 12}, theme: 'modern', captions: 'bold', layouts: [full], overlays: [], zooms: [{start: 0, end: 12, scale: 1.05}], captionTrack: [], sections});
/** A card in scene 2, as the template builds it: the speaker at the bottom while it is up. */
const carded = () => { const layouts = [full, {at: 5, to: 'bottom', ramp: 0}, {at: 8, to: 'full', ramp: 0}]; return {...plain(), theme: 'minimal', layouts, overlays: [text(1, 2, 'one'), text(5, 8, 'card'), text(9, 10, 'three')], effects: [{name: 'punch_zoom', at: 4}], transitions: [{name: 'strip_wipe', at: 8}], captionTrack: layouts.slice(1).map(l => captionStep(l, 12))}; };

test('only the named scene changes', () => {
  const next = fillScenes(plain(), carded(), ['scene-2']);
  assert.deepEqual(next.overlays.map(o => o.props.words), ['card']);
  assert.deepEqual(next.effects.map(e => e.at), [4]); assert.equal(next.transitions, undefined, 'the cut into scene 3 belongs to scene 3');
  assert.equal(next.theme, 'modern'); assert.equal(fillScenes(plain(), carded(), ['scene-2'], {look: true}).theme, 'minimal');
});
test('the next scene keeps its own framing when a card ends with its scene', () => {
  const next = fillScenes(plain(), carded(), ['scene-2']);
  assert.deepEqual(next.layouts.map(l => [l.at, l.to]), [[0, 'full'], [5, 'bottom'], [8, 'full']]);
  assert.deepEqual(next.captionTrack, [captionStep({at: 5, to: 'bottom'}, 12), captionStep({at: 8, to: 'full'}, 12)]);
});
test('a scene taken back to the cut alone leaves nothing behind', () => {
  const next = fillScenes(fillScenes(plain(), carded(), ['scene-2']), plain(), ['scene-2']);
  assert.deepEqual([next.overlays, next.layouts, next.captionTrack, next.effects], [[], [full], [], []]);
});
test('what the user changed elsewhere stays, in the order it lies on the picture', () => {
  const mine = {...plain(), title: 'Mine', overlays: [text(1, 3, 'mine'), text(0, 1, 'under'), text(10, 11, 'last')], captionTrack: [{start: 0, end: 2, hide: true}, {start: 9, end: 10, y: 400}]};
  const next = fillScenes(mine, carded(), ['scene-2']);
  assert.deepEqual(next.overlays.map(o => o.props.words), ['mine', 'under', 'card', 'last']); assert.equal(next.title, 'Mine');
  assert.deepEqual(next.captionTrack.filter(c => c.y || c.start === 0), mine.captionTrack);
});
test('filling scene by scene, in any order, ends where building it all at once does', () => {
  const tidy = s => ({o: [...s.overlays].sort((a, b) => a.start - b.start), l: s.layouts.map(({at, to}) => ({at, to})), c: s.captionTrack, e: s.effects, t: s.transitions});
  for (const order of [['scene-1', 'scene-2', 'scene-3'], ['scene-3', 'scene-1', 'scene-2'], ['scene-2', 'scene-3', 'scene-1']]) {
    let s = {...plain(), effects: [], transitions: []}; for (const id of order) s = fillScenes(s, carded(), [id]);
    assert.deepEqual(tidy(s), tidy(carded()), order.join());
  }
});
test('a scene that is gone, or has moved since, is not filled in', () => {
  assert.equal(fillScenes(plain(), carded(), ['scene-9']), null); assert.equal(windowsOf({}, ['scene-1']), null);
  assert.equal(fillScenes({...plain(), sections: sections.map(s => ({...s, start: s.start + .5}))}, carded(), ['scene-2']), null);
});
test('a drawn scene stands for the live one only while the scene is the same', () => {
  const [one, two] = sections, s = carded(), key = sceneKey(s, two);
  assert.equal(sceneKey(JSON.parse(JSON.stringify({...s, title: 'x', overlays: s.overlays.map(o => ({props: o.props, piece: o.piece, end: o.end, start: o.start}))})), two), key, 'key order and the title do not matter');
  assert.equal(sceneKey({...s, overlays: [...s.overlays, text(9, 10, 'elsewhere')]}, two), key);
  assert.notEqual(sceneKey({...s, overlays: s.overlays.filter(o => o.start !== 5)}, two), key);
  assert.notEqual(sceneKey({...s, theme: 'modern'}, two), key);
  assert.equal(liveMisses(s, two), true); assert.equal(liveMisses(s, one), false); assert.equal(liveMisses({...s, style: {grade: 'warm'}}, one), true);
  assert.deepEqual(shownFor({...s, transitions: [{name: 'x', at: 8, seconds: .4}]}, two), {from: 4, to: 7.8});
});

test('a scene with no graphics of its own is drawn again when what comes into it changes', () => {
  const s = {...carded(), sections}, kept = Object.fromEntries(sections.map(w => [w.id, sceneKey(s, w)])), keyOf = id => kept[id];
  assert.deepEqual(toDraw(s, [], keyOf), []);
  const last = sections.at(-1), changed = {...s, transitions: [...(s.transitions ?? []), {at: last.start, name: 'mosaic_flip', seconds: .5}]};
  assert.deepEqual(toDraw(changed, [], keyOf), [last.id]);
  assert.deepEqual(toDraw({...changed, style: {grade: 'warm'}}, ['nowhere', last.id], () => undefined)[0], last.id);
});
