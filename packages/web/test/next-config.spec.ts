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

const NOTHING_SET = {
  NEXT_PUBLIC_LOCAL_MODE: undefined,
  NEXT_PUBLIC_REMOTE_ACCESS: undefined,
  NEXT_PUBLIC_LOCAL_TOKEN: undefined,
  WEB_PUBLIC_URL: undefined,
  WEB_URL: undefined,
  CONTENTSKILLS_ALLOW_INSECURE_HTTP: undefined,
};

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
    const config = await configWith({ ...NOTHING_SET, NEXT_PUBLIC_LOCAL_MODE: 'true', NEXT_PUBLIC_LOCAL_TOKEN: 't' });
    const redirect = (await config.redirects?.())?.[0];
    expect(redirect?.missing).toEqual([
      { type: 'host', value: 'localhost' },
      { type: 'host', value: '127\\.0\\.0\\.1' },
    ]);
    expect(redirect?.destination).toBe('http://localhost:3000/:path*');
  });

  it('also answers on the origin the operator exposes the dev server on', async () => {
    const config = await configWith({ ...NOTHING_SET, NEXT_PUBLIC_LOCAL_MODE: 'true', NEXT_PUBLIC_LOCAL_TOKEN: 't', WEB_PUBLIC_URL: 'https://studio.example.ts.net:8443' });
    const redirect = (await config.redirects?.())?.[0];
    expect(redirect?.missing).toContainEqual({ type: 'host', value: 'studio\\.example\\.ts\\.net' });
    expect(config.allowedDevOrigins).toEqual(['studio.example.ts.net']);
    expect(await config.rewrites?.()).toEqual({
      beforeFiles: [{ source: '/_next/:path*', missing: expect.arrayContaining([{ type: 'host', value: 'studio\\.example\\.ts\\.net' }]), destination: '/not-this-computer' }],
    });
  });

  it('sends a guarded page to the origin the operator names, rather than localhost', async () => {
    const config = await configWith({ ...NOTHING_SET, NEXT_PUBLIC_LOCAL_MODE: 'true', NEXT_PUBLIC_LOCAL_TOKEN: 't', WEB_PUBLIC_URL: 'https://studio.example.ts.net', WEB_URL: 'https://studio.example.ts.net' });
    const redirect = (await config.redirects?.())?.[0];
    expect(redirect?.destination).toBe('https://studio.example.ts.net/:path*');
  });

  it('rejects a WEB_PUBLIC_URL that is not an origin', async () => {
    await expect(configWith({ ...NOTHING_SET, NEXT_PUBLIC_LOCAL_MODE: 'true', NEXT_PUBLIC_LOCAL_TOKEN: 't', WEB_PUBLIC_URL: 'studio.example.ts.net' })).rejects.toThrow(/WEB_PUBLIC_URL/);
  });

  it('does not enable local redirects for remote access and escapes every public-host regex character', async () => {
    const config = await configWith({ ...NOTHING_SET, NEXT_PUBLIC_REMOTE_ACCESS: 'true', WEB_PUBLIC_URL: 'https://[2001:db8::1]:8443' });
    expect(await config.redirects?.()).toEqual([]);
    expect(await config.rewrites?.()).toEqual({ beforeFiles: [] });
    expect(config.allowedDevOrigins).toEqual(['[2001:db8::1]']);
  });

  it('rejects contradictory browser mode flags', async () => {
    await expect(configWith({ ...NOTHING_SET, NEXT_PUBLIC_LOCAL_MODE: 'true', NEXT_PUBLIC_REMOTE_ACCESS: 'true' })).rejects.toThrow(/cannot both be true/);
  });

  it('rejects a non-local token in remote or hosted browser builds', async () => {
    await expect(configWith({ ...NOTHING_SET, NEXT_PUBLIC_REMOTE_ACCESS: 'true', NEXT_PUBLIC_LOCAL_TOKEN: 'secret' })).rejects.toThrow(/NEXT_PUBLIC_LOCAL_TOKEN/);
    await expect(configWith({ ...NOTHING_SET, NEXT_PUBLIC_LOCAL_TOKEN: 'secret' })).rejects.toThrow(/NEXT_PUBLIC_LOCAL_TOKEN/);
  });

  it('refuses to embed the installation bearer on a name the internet can reach', async () => {
    await expect(configWith({ ...NOTHING_SET, NEXT_PUBLIC_LOCAL_MODE: 'true', NEXT_PUBLIC_LOCAL_TOKEN: 't', WEB_PUBLIC_URL: 'https://studio.example' }))
      .rejects.toThrow(/everyone who loads the page would receive the installation bearer/);
  });

  it('requires https for a name the internet can reach and keeps a tailnet name on http', async () => {
    await expect(configWith({ ...NOTHING_SET, NEXT_PUBLIC_LOCAL_MODE: 'true', NEXT_PUBLIC_LOCAL_TOKEN: 't', WEB_PUBLIC_URL: 'http://studio.example' }))
      .rejects.toThrow(/must be https:\/\/ because studio\.example is reachable from the internet/);
    const tailnet = await configWith({ ...NOTHING_SET, NEXT_PUBLIC_LOCAL_MODE: 'true', NEXT_PUBLIC_LOCAL_TOKEN: 't', WEB_PUBLIC_URL: 'http://studio.example.ts.net:8443' });
    expect(tailnet.allowedDevOrigins).toEqual(['studio.example.ts.net']);
  });

});
