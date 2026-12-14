/**
 * On a person's own computer there are no accounts, so the address a request names is part of what keeps the
 * service theirs. A page on any website can point a name of its own at 127.0.0.1 (DNS rebinding) and the browser
 * then treats this service as part of that site: the page could read every answer. The browser still sends the name
 * it used in `Host`, so a request that names anything but this computer is refused.
 */
const LOCAL_HOST = /^(localhost|127\.0\.0\.1|\[::1\])(:\d{1,5})?$/i;

/**
 * Hosts the operator has exposed beyond this computer, as a comma-separated list in
 * CONTENTSKILLS_ALLOWED_HOSTS. Empty by default, so the local-only guarantee above is
 * unchanged unless the operator opts in. A port on an entry is dropped, like the port
 * on a `Host` header.
 */
const EXTRA_HOSTS = String(process.env.CONTENTSKILLS_ALLOWED_HOSTS ?? '')
  .split(',')
  .map((entry) => entry.trim().replace(/:\d{1,5}$/, '').toLowerCase())
  .filter(Boolean);

/** True when a `Host` header names this computer, or a host the operator has allowed. */
export function isLocalHost(host: string | null | undefined): boolean {
  if (typeof host !== 'string') return false;
  if (LOCAL_HOST.test(host)) return true;
  const bare = host.replace(/:\d{1,5}$/, '').toLowerCase();
  return EXTRA_HOSTS.includes(bare);
}

/**
 * True when a request has no `Origin` (it is not from a web page: an agent, a command) or its `Origin` is a page
 * served from this computer. A page elsewhere, and a sandboxed frame (`null`), are not.
 */
export function isLocalOrigin(origin: string | null | undefined): boolean {
  if (origin === undefined || origin === null || origin === '') return true;
  try {
    const url = new URL(origin);
    return (url.protocol === 'http:' || url.protocol === 'https:') && isLocalHost(url.host);
  } catch {
    return false;
  }
}
