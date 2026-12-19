import { isIP } from 'node:net';
import { bearerToken } from './token-verifier';

/** Extracts only an explicit bearer token. Hostnames and cookies are never treated as identity. */
export function requestToken(authorization: string | undefined, _cookie?: string | undefined): string | null {
  return bearerToken(authorization);
}

const DOMAIN = /^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)(?:\.(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?))*$/i;

function normalizeHostname(raw: string): string | null {
  // Numeric-looking alternate IPv4 spellings (127.1, 1.2.3, 2130706433) are not DNS names here.
  if (/^\d+(?:\.\d+){0,3}$/.test(raw)) return isIP(raw) === 4 ? raw : null;
  if (raw.startsWith('[') || raw.endsWith(']')) {
    if (!raw.startsWith('[') || !raw.endsWith(']')) return null;
    const address = raw.slice(1, -1);
    return isIP(address) === 6 ? `[${address.toLowerCase()}]` : null;
  }
  if (isIP(raw) === 4 || DOMAIN.test(raw)) return raw.toLowerCase();
  return null;
}

/** Validates the documented comma-separated hostname contract. Ports and URLs are rejected. */
export function parseAllowedHosts(raw: string | undefined): string[] {
  const text = raw?.trim() ?? '';
  if (!text) return [];
  const entries = text.split(',').map((entry) => entry.trim());
  if (entries.some((entry) => !entry)) throw new Error('CONTENTSKILLS_ALLOWED_HOSTS entries must be hostnames separated by commas.');
  const hosts = entries.map(normalizeHostname);
  if (hosts.some((host) => host === null)) {
    throw new Error('CONTENTSKILLS_ALLOWED_HOSTS entries must be hostnames only (no scheme, port, path or query). IPv6 must be bracketed, for example [2001:db8::1].');
  }
  return [...new Set(hosts as string[])];
}

/**
 * A name that never leaves this computer: `localhost`, a name under `.localhost`, 127.0.0.0/8 and `[::1]`. Takes a
 * hostname as `URL` gives it, which has already turned every other spelling of an address into its usual one.
 */
function staysOnThisComputer(hostname: string): boolean {
  const bare = hostname.replace(/^\[|\]$/g, '').toLowerCase();
  if (isIP(bare) === 4) return bare.startsWith('127.');
  if (isIP(bare) === 6) return bare === '::1';
  return bare === 'localhost' || bare.endsWith('.localhost');
}

/**
 * Validates and normalizes an HTTP(S) origin. A single trailing slash is normalized away.
 *
 * Anything but this computer itself must be https. The access page sends the install's token to this origin, so
 * over plain http it crosses the network in clear text, and whoever is on the way can read it or rewrite the page
 * that asks for it. That is as true of a home network (`http://192.168.1.20`, `http://nas`, `http://box.local`) as
 * of the internet: a name looking private says nothing about who else is on that network. `allowInsecureHttp` is the
 * operator saying that another layer encrypts the traffic (a tailnet, a VPN, a TLS proxy in front).
 */
export type PublicOriginOptions = { allowInsecureHttp?: boolean };

export function parsePublicOrigin(
  name: string,
  raw: string | undefined,
  fallback: string,
  options: PublicOriginOptions = {},
): string {
  const value = raw?.trim() || fallback;
  if (value.includes('\\') || !/^https?:\/\/[^\s/]+\/?$/i.test(value)) {
    throw new Error(`${name} must be an http(s) origin such as https://studio.example:8443 (no credentials, path, query or fragment).`);
  }
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error(`${name} must be an http(s) origin such as https://studio.example:8443 (no credentials, path, query or fragment).`);
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new Error(`${name} must use http:// or https:// and contain only an origin.`);
  }
  if (url.username || url.password || (url.pathname !== '' && url.pathname !== '/') || url.search || url.hash || !normalizeHostname(url.hostname)) {
    throw new Error(`${name} must be an http(s) origin such as https://studio.example:8443 (no credentials, path, query or fragment).`);
  }
  if (url.protocol === 'http:' && !options.allowInsecureHttp && !staysOnThisComputer(url.hostname)) {
    throw new Error(`${name} must be https:// because ${url.hostname} is not this computer: over plain http the access token would cross the network in clear text, for anyone on the way to read. Use an https:// address. If another layer already encrypts this traffic (a tailnet, a VPN, a TLS proxy in front), set CONTENTSKILLS_ALLOW_INSECURE_HTTP=true to keep http://.`);
  }
  return url.origin;
}

/** Hostname portion of a validated public origin, in the same form as Host headers. */
export function hostnameOfOrigin(origin: string): string {
  const hostname = new URL(origin).hostname.toLowerCase();
  const normalized = normalizeHostname(hostname);
  if (!normalized) throw new Error('Origin hostname is invalid.');
  return normalized;
}

let configuredAllowedHosts: string[] = [];

/** Replaces the active allow-list with already-unioned, validated startup configuration. */
export function configureAllowedHosts(hosts: string[]): void {
  const normalized = hosts.map((host) => normalizeHostname(host));
  if (normalized.some((host) => host === null)) throw new Error('Configured allowed hosts must be hostnames only (no scheme, port, path or query).');
  configuredAllowedHosts = [...new Set(normalized as string[])];
}

const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

function hostnameOfHeader(host: string): string | null {
  if (!host || host.trim() !== host || /\s/.test(host)) return null;
  if (host.startsWith('[')) {
    const closing = host.indexOf(']');
    if (closing < 0) return null;
    const hostname = normalizeHostname(host.slice(0, closing + 1));
    const port = host.slice(closing + 1);
    // Keep the stock local-host contract: a Host port is syntactically one to five digits. Port-range validation belongs to listener configuration, not host identity.
    if (!hostname || (port && !/^:\d{1,5}$/.test(port))) return null;
    return hostname;
  }
  const colon = host.lastIndexOf(':');
  if (colon > -1) {
    const maybePort = host.slice(colon + 1);
    if (!/^\d{1,5}$/.test(maybePort)) return null;
    host = host.slice(0, colon);
  }
  return normalizeHostname(host);
}

/** True only for the addresses that are local without an operator allow-list. */
export function isLoopbackHost(host: string | null | undefined): boolean {
  return typeof host === 'string' && LOOPBACK_HOSTS.has(hostnameOfHeader(host) ?? '');
}

/** True when the complete Host header names an explicitly configured public host. */
export function isAllowedHost(host: string | null | undefined): boolean {
  return typeof host === 'string' && configuredAllowedHosts.includes(hostnameOfHeader(host) ?? '');
}

/** True for loopback or a validated operator-allowed host. */
export function isTrustedHost(host: string | null | undefined): boolean {
  return isLoopbackHost(host) || isAllowedHost(host);
}

/** True for loopback only; public allow-list entries do not become local. */
export function isLocalHost(host: string | null | undefined): boolean {
  return isLoopbackHost(host);
}

/** True for a request with no Origin or an origin whose host is loopback/allowed. */
export function isLocalOrigin(origin: string | null | undefined): boolean {
  if (origin === undefined || origin === null || origin === '') return true;
  try {
    const url = new URL(origin);
    return (url.protocol === 'http:' || url.protocol === 'https:') && isTrustedHost(url.host);
  } catch {
    return false;
  }
}
