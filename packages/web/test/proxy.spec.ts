import { NextRequest } from 'next/server';
import { afterEach, describe, expect, it, vi } from 'vitest';

const MODES = ['NEXT_PUBLIC_LOCAL_MODE', 'NEXT_PUBLIC_REMOTE_ACCESS'] as const;
const SUPABASE = { NEXT_PUBLIC_SUPABASE_AUTH_URL: 'http://127.0.0.1:9', NEXT_PUBLIC_SUPABASE_AUTH_PUBLISHABLE_KEY: 'placeholder-for-tests' };

/** The proxy reads its mode when it is loaded, as it does when the web app is built. */
async function proxyIn(mode: Partial<Record<(typeof MODES)[number], string>>) {
  for (const name of MODES) delete process.env[name];
  Object.assign(process.env, SUPABASE, mode);
  vi.resetModules();
  return (await import('../src/proxy')).proxy;
}

const visit = (path: string) => new NextRequest(`http://localhost:3000${path}`);

afterEach(() => {
  for (const name of [...MODES, ...Object.keys(SUPABASE)]) delete process.env[name];
});

describe('who is shown the access page', () => {
  it('is not shown on a person’s own computer, where there is no token to ask for', async () => {
    const proxy = await proxyIn({ NEXT_PUBLIC_LOCAL_MODE: 'true' });
    for (const path of ['/access', '/access?next=%2Fsettings', '/access/']) {
      const response = await proxy(visit(path));
      expect(response.status, path).toBe(307);
      expect(response.headers.get('location'), path).toBe('http://localhost:3000/');
    }
    // Every other page is theirs, as before.
    expect((await proxy(visit('/projects/my-video'))).headers.get('location')).toBeNull();
    expect((await proxy(visit('/accessories'))).headers.get('location')).toBeNull();
  });

  it('is not shown on the hosted service, which signs in instead', async () => {
    const proxy = await proxyIn({});
    const response = await proxy(visit('/access?next=%2Fsettings'));
    expect(response.status).toBe(307);
    expect(response.headers.get('location')).toBe('http://localhost:3000/');
  });

  it('is shown on an install reached from other computers, and stands in for the sign-in page there', async () => {
    const proxy = await proxyIn({ NEXT_PUBLIC_REMOTE_ACCESS: 'true' });
    expect((await proxy(visit('/access?next=%2Fsettings'))).headers.get('location')).toBeNull();
    const signIn = await proxy(visit('/login?next=%2Fsettings'));
    expect(signIn.headers.get('location')).toBe('http://localhost:3000/access?next=%2Fsettings');
  });
});
