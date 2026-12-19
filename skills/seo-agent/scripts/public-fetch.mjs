/**
 * Read a page from the public web and nowhere else.
 *
 * The addresses site-snapshot.mjs opens come from other people's sites (redirects, robots.txt, sitemaps), so any of them
 * could point at this computer, the local network or a cloud metadata service. Every hop must be plain http(s) on the
 * usual ports, and the connection goes to the very address that was checked, so a name that answers differently the
 * second time cannot slip past. Which addresses are private is decided in pipeline/net-guard.mjs, as for every browser.
 */
import { lookup as dnsLookup } from 'node:dns';
import http from 'node:http';
import https from 'node:https';
import { isIP } from 'node:net';
import zlib from 'node:zlib';
import { isPrivateAddress } from '../../../pipeline/net-guard.mjs';

const MAX_REDIRECTS = 5;
const MAX_BYTES = 10 * 1024 * 1024;
const TIMEOUT_MS = 20000;

/** Whether an IP address belongs to the public internet. Anything that is not an IP address does not. */
export const isPublicAddress = (address) => !isPrivateAddress(address);

const refuse = (host) => Error(`refused: ${host} is not a public address`);

/** Why this address may not be opened, or null. Names are checked again when they resolve (below). */
function problemWith(url, { isPublic, ports }) {
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return Error(`refused: ${url.protocol} is not http or https`);
  if (url.username || url.password) return Error('refused: the address carries a login');
  if (url.port && !ports.includes(url.port)) return Error(`refused: port ${url.port} is not a web port`);
  const host = url.hostname.replace(/^\[|\]$/g, '');
  return isIP(host) && !isPublic(host) ? refuse(host) : null;
}

/** One request, no redirect followed. The body is read only up to maxBytes, counted after decompression. */
function request(url, rules) {
  const { isPublic, resolve, maxBytes, headers, signal } = rules;
  return new Promise((done, fail) => {
    const problem = problemWith(url, rules);
    if (problem) return fail(problem);
    // The socket connects to what this returns, so the address checked is the address used.
    const lookup = (host, options, callback) => resolve(host, { ...options, all: true }, (error, addresses) => {
      if (error) return callback(error);
      if (!addresses.length || !addresses.every((a) => isPublic(a.address))) return callback(refuse(host));
      return options.all ? callback(null, addresses) : callback(null, addresses[0].address, addresses[0].family);
    });
    const lib = url.protocol === 'https:' ? https : http;
    // An agent of our own: the shared one may be set to go through a proxy, which would resolve the name itself.
    const req = lib.request(url, { agent: new lib.Agent(), lookup, signal, headers: { ...headers, 'accept-encoding': 'gzip, br' } }, (res) => {
      const stop = (error) => { req.destroy(); fail(error); };
      res.on('error', stop);
      const location = res.headers.location;
      if ([301, 302, 303, 307, 308].includes(res.statusCode) && location) { done({ location }); return req.destroy(); }
      const unpack = { gzip: zlib.createGunzip, br: zlib.createBrotliDecompress }[(res.headers['content-encoding'] || '').toLowerCase()];
      const body = unpack ? res.pipe(unpack()) : res;
      const chunks = []; let size = 0;
      body.on('error', stop);
      body.on('data', (chunk) => {
        size += chunk.length;
        if (size > maxBytes) { body.destroy(); return stop(Error(`refused: larger than ${maxBytes} bytes`)); }
        chunks.push(chunk);
      });
      body.on('end', () => done({ status: res.statusCode, type: res.headers['content-type'] || '', text: new TextDecoder().decode(Buffer.concat(chunks)) }));
    });
    req.on('error', fail);
    req.end();
  });
}

/**
 * GET a public page: { status, finalUrl, type, text }. Throws when any hop is not public, after too many redirects, past
 * the size limit, or when the whole thing takes too long. `allow(url)` is one more rule for every hop, the first
 * included: a caller reading one site's sitemaps uses it to stay on that site. The options other than headers and
 * allow are there for the tests.
 */
export async function publicGet(address, { headers = {}, allow = () => true, isPublic = isPublicAddress, resolve = dnsLookup, ports = ['80', '443'], maxBytes = MAX_BYTES, timeout = TIMEOUT_MS } = {}) {
  const signal = AbortSignal.timeout(timeout);
  let url = new URL(address);
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    if (!allow(url)) throw Error(`refused: ${url.hostname} is another site`);
    const { location, ...page } = await request(url, { headers, isPublic, resolve, ports, maxBytes, signal });
    if (!location) return { ...page, finalUrl: url.href };
    url = new URL(location, url);
  }
  throw Error(`refused: more than ${MAX_REDIRECTS} redirects`);
}
