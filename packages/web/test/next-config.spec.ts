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

  it('never sends the scripts that carry the token by a name other computers can reach', async () => {
    // A LAN name, a tailnet name and a public one alike: whoever can ask by that name would be sent the token.
    for (const address of ['https://studio.example.ts.net:8443', 'https://nas.local', 'https://192.168.1.20', 'https://studio.example']) {
      await expect(configWith({ ...NOTHING_SET, NEXT_PUBLIC_LOCAL_MODE: 'true', NEXT_PUBLIC_LOCAL_TOKEN: 't', WEB_PUBLIC_URL: address }), address)
        .rejects.toThrow(/is not this computer, and NEXT_PUBLIC_LOCAL_MODE builds this install's token into the scripts/);
    }
  });

  it('answers to this computer alone when it is given this computer\'s own name with another port', async () => {
    const config = await configWith({ ...NOTHING_SET, NEXT_PUBLIC_LOCAL_MODE: 'true', NEXT_PUBLIC_LOCAL_TOKEN: 't', WEB_PUBLIC_URL: 'http://localhost:3005', WEB_URL: 'http://localhost:3005' });
    const redirect = (await config.redirects?.())?.[0];
    expect(redirect?.missing).toEqual([
      { type: 'host', value: 'localhost' },
      { type: 'host', value: '127\\.0\\.0\\.1' },
    ]);
    expect(redirect?.destination).toBe('http://localhost:3005/:path*');
    expect(config.allowedDevOrigins).toBeUndefined();
  });

  it('rejects a WEB_PUBLIC_URL that is not an origin', async () => {
    await expect(configWith({ ...NOTHING_SET, NEXT_PUBLIC_LOCAL_MODE: 'true', NEXT_PUBLIC_LOCAL_TOKEN: 't', WEB_PUBLIC_URL: 'studio.example.ts.net' })).rejects.toThrow(/WEB_PUBLIC_URL/);
  });

  it('guards no file by name with remote access, where no file carries the token, and never tells the development server to trust the public name', async () => {
    const config = await configWith({ ...NOTHING_SET, NEXT_PUBLIC_REMOTE_ACCESS: 'true', WEB_PUBLIC_URL: 'https://[2001:db8::1]:8443' });
    expect(await config.redirects?.()).toEqual([]);
    expect(await config.rewrites?.()).toEqual({ beforeFiles: [] });
    // A public name gets the built app. The development server's own tools stay closed to a page loaded by it.
    expect(config.allowedDevOrigins).toBeUndefined();
  });

  it('rejects contradictory browser mode flags', async () => {
    await expect(configWith({ ...NOTHING_SET, NEXT_PUBLIC_LOCAL_MODE: 'true', NEXT_PUBLIC_REMOTE_ACCESS: 'true' })).rejects.toThrow(/cannot both be true/);
  });

  it('rejects a non-local token in remote or hosted browser builds', async () => {
    await expect(configWith({ ...NOTHING_SET, NEXT_PUBLIC_REMOTE_ACCESS: 'true', NEXT_PUBLIC_LOCAL_TOKEN: 'secret' })).rejects.toThrow(/NEXT_PUBLIC_LOCAL_TOKEN/);
    await expect(configWith({ ...NOTHING_SET, NEXT_PUBLIC_LOCAL_TOKEN: 'secret' })).rejects.toThrow(/NEXT_PUBLIC_LOCAL_TOKEN/);
  });

  it('requires https for every name but this computer\'s with remote access, unless plain http is opted into', async () => {
    for (const address of ['http://studio.example', 'http://192.168.1.20:3000', 'http://nas', 'http://studio.example.ts.net:8443']) {
      await expect(configWith({ ...NOTHING_SET, NEXT_PUBLIC_REMOTE_ACCESS: 'true', WEB_PUBLIC_URL: address }), address).rejects.toThrow(/WEB_PUBLIC_URL must be https:\/\//);
    }
    const optedIn = await configWith({ ...NOTHING_SET, NEXT_PUBLIC_REMOTE_ACCESS: 'true', CONTENTSKILLS_ALLOW_INSECURE_HTTP: 'true', WEB_PUBLIC_URL: 'http://studio.example.ts.net:8443' });
    expect(optedIn.allowedDevOrigins).toBeUndefined();
    const secure = await configWith({ ...NOTHING_SET, NEXT_PUBLIC_REMOTE_ACCESS: 'true', WEB_PUBLIC_URL: 'https://studio.example' });
    expect(secure.allowedDevOrigins).toBeUndefined();
  });
});
