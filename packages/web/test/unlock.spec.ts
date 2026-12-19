import { describe, expect, it } from 'vitest';
import { accessProblem, destinationAfterUnlock, tokenAnswer, unlocksAccess, type TokenAnswer } from '../src/lib/unlock';

const SITE = 'https://studio.example';
const HOME = `${SITE}/`;
/** The access page, sent with `next` exactly as it arrives in the address bar. */
const accessWith = (encodedNext: string) => `${SITE}/access?next=${encodedNext}`;

describe('where a person goes once the install is unlocked', () => {
  it('follows next to a page of this site', () => {
    expect(destinationAfterUnlock(accessWith('%2Fprojects%2Fmy-video'))).toBe(`${SITE}/projects/my-video`);
    expect(destinationAfterUnlock(accessWith('%2Flibrary%2Fmodern%3Fcategory%3Dscenes%23top'))).toBe(`${SITE}/library/modern?category=scenes#top`);
    expect(destinationAfterUnlock(accessWith(encodeURIComponent(`${SITE}/settings`)))).toBe(`${SITE}/settings`);
  });

  it('goes to the front page with no next, an empty one, or one that asks for the token again', () => {
    expect(destinationAfterUnlock(`${SITE}/access`)).toBe(HOME);
    expect(destinationAfterUnlock(accessWith(''))).toBe(HOME);
    expect(destinationAfterUnlock(accessWith('%2Faccess'))).toBe(HOME);
    expect(destinationAfterUnlock(accessWith('%2Faccess%3Fnext%3D%252Fsettings'))).toBe(HOME);
    expect(destinationAfterUnlock(accessWith('%2Flogin'))).toBe(HOME);
  });

  it('never leaves this site, however the address is dressed up', () => {
    // Each of these is followed by a browser to example.org when it is handed over as it is.
    const elsewhere = [
      '%2F%09%2Fexample.org%2Flanding', // "/<tab>/example.org/landing": the reported one
      '%2F%0A%2Fexample.org%2Flanding', // a line feed
      '%2F%0D%2Fexample.org%2Flanding', // a carriage return
      '%2F%0D%0A%2Fexample.org',
      '%09%2F%2Fexample.org',
      '%2F%2Fexample.org%2Flanding', // "//example.org/landing"
      '%2F%5Cexample.org%2Flanding', // "/\example.org/landing"
      '%5C%5Cexample.org', // "\\example.org"
      '%5C%2Fexample.org', // "\/example.org"
      '%2F%09%5Cexample.org', // "/<tab>\example.org"
      'https%3A%2F%2Fexample.org%2Flanding', // "https://example.org/landing"
      'https%3A%2F%2Fstudio.example%40example.org%2F', // this site's name as a user name
      'https%3A%2F%2Fstudio.example.example.org%2F',
      'http%3A%2F%2Fstudio.example%2Fsettings', // this site without its encryption
      'https%3A%2F%2Fstudio.example%3A8443%2F', // another port is another site
      'javascript%3Aalert(1)',
      'data%3Atext%2Fhtml%2Chello',
      'blob%3Ahttps%3A%2F%2Fstudio.example%2F0b0b0b0b', // carries this site's origin and is not a page of it
      'https%3A%2F%2F', // not an address at all
    ];
    for (const next of elsewhere) expect(destinationAfterUnlock(accessWith(next)), next).toBe(HOME);
    // "https:example.org" is another site read from a plain-http one, and a page of this site read from an https one:
    // the browser's own reading decides, which is why the address is resolved and not matched against a pattern.
    expect(destinationAfterUnlock('http://localhost:3000/access?next=https%3Aexample.org')).toBe('http://localhost:3000/');
    expect(destinationAfterUnlock(accessWith('https%3Aexample.org'))).toBe(`${SITE}/example.org`);
    expect(destinationAfterUnlock('http://localhost:3000/access?next=%2F%09%2Fexample.org')).toBe('http://localhost:3000/');
  });

  it('hands over a whole address on this site, never a path that could be read as another site', () => {
    // "/.//example.org" stays here, but its path alone is "//example.org".
    const destination = destinationAfterUnlock(accessWith('%2F.%2F%2Fexample.org'));
    expect(new URL(destination).origin).toBe(SITE);
    expect(destination).toBe(`${SITE}//example.org`);
    for (const next of ['%2F%09projects', '%2Fprojects%5Cmine', '..%2F..%2Fprojects', '%2F%2F%2Fprojects']) {
      expect(new URL(destinationAfterUnlock(accessWith(next))).origin, next).toBe(SITE);
    }
  });

  it('takes the hosted sign-in page back the same way', () => {
    expect(destinationAfterUnlock(`${SITE}/login?next=%2Foauth%2Fconsent%3Fauthorization_id%3Dabc`)).toBe(`${SITE}/oauth/consent?authorization_id=abc`);
    expect(destinationAfterUnlock(`${SITE}/login`)).toBe(HOME);
    for (const next of ['%2F%09%2Fexample.org%2Flanding', '%2F%0A%2Fexample.org', '%2F%0D%2Fexample.org', '%2F%2Fexample.org', '%2F%5Cexample.org', 'https%3A%2F%2Fexample.org']) {
      expect(destinationAfterUnlock(`${SITE}/login?next=${next}`), next).toBe(HOME);
    }
  });

  it('returns to the page the form stood in for', () => {
    // The form is shown in place of any page that needs the token: that page is where the person was.
    expect(destinationAfterUnlock(`${SITE}/projects/my-video`)).toBe(`${SITE}/projects/my-video`);
    expect(destinationAfterUnlock(`${SITE}/library/modern?category=scenes`)).toBe(`${SITE}/library/modern?category=scenes`);
    // A next on such a page is that page's own business, not somewhere to be sent.
    expect(destinationAfterUnlock(`${SITE}/projects?next=%2F%2Fexample.org`)).toBe(`${SITE}/projects?next=%2F%2Fexample.org`);
  });
});

