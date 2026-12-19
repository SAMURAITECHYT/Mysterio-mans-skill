import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';

vi.hoisted(() => {
  process.env.NEXT_PUBLIC_API_URL = 'https://api.example.test';
  process.env.NEXT_PUBLIC_REMOTE_ACCESS = 'true';
  process.env.NEXT_PUBLIC_LOCAL_MODE = 'false';
});

import { api, askWhoseToken, clearRemoteAccessToken, readRemoteAccessToken } from '../src/lib/api';

const storage = {
  value: null as string | null,
  getItem: vi.fn(() => storage.value),
  setItem: vi.fn((_key: string, value: string) => { storage.value = value; }),
  removeItem: vi.fn((_key?: string) => { storage.value = null; }),
};

beforeEach(() => {
  storage.value = null;
  vi.clearAllMocks();
  vi.stubGlobal('window', { sessionStorage: storage });
});

afterAll(() => {
  delete process.env.NEXT_PUBLIC_API_URL;
  delete process.env.NEXT_PUBLIC_REMOTE_ACCESS;
  delete process.env.NEXT_PUBLIC_LOCAL_MODE;
  vi.unstubAllGlobals();
});

describe('remote browser access', () => {
  it('reads only the sessionStorage bearer and notices its removal', () => {
    expect(readRemoteAccessToken()).toBeNull();
    storage.value = 'throwaway-access-key';
    expect(readRemoteAccessToken()).toBe('throwaway-access-key');
    storage.removeItem('contentskills_access_token');
    expect(readRemoteAccessToken()).toBeNull();
  });

  it('clears the tab token on sign out', () => {
    storage.value = 'throwaway-access-key';
    clearRemoteAccessToken();
    expect(storage.removeItem).toHaveBeenCalledWith('contentskills_access_token');
    expect(storage.value).toBeNull();
  });

  it('tells the person’s token from the agent’s, so /access can refuse the agent one', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ via: 'session' }), { status: 200 })));
    expect(await askWhoseToken('person-key')).toBe('session');
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ via: 'oauth' }), { status: 200 })));
    expect(await askWhoseToken('agent-key')).toBe('oauth');
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ via: 'api_key' }), { status: 200 })));
    expect(await askWhoseToken('api-key')).toBe('api_key');
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 401 })));
    expect(await askWhoseToken('wrong-key')).toBe('refused');
  });

  it('tells a server that did not answer from one that said no', async () => {
    const asked = vi.fn(async () => { throw new TypeError('Failed to fetch'); });
    vi.stubGlobal('fetch', asked);
    expect(await askWhoseToken('person-key')).toBe('unreachable');
    expect(asked).toHaveBeenCalledWith('https://api.example.test/v1/me', expect.objectContaining({ headers: expect.objectContaining({ authorization: 'Bearer person-key' }) }));
    vi.stubGlobal('fetch', vi.fn(async () => new Response('<html>Bad gateway</html>', { status: 502 })));
    expect(await askWhoseToken('person-key')).toBe('unreachable');
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 429 })));
    expect(await askWhoseToken('person-key')).toBe('limited');
  });

  it('denies an app API call without the session token, then authorizes only after unlock', async () => {
    const fetchMock = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      const authorization = new Headers(init?.headers).get('authorization');
      return new Response(JSON.stringify(authorization === 'Bearer valid-key' ? {} : { code: 'unauthorized' }), {
        status: authorization === 'Bearer valid-key' ? 200 : 401,
      });
    });
    vi.stubGlobal('fetch', fetchMock);
    expect((await api.me.get()).status).toBe(401);
    storage.value = 'wrong-key';
    expect((await api.me.get()).status).toBe(401);
    storage.value = 'valid-key';
    expect((await api.me.get()).ok).toBe(true);
    storage.removeItem('contentskills_access_token');
    expect((await api.me.get()).status).toBe(401);
  });
});
