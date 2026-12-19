import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { identityProblem, loadIdentity, localVerifier, sameToken, type Identity } from '../src/identity';

const folder = mkdtempSync(join(tmpdir(), 'contentskills-identity-'));
afterAll(() => rmSync(folder, { recursive: true, force: true }));

const ownerOnly = (file: string) => (statSync(file).mode & 0o777) === 0o600;
/** File modes are an owner's, a group's and everyone's only where the file system has owners. */
const hasOwners = process.platform !== 'win32';

describe('the identity of an install', () => {
  it('is made once, with two different long random tokens, in a file only its owner can read', () => {
    const file = join(folder, 'made.json');
    const made = loadIdentity(file);
    // 32 random bytes each, as base64url.
    expect(made.userToken).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(made.agentToken).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(new Set([made.userToken, made.agentToken, made.storageSecret, made.previewSecret]).size).toBe(4);
    expect(Buffer.from(made.secretsKey, 'base64')).toHaveLength(32);
    if (hasOwners) expect(ownerOnly(file)).toBe(true);
    expect(loadIdentity(file)).toEqual(made);
    expect(JSON.parse(readFileSync(file, 'utf8'))).toEqual(made);
  });

  it.runIf(hasOwners)('tightens a file that others on this computer could read', () => {
    const file = join(folder, 'loose.json');
    const kept: Identity = { userId: 'u', userToken: 'a'.repeat(43), agentToken: 'b'.repeat(43), storageSecret: 's', previewSecret: 'p', secretsKey: 'k' };
    writeFileSync(file, JSON.stringify(kept), { mode: 0o644 });
    expect(ownerOnly(file)).toBe(false);
    expect(loadIdentity(file)).toEqual(kept);
    expect(ownerOnly(file)).toBe(true);
  });
});

describe('the tokens of an install', () => {
  const identity = { userId: '7b0b6a7e-5d1c-4a0e-9a53-0d6c3a1f2b10', userToken: 'person-token-0123456789-0123456789-01234567', agentToken: 'agent-token-0123456789-0123456789-012345678' };
  const verifier = localVerifier(identity);

  it('tell the person from their agent', async () => {
    expect(await verifier.verify(identity.userToken)).toMatchObject({ t: 'ok', identity: { userId: identity.userId, clientId: null } });
    expect(await verifier.verify(identity.agentToken)).toMatchObject({ t: 'ok', identity: { userId: identity.userId, clientId: 'local-agent' } });
  });

  it('are matched whole: nothing shorter, longer or nearly right is one', async () => {
    const wrong = [
      '',
      identity.userToken.slice(0, -1),
      `${identity.userToken}x`,
      `${identity.userToken.slice(0, -1)}8`,
      identity.userToken.toUpperCase(),
      ` ${identity.userToken}`,
      `${identity.userToken}\u0000`,
      `${identity.userToken}${identity.agentToken}`,
      'x'.repeat(100_000),
    ];
    for (const token of wrong) expect(await verifier.verify(token), JSON.stringify(token.slice(0, 50))).toMatchObject({ t: 'invalid' });
  });

  it('never match a token the file does not hold', async () => {
    // A file edited by hand, with a token missing or emptied: no guess, an empty one included, may match it.
    const broken = localVerifier({ userId: 'u', userToken: '', agentToken: undefined as unknown as string });
    for (const token of ['', 'undefined', 'null', 'anything']) expect(await broken.verify(token)).toMatchObject({ t: 'invalid' });
    expect(sameToken('', '')).toBe(false);
    expect(sameToken('a', 'a')).toBe(true);
    expect(sameToken('a', 'ab')).toBe(false);
  });
});

describe('an identity that may guard an address other computers can reach', () => {
  const strong: Identity = { userId: 'u', userToken: 'p'.repeat(43), agentToken: 'a'.repeat(43), storageSecret: 's', previewSecret: 'p', secretsKey: 'k' };

  it('is the one this install made', () => {
    expect(identityProblem(loadIdentity(join(folder, 'fresh.json')), '.data/local.json')).toBeNull();
    expect(identityProblem(strong, '.data/local.json')).toBeNull();
  });

  it('is not one with a short or missing token, and the message says which and what to do', () => {
    expect(identityProblem({ ...strong, userToken: 'changeme' }, '.data/local.json')).toMatch(/^userToken in \.data\/local\.json is too short.*at least 32 random characters.*Do not delete the file/);
    expect(identityProblem({ ...strong, agentToken: 'a'.repeat(31) }, '.data/local.json')).toMatch(/^agentToken in \.data\/local\.json is too short/);
    expect(identityProblem({ ...strong, agentToken: undefined as unknown as string }, '.data/local.json')).toMatch(/^agentToken/);
  });

  it('is not one whose agent token is the person’s', () => {
    expect(identityProblem({ ...strong, agentToken: strong.userToken }, '.data/local.json')).toMatch(/are the same, so an agent could do what only you may/);
  });
});
