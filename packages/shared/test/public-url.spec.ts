import { describe, expect, it } from 'vitest';
import { isPrivateHost } from '../src/public-url';

// A public name gets one transport rule (https) and a private one gets another (the network already
// encrypts underneath it), so these two groups must stay disjoint and must not widen over time.
describe('isPrivateHost', () => {
  it('treats everything of this computer as private', () => {
    for (const host of ['localhost', 'LOCALHOST', '127.0.0.1', '127.10.0.1', '::1', '[::1]']) {
      expect(isPrivateHost(host), host).toBe(true);
    }
  });

  it('treats the private, carrier-grade-NAT and link-local ranges as private', () => {
    for (const host of ['10.0.0.5', '192.168.1.20', '172.16.0.1', '172.31.255.254', '100.64.0.1', '100.127.255.254', '169.254.169.254']) {
      expect(isPrivateHost(host), host).toBe(true);
    }
  });

  it('treats IPv6 unique-local, link-local and IPv4-mapped private addresses as private', () => {
    for (const host of ['fd00::1', 'fc00::1', 'fe80::1', '[fd12:3456::1]', '::ffff:192.168.1.1']) {
      expect(isPrivateHost(host), host).toBe(true);
    }
  });

  it('treats names only a private network resolves as private', () => {
    for (const host of ['studio.local', 'box.internal', 'nas.home.arpa', 'studio.example.ts.net', 'olympus']) {
      expect(isPrivateHost(host), host).toBe(true);
    }
  });

  it('treats internet-routable addresses and names as public', () => {
    for (const host of ['8.8.8.8', '93.184.216.34', 'example.com', 'studio.example', '2001:4860:4860::8888', '[2001:db8::1]', '100.128.0.1', '172.32.0.1']) {
      expect(isPrivateHost(host), host).toBe(false);
    }
  });

  it('does not accept an empty host as private', () => {
    expect(isPrivateHost('')).toBe(false);
    expect(isPrivateHost('   ')).toBe(false);
  });
});
