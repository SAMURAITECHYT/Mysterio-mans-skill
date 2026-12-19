import { afterEach, describe, expect, it } from 'vitest';
import {
  configureAllowedHosts,
  hostnameOfOrigin,
  isAllowedHost,
  isLocalHost,
  isLocalOrigin,
  isLoopbackHost,
  isTrustedHost,
  parseAllowedHosts,
  parsePublicOrigin,
} from '../src/local-host';
import { bearerToken } from '../src/token-verifier';

afterEach(() => configureAllowedHosts([]));

describe('stock local host classifier', () => {
  it('accepts only loopback names and addresses, with valid ports', () => {
    for (const host of ['localhost', 'localhost:4100', 'LOCALHOST:3000', '127.0.0.1', '127.0.0.1:4000', '[::1]', '[::1]:4200']) {
      expect(isLocalHost(host), host).toBe(true);
      expect(isLoopbackHost(host), host).toBe(true);
    }
  });

  it('preserves stock loopback Host port syntax, including zero and five-digit values', () => {
    for (const host of ['localhost:0', 'localhost:00000', 'localhost:65536', '[::1]:00000']) {
      expect(isLocalHost(host), host).toBe(true);
    }
    expect(isLocalHost('localhost:100000')).toBe(false);
  });

  it('does not widen isLocalHost when an operator configures public hosts', () => {
    configureAllowedHosts(['studio.example.ts.net', '[2001:db8::1]']);
    expect(isLocalHost('studio.example.ts.net')).toBe(false);
    expect(isLocalHost('[2001:db8::1]:8443')).toBe(false);
    expect(isAllowedHost('studio.example.ts.net:8443')).toBe(true);
    expect(isAllowedHost('[2001:db8::1]:8443')).toBe(true);
    expect(isTrustedHost('studio.example.ts.net:8443')).toBe(true);
    expect(isTrustedHost('evil.example')).toBe(false);
    expect(() => configureAllowedHosts(['https://evil.example'])).toThrow(/Configured allowed hosts/);
  });

  it('rejects malformed, lookalike, non-loopback and invalid-port hosts', () => {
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
      '127.1',
      '1.2.3',
      '2130706433',
      '[::1',
      '[::1]:bad',
      '::1:4100',
    ]) {
      expect(isLocalHost(host), String(host)).toBe(false);
      expect(isAllowedHost(host), String(host)).toBe(false);
    }
  });

  it('allows no Origin or a loopback origin, but rejects hostile schemes and origins', () => {
    for (const origin of [undefined, null, '', 'http://localhost:3000', 'http://127.0.0.1:6274', 'https://localhost', 'http://[::1]:3000']) {
      expect(isLocalOrigin(origin), String(origin)).toBe(true);
    }
    for (const origin of ['null', 'https://evil.example', 'http://evil.example:4100', 'http://localhost.evil.example', 'file://', 'chrome-extension://abcdef', 'not a url']) {
      expect(isLocalOrigin(origin), origin).toBe(false);
    }
  });

  it('accepts the configured public origin as an origin, but not an unknown origin', () => {
    configureAllowedHosts(['studio.example.ts.net']);
    expect(isLocalOrigin('https://studio.example.ts.net:8443')).toBe(true);
    expect(isLocalOrigin('https://studio.example.ts.net.evil.example')).toBe(false);
    expect(isLocalOrigin('https://evil.example')).toBe(false);
  });
});

describe('CONTENTSKILLS_ALLOWED_HOSTS parser', () => {
  it('treats unset and whitespace as no entries and normalizes valid hostnames', () => {
    expect(parseAllowedHosts(undefined)).toEqual([]);
    expect(parseAllowedHosts('')).toEqual([]);
    expect(parseAllowedHosts('  ')).toEqual([]);
    expect(parseAllowedHosts(' Studio.Example , 127.0.0.2, [2001:DB8::1], studio.example ')).toEqual(['studio.example', '127.0.0.2', '[2001:db8::1]']);
  });

  it('rejects empty entries, URLs, ports, paths, queries, credentials and malformed names', () => {
    for (const raw of [
      ',',
      'studio.example,,other.example',
      'http://studio.example',
      'https://studio.example:8443',
      'studio.example:8443',
      'studio.example/path',
      'studio.example?x=1',
      'user@studio.example',
      'studio.example.evil.example/path',
      'localhost:',
      '256.1.1.1',
      '127.1',
      '1.2.3',
      '2130706433',
      '[2001:db8::1',
      '2001:db8::1:8443',
      'studio..example',
      '-studio.example',
      'studio-.example',
      'studio example',
    ]) {
      expect(() => parseAllowedHosts(raw), raw).toThrow(/CONTENTSKILLS_ALLOWED_HOSTS/);
    }
  });
});

