import { describe, expect, it } from 'vitest';
import { blotatoLink } from '../src/lib/blotato-link';

const TAGS = 'utm_source=contentskills&utm_medium=app&utm_campaign=contentskills';

describe("the sidebar's link to Blotato", () => {
  // `npm start` keeps a sign-up address it finds in the shell or .env, but has no accounts.
  it.each(['', 'https://my.blotato.com/signup'])("takes someone running it on their own computer to Blotato's site, counted as a local install (sign-up address %j)", (signUpUrl) => {
    expect(blotatoLink({ signUpUrl, ownInstall: true })).toEqual({
      label: 'Post with Blotato',
      href: `https://www.blotato.com/?${TAGS}&utm_content=sidebar-local`,
    });
  });

  it('takes someone with a Blotato account to the app, counted whether or not they are signed in there', () => {
    const { label, href } = blotatoLink({ signUpUrl: 'https://my.blotato.com/signup', ownInstall: false });
    expect(label).toBe('Go to Blotato');
    const login = new URL(href);
    // Signed out: Blotato shows this page, with the tags in its address.
    expect(login.origin + login.pathname).toBe('https://my.blotato.com/login');
    expect(login.search).toContain(`?${TAGS}&utm_content=sidebar-hosted&`);
    // Signed in: Blotato sends them straight to this page of its own.
    expect(login.searchParams.get('redirectTo')).toBe(`/agent?${TAGS}&utm_content=sidebar-hosted`);
  });

  it.each(['', 'https://accounts.example.com/signup', 'https://my.blotato.com.example.com/signup', 'my.blotato.com/signup'])(
    'takes the users of a service with accounts of its own (%j) to the site: they have no Blotato account to open',
    (signUpUrl) => {
      expect(blotatoLink({ signUpUrl, ownInstall: false })).toEqual({
        label: 'Post with Blotato',
        href: `https://www.blotato.com/?${TAGS}&utm_content=sidebar-hosted`,
      });
    },
  );
});
