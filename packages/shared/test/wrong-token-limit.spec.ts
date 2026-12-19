import { describe, expect, it } from 'vitest';
import { createWrongTokenLimit } from '../src/wrong-token-limit';

describe('the limit on wrong tokens', () => {
  it('is reached at the given number for one caller, and not for another', () => {
    const limit = createWrongTokenLimit({ max: 3, now: () => 0 });
    expect(limit.reached('10.0.0.1')).toBe(false);
    limit.count('10.0.0.1');
    limit.count('10.0.0.1');
    expect(limit.reached('10.0.0.1')).toBe(false);
    limit.count('10.0.0.1');
    expect(limit.reached('10.0.0.1')).toBe(true);
    expect(limit.reached('10.0.0.2')).toBe(false);
  });

  it('allows 300 a minute unless told otherwise, and starts again when the minute is over', () => {
    let clock = 5_000;
    const limit = createWrongTokenLimit({ now: () => clock });
    for (let i = 0; i < 299; i += 1) limit.count('caller');
    expect(limit.reached('caller')).toBe(false);
    limit.count('caller');
    expect(limit.reached('caller')).toBe(true);
    clock += 59_999;
    expect(limit.reached('caller')).toBe(true);
    clock += 1;
    expect(limit.reached('caller')).toBe(false);
    limit.count('caller');
    expect(limit.reached('caller')).toBe(false);
  });

  it('keeps a bounded list, however many addresses a stranger makes up', () => {
    let clock = 0;
    const limit = createWrongTokenLimit({ max: 1, now: () => clock });
    limit.count('first');
    for (let i = 0; i < 10_000; i += 1) limit.count(`made-up-${i}`);
    // The oldest was dropped to make room; the newest are all still counted.
    expect(limit.reached('first')).toBe(false);
    expect(limit.reached('made-up-9999')).toBe(true);
    expect(limit.reached('made-up-1')).toBe(true);
    // Once their minute is over they are dropped before anything still running is.
    clock += 60_000;
    limit.count('late');
    expect(limit.reached('late')).toBe(true);
    expect(limit.reached('made-up-9999')).toBe(false);
  });
});