describe('public origin parser', () => {
  it('uses the fallback for unset, empty and whitespace values', () => {
    for (const raw of [undefined, '', '   ']) expect(parsePublicOrigin('WEB_PUBLIC_URL', raw, 'http://localhost:3000')).toBe('http://localhost:3000');
  });

  it('accepts HTTP(S) origins and normalizes one trailing slash', () => {
    expect(parsePublicOrigin('WEB_PUBLIC_URL', 'https://Studio.Example:8443/', 'http://localhost:3000')).toBe('https://studio.example:8443');
    expect(parsePublicOrigin('WEB_PUBLIC_URL', 'https://st%75dio.example/', 'http://localhost:3000')).toBe('https://studio.example');
    expect(hostnameOfOrigin('https://[2001:db8::1]:8443')).toBe('[2001:db8::1]');
  });

  it('rejects non-HTTP schemes, credentials, paths, queries, fragments and malformed values', () => {
    for (const raw of [
      'studio.example',
      'ftp://studio.example',
      'https://user@studio.example',
      'https://:secret@studio.example',
      'https://studio.example/app',
      'https://studio.example/app/',
      'https://studio.example?x=1',
      'https://studio.example#fragment',
      'https:///missing-host',
      'https://[2001:db8::1',
      'https://st%2Budio.example',
      'https://st%28udio.example',
      'https://st_udio.example',
      'https://studio\\.example',
    ]) {
      expect(() => parsePublicOrigin('WEB_PUBLIC_URL', raw, 'http://localhost:3000'), raw).toThrow(/WEB_PUBLIC_URL/);
    }
  });

  it('keeps plain http to this computer alone, and says how to allow it elsewhere', () => {
    // A home network is not a safe wire: the token would cross it in clear text.
    for (const raw of [
      'http://192.168.1.20',
      'http://nas',
      'http://box.local',
      'http://a.internal',
      'http://studio.example.ts.net:8443',
      'http://10.0.0.5:3000',
      'http://[fd00::1]',
      'http://nas.home.arpa',
      'http://studio.example',
      'http://localhost.evil.example',
      'http://127.0.0.1.evil.example',
      'http://notlocalhost',
    ]) {
      expect(() => parsePublicOrigin('API_PUBLIC_URL', raw, 'http://localhost:4000'), raw).toThrow(/API_PUBLIC_URL must be https:\/\/.*set CONTENTSKILLS_ALLOW_INSECURE_HTTP=true/);
      expect(parsePublicOrigin('API_PUBLIC_URL', raw, 'http://localhost:4000', { allowInsecureHttp: true }), raw).toBe(new URL(raw).origin);
      expect(parsePublicOrigin('API_PUBLIC_URL', raw.replace('http://', 'https://'), 'http://localhost:4000'), raw).toBe(new URL(raw.replace('http://', 'https://')).origin);
    }
    for (const raw of ['http://localhost:3000', 'http://LOCALHOST', 'http://127.0.0.1:3000', 'http://127.8.9.1', 'http://[::1]:3000', 'http://studio.localhost:3000']) {
      expect(parsePublicOrigin('WEB_PUBLIC_URL', raw, 'http://localhost:3000'), raw).toBe(new URL(raw).origin);
    }
  });

  it('reads a token from a Bearer authorization and from nothing else', () => {
    expect(bearerToken('Bearer install-token')).toBe('install-token');
    expect(bearerToken('bearer   install-token  ')).toBe('install-token');
    expect(bearerToken(undefined)).toBeNull();
    expect(bearerToken('Basic credentials')).toBeNull();
    expect(bearerToken('Bearer two tokens')).toBeNull();
  });
});
