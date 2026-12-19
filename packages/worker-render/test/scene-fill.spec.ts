import { describe, expect, it } from 'vitest';
import { drawingOrder, drawingPasses, PASS_SCENES, PASS_SECONDS } from '../src/scene-fill';

describe('the passes scenes are drawn in', () => {
  const ids = (n: number) => Array.from({ length: n }, (_, i) => `scene-${i + 1}`);

  it('draws the first scene alone while there is nothing to watch, then a few at a time', () => {
    expect(drawingPasses(ids(6), () => 3)).toEqual([['scene-1'], ['scene-2', 'scene-3', 'scene-4', 'scene-5'], ['scene-6']]);
    expect(drawingPasses(ids(6), () => 3, false)).toEqual([['scene-1', 'scene-2', 'scene-3', 'scene-4'], ['scene-5', 'scene-6']]);
  });

  it('holds no more of the video in a pass than is drawn in about half a minute', () => {
    const passes = drawingPasses(ids(7), (id) => (id === 'scene-3' ? 20 : 5), false);
    expect(passes).toEqual([['scene-1', 'scene-2'], ['scene-3'], ['scene-4', 'scene-5'], ['scene-6', 'scene-7']]);
    for (const pass of passes) expect(pass.length).toBeLessThanOrEqual(PASS_SCENES);
    expect(PASS_SECONDS).toBeGreaterThanOrEqual(10);
  });

  it('keeps the order it is given, and draws nothing for nothing', () => {
    expect(drawingPasses(['scene-9', 'scene-2'], () => 2, false)).toEqual([['scene-9', 'scene-2']]);
    expect(drawingPasses([], () => 2)).toEqual([]);
  });
});

describe('the order scenes are drawn in', () => {
  it('follows the video, not the order the scenes were sent in', () => {
    expect(drawingOrder(['scene-14', 'scene-15', 'scene-5', 'scene-10', 'scene-6'], () => false)).toEqual(['scene-5', 'scene-6', 'scene-10', 'scene-14', 'scene-15']);
  });

  it('puts first what somebody is waiting to see', () => {
    expect(drawingOrder(['scene-3', 'scene-9', 'scene-2', 'scene-12'], (id) => id === 'scene-9' || id === 'scene-12')).toEqual(['scene-9', 'scene-12', 'scene-2', 'scene-3']);
  });
});