describe('what the access page tells the person', () => {
  it('reads the server’s answer, and takes anything it does not understand as a no', () => {
    expect(tokenAnswer(200, { via: 'session' })).toBe('session');
    expect(tokenAnswer(200, { via: 'oauth' })).toBe('oauth');
    expect(tokenAnswer(200, { via: 'api_key' })).toBe('api_key');
    expect(tokenAnswer(200, { via: 'admin' })).toBe('refused');
    expect(tokenAnswer(200, {})).toBe('refused');
    expect(tokenAnswer(200, null)).toBe('refused');
    expect(tokenAnswer(401, { code: 'unauthorized' })).toBe('refused');
    expect(tokenAnswer(403, { via: 'session' })).toBe('refused');
    expect(tokenAnswer(429, { via: 'session' })).toBe('limited');
    expect(tokenAnswer(502, { via: 'session' })).toBe('unreachable');
    expect(tokenAnswer(404, null)).toBe('unreachable');
    expect(tokenAnswer(null, null)).toBe('unreachable');
  });

  it('unlocks for the person’s own token and nothing else', () => {
    const answers: TokenAnswer[] = ['session', 'oauth', 'api_key', 'refused', 'limited', 'unreachable'];
    expect(answers.filter(unlocksAccess)).toEqual(['session']);
    expect(accessProblem('session', 'https://api.studio.example')).toBeNull();
  });

  it('says the server could not be reached, not that a right token is wrong', () => {
    const unreachable = accessProblem('unreachable', 'https://api.studio.example');
    expect(unreachable).toMatch(/could not be reached at https:\/\/api\.studio\.example/);
    expect(unreachable).toMatch(/the token was not checked/);
    expect(unreachable).not.toMatch(/not valid/);
    expect(accessProblem('refused', 'https://api.studio.example')).toMatch(/not valid for this ContentSkills install/);
    expect(accessProblem('limited', 'https://api.studio.example')).toMatch(/Wait a minute/);
    expect(accessProblem('oauth', 'https://api.studio.example')).toMatch(/agent's token.*userToken in \.data\/local\.json/);
    expect(accessProblem('api_key', 'https://api.studio.example')).toMatch(/API key.*userToken in \.data\/local\.json/);
  });
});
