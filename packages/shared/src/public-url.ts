import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';

/** Addresses that belong to this machine or a private network, never to a public site. */
export function isPrivateAddress(address: string): boolean {
  const version = isIP(address);
  if (version === 4) {
    const [a, b] = address.split('.').map(Number) as [number, number];
    return (
      a === 0 || a === 10 || a === 127 || a >= 224 ||
      (a === 100 && b >= 64 && b <= 127) || // carrier-grade NAT
      (a === 169 && b === 254) || // link-local, where cloud metadata services live
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 198 && (b === 18 || b === 19))
    );
  }
  if (version === 6) {
    const lower = address.toLowerCase();
    const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(lower);
    if (mapped) return isPrivateAddress(mapped[1]!);
    return lower === '::' || lower === '::1' || lower.startsWith('fc') || lower.startsWith('fd') || lower.startsWith('fe8') || lower.startsWith('fe9') || lower.startsWith('fea') || lower.startsWith('feb') || lower.startsWith('::ffff:');
  }
  return true;
}

/** Name suffixes that resolve only inside a private network: mDNS, search domains, a tailnet. */
const PRIVATE_NAME_SUFFIXES = ['.localhost', '.local', '.internal', '.home.arpa', '.ts.net'];

/**
 * Whether a host can be reached from the internet. Synchronous on purpose: configuration is
 * validated before any listener, resolver or worker is started, and a name whose classification
 * needed DNS could not be trusted to relax a transport requirement. Private networks that are
 * already encrypted underneath (a tailnet, a LAN, WireGuard) answer false here, which is what
 * lets plain http stay usable on them.
 */
export function isPrivateHost(host: string): boolean {
  const bare = host.trim().replace(/^\[|\]$/g, '').toLowerCase();
  if (!bare) return false;
  if (isIP(bare)) return isPrivateAddress(bare);
  if (bare === 'localhost') return true;
  if (PRIVATE_NAME_SUFFIXES.some((suffix) => bare.endsWith(suffix))) return true;
  // A single-label name is resolved by search domain on the local network, never by the public DNS.
  return !bare.includes('.');
}

/**
 * Whether a worker may open this address: http or https, on the usual ports,
 * with a host name that resolves only to public addresses. A first line of
 * defence; the workers' network should also deny private ranges, because a
 * host name can resolve differently the second time it is asked.
 */
export async function isPublicUrl(raw: string): Promise<boolean> {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return false;
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return false;
  if (url.username || url.password) return false;
  if (url.port && url.port !== '80' && url.port !== '443') return false;
  const host = url.hostname.replace(/^\[|\]$/g, '');
  if (isIP(host)) return !isPrivateAddress(host);
  if (!host.includes('.') || host.endsWith('.local') || host.endsWith('.internal') || host.endsWith('.localhost')) return false;
  try {
    const addresses = await lookup(host, { all: true });
    return addresses.length > 0 && addresses.every((entry) => !isPrivateAddress(entry.address));
  } catch {
    return false;
  }
}
