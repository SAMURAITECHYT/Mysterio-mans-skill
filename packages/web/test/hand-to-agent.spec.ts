import { afterEach, describe, expect, it } from 'vitest';
import { canLinkAgent, fixNowLabel } from '../src/lib/hand-to-agent';

const KEYS = ['NEXT_PUBLIC_LOCAL_MODE', 'NEXT_PUBLIC_LOCAL_TOKEN', 'NEXT_PUBLIC_LOCAL_AGENT', 'NEXT_PUBLIC_REMOTE_ACCESS'] as const;
type Key = (typeof KEYS)[number];

/** Sets exactly these variables, as the web app is built with them; the others are unset. */
function builtWith(values: Partial<Record<Key, string>>) {
  for (const key of KEYS) {
    const value = values[key];
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
}

const ownComputer = { NEXT_PUBLIC_LOCAL_MODE: 'true', NEXT_PUBLIC_LOCAL_TOKEN: 'local-token' } as const;

afterEach(() => builtWith({}));

describe('the button that hands one note over', () => {
  it('says it copies when pressing it starts nothing', () => {
    builtWith(ownComputer);
    expect(fixNowLabel()).toBe('Copy for my agent');
  });

  it('says it copies on a hosted service', () => {
    builtWith({});
    expect(fixNowLabel()).toBe('Copy for my agent');
  });

  it('says "Fix now" when an agent on this computer takes the request', () => {
    builtWith({ ...ownComputer, NEXT_PUBLIC_LOCAL_AGENT: 'Claude Code' });
    expect(fixNowLabel()).toBe('Fix now');
  });

  it('says "Fix now" while the agent reads the notes itself', () => {
    builtWith({});
    expect(fixNowLabel(true)).toBe('Fix now');
  });
});

describe('the line on how to link an agent', () => {
  it('shows on the user’s own computer with no agent linked', () => {
    builtWith(ownComputer);
    expect(canLinkAgent()).toBe(true);
  });

  it('is gone once an agent is linked', () => {
    builtWith({ ...ownComputer, NEXT_PUBLIC_LOCAL_AGENT: 'Claude Code' });
    expect(canLinkAgent()).toBe(false);
  });

  it('never shows on a hosted service', () => {
    builtWith({});
    expect(canLinkAgent()).toBe(false);
  });

  it('never shows when the app is reached from other computers, where no agent is started', () => {
    builtWith({ ...ownComputer, NEXT_PUBLIC_REMOTE_ACCESS: 'true' });
    expect(canLinkAgent()).toBe(false);
  });
});
