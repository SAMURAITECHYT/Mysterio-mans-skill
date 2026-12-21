import type { Mark } from '@contentskills/api-schema';
import { describe, expect, it } from 'vitest';
import { editState, pictureComing } from '../src/app/(app)/projects/[name]/edit-state';

/** A note on shot "s3", as the agent leaves it once the change is made. */
const done: Mark = {
  id: 'm1',
  ref: 'm1',
  section: 's3',
  start: 4,
  end: 7,
  kind: 'change',
  status: 'done',
  note: 'Make the text bigger',
  reply: 'The title is larger now.',
  stage: 'video',
  shots: [],
  createdAt: '2026-12-01T10:00:00.000Z',
  updatedAt: '2026-12-01T10:05:00.000Z',
};

/** The editor before the video is made: every shot is in the video, and the picture has said which it shows as they will be. */
const editor = (shown: string[], drawing: boolean) => ({ filled: ['s1', 's2', 's3'], visible: new Set(shown), drawing });
const stateOf = (mark: Mark, shown: string[], drawing: boolean) => editState(mark, null, false, false, false, pictureComing(mark.section, editor(shown, drawing)));

describe('a finished note in the editor, before the video is made', () => {
  it('is done when the storyboard was saved and nothing is drawing its shot again', () => {
    // The agent saved the storyboard without sending the scene again: the drawn effects of every shot are out of date,
    // and no job brings new ones. This read "Fixed. Loading…" for ever.
    expect(stateOf(done, [], false)).toBe('ready');
  });

  it('is loading while the effects of its shot are being drawn', () => {
    expect(stateOf(done, ['s1'], true)).toBe('loading');
  });

  it('is done once the new picture of its shot is on screen, whatever else is drawn', () => {
    expect(stateOf(done, ['s3'], true)).toBe('ready');
  });

  it('is done before the picture has said what it shows', () => {
    expect(editState(done, null, false, false, false, pictureComing('s3', { filled: ['s1', 's2', 's3'], visible: null, drawing: true }))).toBe('ready');
  });

  it('is not held back by a shot that is not in the video yet', () => {
    expect(pictureComing('s9', editor([], true))).toBe(false);
  });

  it('is being fixed while a job runs on its shot', () => {
    expect(editState(done, 'working', false, false, false, pictureComing('s3', editor([], true)))).toBe('editing');
  });
});

describe('a finished note once the video is made', () => {
  it('is not in the video yet while the storyboard is newer than the video', () => {
    expect(editState(done, null, true)).toBe('saved');
  });

  it('is done when the video has it', () => {
    expect(editState(done, null, false)).toBe('ready');
  });
});
