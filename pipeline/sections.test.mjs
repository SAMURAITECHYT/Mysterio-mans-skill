// Tests for sections.js — run with: node --test pipeline/sections.test.mjs
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {sectionOfMark, sectionsOf} from './sections.js';
import {mover, moveStoryboard, onCurrentTimeline} from './trim.mjs';

// A talking-head video whose storyboard names no sections: they are the stretches between its cuts, numbered in order.
const cutAt = (duration, at) => ({footage: {file: 'footage.mp4', duration}, transitions: at.map(t => ({at: t, name: 'cut'}))});
const noteOn = (section, id = 'm1') => ({id, stage: 'video', section: section.id, start: section.start, end: section.end});
const span = s => s && [s.start, s.end];

test('a note stays on its words when a trim takes out a shot before it', () => {
  const before = cutAt(15, [3, 6, 9, 12]), was = sectionsOf(before);
  assert.deepEqual(was.map(s => s.id), ['s01', 's02', 's03', 's04', 's05']);
  const note = noteOn(was[3]), tail = noteOn(was[4], 'm2');      // written on s04 (9–12 s) and on s05 (12–15 s)

  const rounds = [[[3, 6]]];                                      // the editor trims the whole second shot away
  const after = moveStoryboard(structuredClone(before), mover(rounds[0])), now = sectionsOf(after);
  assert.deepEqual(now.map(span), [[0, 3], [3, 6], [6, 9], [9, 12]]);
  const moved = onCurrentTimeline({...note, round: 0}, rounds), movedTail = onCurrentTimeline({...tail, round: 0}, rounds);
  assert.deepEqual([moved.start, moved.end], [6, 9], 'the trim moves the note with its words');

  // "s04" is now the shot that was fifth, and "s05" is no shot at all: the note's time says where it is.
  assert.deepEqual(span(now.find(s => s.id === note.section)), [9, 12]);
  assert.equal(sectionOfMark(now, moved).id, 's03');
  assert.deepEqual(span(sectionOfMark(now, moved)), [6, 9]);
  assert.equal(sectionOfMark(now, movedTail).id, 's04');
});

test('a note whose whole stretch was trimmed away sits on the shot at the cut', () => {
  const before = cutAt(15, [3, 6, 9, 12]), was = sectionsOf(before), rounds = [[[3, 6]]];
  const now = sectionsOf(moveStoryboard(structuredClone(before), mover(rounds[0])));
  const gone = onCurrentTimeline({...noteOn(was[1]), round: 0}, rounds);
  assert.deepEqual([gone.start, gone.end], [3, 3.05]);
  assert.deepEqual(span(sectionOfMark(now, gone)), [3, 6], 'the shot that now starts where the cut is');

  // Cut from the very end, there is nothing after it: the last shot.
  const last = [[[12, 15]]], short = sectionsOf(moveStoryboard(structuredClone(before), mover(last[0])));
  assert.equal(sectionOfMark(short, onCurrentTimeline({...noteOn(was[4]), round: 0}, last)).id, 's04');
});

test('a note stays on its words when a cut is added or taken out before it, with no trim at all', () => {
  const was = sectionsOf(cutAt(15, [3, 6, 9, 12])), note = noteOn(was[3]);
  assert.equal(sectionOfMark(sectionsOf(cutAt(15, [1.5, 3, 6, 9, 12])), note).id, 's05', 'one more cut before it');
  assert.equal(sectionOfMark(sectionsOf(cutAt(15, [6, 9, 12])), note).id, 's03', 'one cut fewer before it');
});

test('a cut that lands a frame off the note’s edge does not move the note to the shot before', () => {
  const sections = sectionsOf(cutAt(15, [3, 6.01, 9, 12]));
  assert.deepEqual(span(sectionOfMark(sections, {stage: 'video', section: 's03', start: 6, end: 9})), [6.01, 9]);
});

test('an id that is a name is kept for as long as that section is there', () => {
  const named = {footage: {file: 'footage.mp4', duration: 9}, sections: [{id: 'hook', start: 0, end: 3}, {id: 'demo', start: 3, end: 6}, {id: 'ask', start: 6, end: 9}]};
  const sections = sectionsOf(named);
  // The storyboard moved "demo" since the note was written: the note is still about the demo.
  assert.equal(sectionOfMark(sections, {stage: 'video', section: 'demo', start: 6.5, end: 8}).id, 'demo');
  // A named section that was cut out is not there to name: the note goes by its time.
  assert.equal(sectionOfMark(sections, {stage: 'video', section: 'proof', start: 6.5, end: 8}).id, 'ask');

  // The shots of a video made of shots are names too, whatever the narration's timing does.
  const shots = [{id: 'open', start: 0, end: 4}, {id: 'close', start: 4, end: 8}];
  assert.equal(sectionOfMark(sectionsOf({shots}, {timeline: {shots}}), {stage: 'video', section: 'open', start: 5, end: 6}).id, 'open');
});

test('a note on the storyboard has no time to go by: it stays on its id', () => {
  const sections = sectionsOf(cutAt(15, [3, 6, 9, 12]));
  assert.equal(sectionOfMark(sections, {stage: 'storyboard', section: 's04', start: 0, end: 1}).id, 's04');
  assert.equal(sectionOfMark(sections, {stage: 'storyboard', section: 'gone', start: 0, end: 1}), undefined);
  assert.equal(sectionOfMark([], {stage: 'video', section: 's04', start: 9, end: 12}), undefined);
});
