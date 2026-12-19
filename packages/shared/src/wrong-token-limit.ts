/**
 * Counts the wrong tokens a caller sends, so that an address open to a network cannot be asked "is it this one?"
 * without end. It counts only tokens that turned out wrong: a page that asks for updates twice a second with the right
 * token never comes near it.
 */
export interface WrongTokenLimit {
  /** True once this caller has sent as many wrong tokens as it may, until its minute is over. */
  reached(caller: string): boolean;
  /** One more wrong token from this caller. */
  count(caller: string): void;
}

export interface WrongTokenLimitOptions {
  /** Wrong tokens one caller may send in the window (300, the API's request limit on the hosted service). */
  max?: number;
  /** How long a caller's count is kept, in milliseconds (a minute). */
  windowMs?: number;
  now?: () => number;
}

/** Callers are addresses a stranger can make up: the list is kept to this many, the oldest dropped first. */
const MOST_CALLERS = 10_000;

export function createWrongTokenLimit(options: WrongTokenLimitOptions = {}): WrongTokenLimit {
  const max = options.max ?? 300;
  const windowMs = options.windowMs ?? 60_000;
  const now = options.now ?? Date.now;
  const callers = new Map<string, { wrong: number; until: number }>();

  const current = (caller: string) => {
    const entry = callers.get(caller);
    if (entry && entry.until <= now()) {
      callers.delete(caller);
      return undefined;
    }
    return entry;
  };

  return {
    reached: (caller) => (current(caller)?.wrong ?? 0) >= max,
    count(caller) {
      const entry = current(caller);
      if (entry) {
        entry.wrong += 1;
        return;
      }
      if (callers.size >= MOST_CALLERS) {
        for (const [name, kept] of callers) if (kept.until <= now()) callers.delete(name);
        const oldest = callers.keys().next();
        if (callers.size >= MOST_CALLERS && !oldest.done) callers.delete(oldest.value);
      }
      callers.set(caller, { wrong: 1, until: now() + windowMs });
    },
  };
}
