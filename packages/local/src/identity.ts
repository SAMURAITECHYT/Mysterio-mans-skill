import type { TokenVerifier } from '@contentskills/shared';
import { createHash, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { chmodSync, existsSync, readFileSync, writeFileSync } from 'node:fs';

/** What makes this install this install: made once, kept in .data/local.json. */
export interface Identity {
  userId: string;
  /** What the web app sends: the person. */
  userToken: string;
  /** What an agent that sends nothing is given: it can do everything but what only the person may (approve, finish). */
  agentToken: string;
  storageSecret: string;
  previewSecret: string;
  secretsKey: string;
}

const secret = () => randomBytes(32).toString('base64url');

/**
 * Reads this install's identity, or makes it on the first start. The file holds the tokens that open this install,
 * so it is kept readable by its owner alone: one made by an older version, or copied here, is tightened too.
 */
export function loadIdentity(file: string): Identity {
  if (!existsSync(file)) {
    const made: Identity = { userId: randomUUID(), userToken: secret(), agentToken: secret(), storageSecret: secret(), previewSecret: secret(), secretsKey: randomBytes(32).toString('base64') };
    writeFileSync(file, `${JSON.stringify(made, null, 2)}\n`, { mode: 0o600 });
    return made;
  }
  try {
    chmodSync(file, 0o600);
  } catch {
    // A file system without owners (or a file that is not ours to change): it is read as it is.
  }
  return JSON.parse(readFileSync(file, 'utf8')) as Identity;
}

/**
 * Whether a token is the expected one, in a time that says nothing about how much of it was right. Both are hashed
 * first: the comparison needs two values of one length, and the length of a guess must not matter either.
 */
export function sameToken(given: string, expected: string): boolean {
  if (typeof expected !== 'string' || expected.length === 0) return false;
  const digest = (text: string) => createHash('sha256').update(text).digest();
  return timingSafeEqual(digest(given), digest(expected));
}

/** No accounts here: the two tokens of this install stand for its one user, as themselves or through their agent. */
export function localVerifier(identity: Pick<Identity, 'userId' | 'userToken' | 'agentToken'>): TokenVerifier {
  return {
    async verify(token) {
      // Both are always compared, so that the answer takes as long for one as for the other.
      const person = sameToken(token, identity.userToken);
      const agent = sameToken(token, identity.agentToken);
      if (!person && !agent) return { t: 'invalid', reason: 'This is not a token of this install.' };
      return { t: 'ok', identity: { userId: identity.userId, email: 'you@this-computer', expiresAt: Math.floor(Date.now() / 1000) + 3600, clientId: person ? null : 'local-agent' } };
    },
  };
}

/** The shortest token that may guard an address other computers can reach. The ones made here have 43 characters. */
const SHORTEST_TOKEN = 32;

/**
 * Why this identity must not guard an address other computers can reach, or null when it may. The tokens made here
 * are 32 random bytes; a file edited by hand may hold anything, and on a network the token is all there is.
 */
export function identityProblem(identity: Identity, file: string): string | null {
  for (const name of ['userToken', 'agentToken'] as const) {
    const token: unknown = identity[name];
    if (typeof token !== 'string' || token.length < SHORTEST_TOKEN) {
      return `${name} in ${file} is too short to guard an address other computers can reach: it needs at least ${SHORTEST_TOKEN} random characters. Replace its value with a new one (node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))") and start again. Do not delete the file: it also holds what your videos and stored keys belong to.`;
    }
  }
  if (identity.userToken === identity.agentToken) {
    return `userToken and agentToken in ${file} are the same, so an agent could do what only you may (approve a video, make API keys). Replace agentToken with a new value (node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))") and start again.`;
  }
  return null;
}
