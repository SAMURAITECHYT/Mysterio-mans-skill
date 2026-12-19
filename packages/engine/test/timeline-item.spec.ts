import { describe, expect, it } from 'vitest';
import { outlineOf, withoutTimelineItem, type Storyboard } from '../src';
import { soundCues } from '../vendor/timeline.js';
import talkingHead from './fixtures/talking-head.storyboard.json' with { type: 'json' };
import faceless from './fixtures/faceless-ai-voice.storyboard.json' with { type: 'json' };

const itemsOf = (storyboard: Storyboard) => outlineOf(storyboard).lanes.flatMap((lane) => lane.items.map((item) => ({ lane: lane.id, ...item })));
const heard = (storyboard: Storyboard) => soundCues(storyboard, storyboard.footage.duration).map((cue) => `${cue.name}@${cue.at}`);
const remove = (storyboard: Storyboard, ref: string) => {
  const next = withoutTimelineItem(storyboard, ref);
  if (!next) throw new Error(`nothing at ${ref}`);
  return next;
};

/** A clip whose sounds all come from what is on screen. */
const clip: Storyboard = {
  title: 'Clip',
  theme: 'minimal',
  captions: 'pop',
  footage: { file: 'footage.mp4', duration: 20 },
  layouts: [{ at: 0, to: 'full' }, { at: 4, to: 'top' }, { at: 8, to: 'full' }, { at: 12, to: 'top' }],
  overlays: [
    { piece: 'overlays/label', start: 2, end: 3 },
    { piece: 'overlays/label', start: 2.1, end: 3.4 },
  ],
  effects: [{ name: 'flash', at: 6 }, { name: 'wobble', at: 16 }],
  captionTrack: [{ start: 5, end: 7, style: 'big' }, { start: 9, end: 10, hide: true }],
};

describe('taking an item off the timeline', () => {
  it('takes out that item and its own sound, and never lets another sound in', () => {
    // The example as it is, and with only the sounds its own graphics and moves bring.
    const { sounds: _sounds, ...quiet } = talkingHead as Storyboard;
    for (const storyboard of [talkingHead as Storyboard, quiet, clip]) {
      const items = itemsOf(storyboard).filter((item) => item.ref);
      expect(items.length).toBeGreaterThan(10);
      for (const item of items) {
        const before = heard(storyboard);
        const after = heard(remove(storyboard, item.ref!));
        const left = [...before];
        for (const cue of after) {
          const place = left.indexOf(cue);
          expect(place, `${item.ref} brought in ${cue}`).toBeGreaterThanOrEqual(0);
          left.splice(place, 1);
        }
        expect(left.length, `${item.ref} also silenced ${left.join(', ')}`).toBeLessThanOrEqual(1);
        if (item.lane === 'sounds') expect(left).toEqual([expect.stringContaining(`${item.label}@`)]);
      }
    }
  });

  it('keeps a graphic whose sound is deleted', () => {
    const sound = itemsOf(clip).find((item) => item.ref === 'effects.0.sound');
    expect(sound).toMatchObject({ lane: 'sounds', start: 6 });
    const next = remove(clip, 'effects.0.sound');
    expect(next.effects).toEqual([{ name: 'flash', at: 6, sound: null }, clip.effects[1]]);
    expect(itemsOf(next).some((item) => item.ref === 'effects.0.sound')).toBe(false);
  });

  it('keeps the sounds of the moves after a deleted layout', () => {
    const at = (storyboard: Storyboard) => Object.fromEntries(soundCues(storyboard, 20).map((cue) => [cue.at, cue.name]));
    const before = at(clip);
    const after = at(remove(clip, 'layouts.1'));
    expect(after).toEqual(Object.fromEntries(Object.entries(before).filter(([when]) => when !== '4')));
  });

  it('hides captions for the stretch deleted, and shows them again when the hidden stretch is', () => {
    const captions = (storyboard: Storyboard) => itemsOf(storyboard).filter((item) => item.lane === 'captions').map(({ start, end, label }) => [start, end, label]);
    expect(captions(clip)).toEqual([[0, 5, 'pop'], [5, 7, 'big'], [7, 9, 'pop'], [9, 10, 'hidden'], [10, 20, 'pop']]);
    expect(captions(remove(clip, 'captions.1'))).toContainEqual([7, 9, 'hidden']);
    expect(captions(remove(clip, 'captionTrack.0'))).toContainEqual([5, 7, 'hidden']);
    expect(captions(remove(clip, 'captionTrack.1'))).toEqual([[0, 5, 'pop'], [5, 7, 'big'], [7, 20, 'pop']]);
  });

  it('leaves the storyboard it was given as it was, and says when there is no such item', () => {
    const before = structuredClone(clip);
    remove(clip, 'overlays.0');
    expect(clip).toEqual(before);
    expect(withoutTimelineItem(clip, 'overlays.9')).toBeNull();
    expect(withoutTimelineItem(clip, 'effects.1.sound')).toBeNull(); // this effect brings no sound
    // In a video made of shots nothing on the timeline stands on its own.
    expect(itemsOf(faceless as Storyboard).some((item) => item.ref)).toBe(false);
    expect(withoutTimelineItem(faceless as Storyboard, 'sounds.0')).toBeNull();
  });
});
