import { afterEach, describe, expect, it, vi } from 'vitest';

// next.config.ts reads the environment once, when the module loads, so every case loads it again
// with its own values. With nothing set, the config stays exactly the stock local-only one.
const configWith = async (env: Record<string, string | undefined>) => {
  for (const [name, value] of Object.entries(env)) {
    if (value === undefined) delete process.env[name];
    else process.env[name] = value;
  }
  vi.resetModules();
  return (await import('../next.config')).default;
};

const NOTHING_SET = { NEXT_PUBLIC_LOCAL_TOKEN: undefined, WEB_PUBLIC_URL: undefined, WEB_URL: undefined };

afterEach(() => {
  for (const name of Object.keys(NOTHING_SET)) delete process.env[name];
  vi.resetModules();
});

describe('who the web app serves its files to', () => {
  it('guards nothing when no token is set (the hosted way signs in instead)', async () => {
    const config = await configWith(NOTHING_SET);
    expect(await config.redirects?.()).toEqual([]);
    expect(await config.rewrites?.()).toEqual({ beforeFiles: [] });
    expect(config.allowedDevOrigins).toBeUndefined();
  });

  it('keeps the scripts to this computer alone, as before, when a token is set', async () => {
    const config = await configWith({ ...NOTHING_SET, NEXT_PUBLIC_LOCAL_TOKEN: 't' });
    const redirect = (await config.redirects?.())?.[0];
    expect(redirect?.missing).toEqual([
      { type: 'host', value: 'localhost' },
      { type: 'host', value: '127\\.0\\.0\\.1' },
    ]);
    expect(redirect?.destination).toBe('http://localhost:3000/:path*');
  });

  it('also answers on the origin the operator exposes the dev server on', async () => {
    const config = await configWith({ ...NOTHING_SET, NEXT_PUBLIC_LOCAL_TOKEN: 't', WEB_PUBLIC_URL: 'https://olympus.example.ts.net:8443' });
    const redirect = (await config.redirects?.())?.[0];
    expect(redirect?.missing).toContainEqual({ type: 'host', value: 'olympus\\.example\\.ts\\.net' });
    expect(config.allowedDevOrigins).toEqual(['olympus.example.ts.net']);
    expect(await config.rewrites?.()).toEqual({
      beforeFiles: [{ source: '/_next/:path*', missing: expect.arrayContaining([{ type: 'host', value: 'olympus\\.example\\.ts\\.net' }]), destination: '/not-this-computer' }],
    });
  });

  it('sends a guarded page to the origin the operator names, rather than localhost', async () => {
    const config = await configWith({ ...NOTHING_SET, NEXT_PUBLIC_LOCAL_TOKEN: 't', WEB_PUBLIC_URL: 'https://olympus.example.ts.net', WEB_URL: 'https://olympus.example.ts.net' });
    const redirect = (await config.redirects?.())?.[0];
    expect(redirect?.destination).toBe('https://olympus.example.ts.net/:path*');
  });

  it('ignores a WEB_PUBLIC_URL that is not an origin', async () => {
    const config = await configWith({ ...NOTHING_SET, NEXT_PUBLIC_LOCAL_TOKEN: 't', WEB_PUBLIC_URL: 'olympus.example.ts.net' });
    const redirect = (await config.redirects?.())?.[0];
    expect(redirect?.missing).toEqual([
      { type: 'host', value: 'localhost' },
      { type: 'host', value: '127\\.0\\.0\\.1' },
    ]);
    expect(config.allowedDevOrigins).toBeUndefined();
  });
});
