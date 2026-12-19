import { describe, expect, it } from 'vitest';
import { pageFor } from '../src/app/(app)/projects/[name]/page-for';

/** A project as the page reads it: its storyboard and what kind of video it is. */
const blank = { storyboard: {}, kind: 'shots' } as const;
const written = { storyboard: { title: 'Three habits', shots: [{ id: 's1' }] }, kind: 'shots' } as const;
const talkingHead = { storyboard: { title: 'My take', template: { id: 'talking-head' }, sections: [{ id: 's1' }] }, kind: 'footage' } as const;

describe('the page a project opens on', () => {
  it('shows the draft of a clip that was cut and has no storyboard yet, not an editor with nothing to play', () => {
    // After a "draft" job and before any "graphics" job: the cut and its pictures are in out/draft/, the storyboard is empty.
    expect(pageFor('review', blank, null)).toBe('draft');
  });

  it('stays on the draft while the clip is being cut, so the cut appears on the page that started it', () => {
    expect(pageFor('review', blank, 'draft')).toBe('draft');
  });

  it.each(['graphics', 'template', 'trial', 'example'] as const)('is the editor while a "%s" job writes the storyboard, which then plays there', (kind) => {
    expect(pageFor('review', blank, kind)).toBe('editor');
  });

  it.each(['transcribe', 'pace', 'style', 'clip', 'cut', 'footage'] as const)('keeps the cut in view while a "%s" job runs, which writes no storyboard', (kind) => {
    expect(pageFor('review', blank, kind)).toBe('draft');
  });

  it('is the editor once there is a storyboard, whatever is running', () => {
    expect(pageFor('review', written, null)).toBe('editor');
    expect(pageFor('review', written, 'draft')).toBe('editor');
    expect(pageFor('review', talkingHead, 'make')).toBe('editor');
  });

  it('keeps the storyboard tab as it was: the draft for an empty project and a talking-head cut, else the storyboard', () => {
    expect(pageFor('storyboard', blank, 'graphics')).toBe('draft');
    expect(pageFor('storyboard', talkingHead, null)).toBe('draft');
    expect(pageFor('storyboard', written, null)).toBe('storyboard');
  });

  it('shows the details when asked, with or without a storyboard', () => {
    expect(pageFor('details', blank, null)).toBe('details');
    expect(pageFor('details', written, 'make')).toBe('details');
  });
});
