import { afterEach, describe, expect, it, vi } from 'vitest';
import { isLocalHost, isLocalOrigin } from '../src/local-host';

describe('who a local install answers', () => {
  it('takes a Host that names this computer, with or without a port', () => {
    for (const host of ['localhost', 'localhost:4100', 'LOCALHOST:3000', '127.0.0.1', '127.0.0.1:4000', '[::1]', '[::1]:4200']) {
      expect(isLocalHost(host), host).toBe(true);
    }
  });

  it('refuses any other name, however much it looks like this computer', () => {
    for (const host of [
      undefined,
      null,
      '',
      'evil.example',
      'evil.example:4100',
      'localhost.evil.example',
      '127.0.0.1.evil.example:4100',
      'evil.example:4100@localhost',
      'localhost:4100.evil.example',
      'localhost:',
      'localhost:4100/x',
      ' localhost',
      '127.0.0.2',
      '192.168.1.20:4100',
      '0.0.0.0:4100',
    ]) {
      expect(isLocalHost(host), String(host)).toBe(false);
    }
  });

  it('takes a request with no Origin (an agent, a command) and a page served from this computer', () => {
    for (const origin of [undefined, null, '', 'http://localhost:3000', 'http://127.0.0.1:6274', 'https://localhost', 'http://[::1]:3000']) {
      expect(isLocalOrigin(origin), String(origin)).toBe(true);
    }
  });

  it('refuses a page from anywhere else, and a sandboxed frame', () => {
    for (const origin of ['null', 'https://evil.example', 'http://evil.example:4100', 'http://localhost.evil.example', 'file://', 'chrome-extension://abcdef', 'not a url']) {
      expect(isLocalOrigin(origin), origin).toBe(false);
    }
  });
});

describe('a host the operator has allowed', () => {
  // The allowed list is read once, when the module loads, so every case loads it again with its own value.
  const allowed = async (list: string | undefined) => {
    if (list === undefined) delete process.env.CONTENTSKILLS_ALLOWED_HOSTS;
    else process.env.CONTENTSKILLS_ALLOWED_HOSTS = list;
    vi.resetModules();
    return import('../src/local-host');
  };

  afterEach(() => {
    delete process.env.CONTENTSKILLS_ALLOWED_HOSTS;
    vi.resetModules();
  });

  it('answers a Host the operator listed, and keeps refusing everyone else', async () => {
    const { isLocalHost, isLocalOrigin } = await allowed('olympus.example.ts.net, other.example:8443');
    for (const host of ['olympus.example.ts.net', 'olympus.example.ts.net:8443', 'OLYMPUS.EXAMPLE.TS.NET:1', 'other.example', 'localhost:4100']) {
      expect(isLocalHost(host), host).toBe(true);
    }
    for (const host of ['example.ts.net', 'example.ts.net.evil.example', 'evil.example:8443', '127.0.0.2']) {
      expect(isLocalHost(host), host).toBe(false);
    }
    expect(isLocalOrigin('https://olympus.example.ts.net'), 'an allowed origin').toBe(true);
    expect(isLocalOrigin('https://evil.example'), 'any other origin').toBe(false);
  });

  it('changes nothing when the list is missing, empty or nonsense', async () => {
    for (const list of [undefined, '', '  ', ',', ' , , ', 'olympus.example.ts.net/path']) {
      const { isLocalHost } = await allowed(list);
      expect(isLocalHost('olympus.example.ts.net'), String(list)).toBe(false);
      expect(isLocalHost('localhost:4000'), String(list)).toBe(true);
    }
  });
});
