#!/usr/bin/env node
/**
 * SEO snapshot of web pages: what each page tells search engines, side by side.
 *
 *   node skills/seo-agent/scripts/site-snapshot.mjs <url> [url …] [--sitemap] [--max 25] [--out file.json]
 *
 * --sitemap  also reads <origin>/sitemap.xml (and nested sitemaps, up to 50 files) and snapshots up to --max pages of
 *            that site (200 at most). Pages a sitemap lists on someone else's site are left out.
 * Only public http(s) addresses are opened, redirects included (public-fetch.mjs).
 * Prints a short table and writes the full JSON (title, meta description, headings, canonical, hreflang, lang/dir,
 * JSON-LD types, Open Graph, word count, images without alt, internal/external links, robots meta, status).
 *
 * The pages are someone else's writing. One is read once from end to end however it is built, and only its first
 * 2 MB; what is printed and written carries no control characters, so a page cannot act on the terminal it is shown in.
 */
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { publicGet } from './public-fetch.mjs';

const MAX_SITEMAPS = 50;
const MAX_HTML = 2 * 1024 * 1024;
const UA = 'Mozilla/5.0 (compatible; seo-snapshot/1.0)';

async function get(url) {
  const t0 = Date.now();
  try {
    const r = await publicGet(url, { headers: { 'user-agent': UA, 'accept-language': 'en,ar;q=0.8' } });
    return { ...r, ms: Date.now() - t0 };
  } catch (e) { return { status: 0, error: clean(String(e.message || e)), ms: Date.now() - t0, text: '' }; }
}

/** Characters that act on a terminal or turn a line around instead of being read: the C0 and C1 controls, DEL, and the bidi embeddings, overrides and isolates. */
const UNPRINTABLE = /[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g;
/** Text from someone else's page, fit to print and to write. A tab or a line break becomes a space, so no part of it starts a line of its own. */
const clean = (s) => s.replace(/[\t\n\v\f\r\u0085\u2028\u2029]+/g, ' ').replace(UNPRINTABLE, '');

const ENTITIES = { amp: '&', quot: '"', apos: "'", lt: '<', gt: '>', nbsp: ' ' };
/** Entities become their characters, and only then is the text cleaned: "&#27;" is an escape character too. */
const decode = (s) => clean(s.replace(/&(?:#(\d+)|#x([\da-f]+)|(amp|quot|apos|lt|gt|nbsp));/gi, (whole, dec, hex, name) => {
  const code = dec ? Number(dec) : hex ? parseInt(hex, 16) : 0;
  return name ? ENTITIES[name.toLowerCase()] : code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : whole;
}));
// Every tag pattern here stops at the next "<" as well as at ">": a page of "<meta <meta <meta …" is then read once, not
// once for each tag it opens.
const strip = (s) => decode(s.replace(/<[^<>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
/** An attribute's value. It ends at the quote it began with: content="Riyadh's gardens" holds an apostrophe. */
const attr = (tag, name) => { const m = new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s"'>]+))`, 'i').exec(tag); return m ? decode(m[1] ?? m[2] ?? m[3]) : null; };
/** Every opening tag of this name. */
const tags = (html, name) => html.match(new RegExp(`<${name}\\b[^<>]*>`, 'gi')) ?? [];
/** The page with its ASCII letters in lower case, to find a tag however it is written. Only those: toLowerCase() turns "İ" into two characters, and every place found in this copy must be the same place in the page. */
const lowerAscii = (s) => s.replace(/[A-Z]+/g, (run) => run.toLowerCase());

/**
 * Each <name>…</name>: its opening tag and what it holds. The closing tag is looked up from where the opening one ends,
 * and when there is none the search is over, because nothing further on can be closed either.
 */
function* elements(html, lower, name) {
  const open = new RegExp(`<${name}\\b[^<>]*>`, 'gi'), close = `</${name}>`;
  for (let m; (m = open.exec(html));) {
    const end = lower.indexOf(close, open.lastIndex);
    if (end < 0) return;
    yield { tag: m[0], inner: html.slice(open.lastIndex, end) };
    open.lastIndex = end + close.length;
  }
}

/** The text a reader sees: the <body>, without scripts, styles and noscript. One that is never closed is left in, as text. */
function visibleText(html, lower) {
  const from = lower.indexOf('<body'), to = from < 0 ? -1 : lower.lastIndexOf('</body>');
  const [body, low] = to > from ? [html.slice(from, to + 7), lower.slice(from, to + 7)] : [html, lower];
  const kept = [], unclosed = new Set(), hidden = /<(script|style|noscript)/gi;
  let at = 0;
  for (let m; (m = hidden.exec(body));) {
    const name = m[1].toLowerCase(), close = `</${name}>`;
    if (unclosed.has(name)) continue;
    const end = low.indexOf(close, m.index);
    if (end < 0) { unclosed.add(name); continue; }
    kept.push(body.slice(at, m.index));
    at = hidden.lastIndex = end + close.length;
  }
  return strip([...kept, body.slice(at)].join(' '));
}

export function analyse(url, res) {
  const whole = res.text ?? '', html = whole.length > MAX_HTML ? whole.slice(0, MAX_HTML) : whole, lower = lowerAscii(html);
  const base = res.finalUrl || url, origin = new URL(base).origin;
  const heads = (n) => [...elements(html, lower, `h${n}`)].map(e => strip(e.inner)).filter(Boolean);
  const links = tags(html, 'a').map(t => attr(t, 'href')).filter(h => h && !h.startsWith('#')).map(h => { try { return new URL(h, base).href.split('#')[0]; } catch { return null; } }).filter(Boolean);
  const imgs = tags(html, 'img');
  const ld = [...elements(html, lower, 'script')].filter(e => /application\/ld\+json/i.test(e.tag)).flatMap(e => {
    try { const j = JSON.parse(e.inner); const all = [].concat(j['@graph'] || j); return all.map(x => clean([].concat(x['@type'] || '?').join('/'))); } catch { return ['(invalid JSON-LD)']; }
  });
  const links_ = tags(html, 'link');
  const htmlTag = tags(html, 'html')[0] ?? '';
  // The first <meta> of each name wins, as a browser reads them.
  const meta = { name: new Map(), property: new Map() };
  for (const tag of tags(html, 'meta')) for (const key of ['name', 'property']) {
    const called = attr(tag, key)?.toLowerCase();
    if (called && !meta[key].has(called)) meta[key].set(called, attr(tag, 'content'));
  }
  const metaBy = (key, called) => meta[key].get(called) ?? null;
  const [title] = elements(html, lower, 'title');
  const text = visibleText(html, lower);
  return {
    url, finalUrl: res.finalUrl, status: res.status, ms: res.ms, error: res.error,
    ...(whole.length > MAX_HTML ? { truncated: true } : {}),
    lang: attr(htmlTag, 'lang'), dir: attr(htmlTag, 'dir'),
    title: strip(title?.inner ?? ''),
    description: metaBy('name', 'description'),
    robots: metaBy('name', 'robots'),
    canonical: attr(links_.find(l => /rel\s*=\s*["']canonical/i.test(l)) || '', 'href'),
    hreflang: links_.filter(l => /hreflang/i.test(l)).map(l => `${attr(l, 'hreflang')} ${attr(l, 'href')}`),
    og: { title: metaBy('property', 'og:title'), description: metaBy('property', 'og:description'), image: metaBy('property', 'og:image') },
    h1: heads(1), h2: heads(2).slice(0, 20), h3: heads(3).slice(0, 20),
    schema: ld,
    words: text ? text.split(' ').length : 0,
    images: imgs.length, imagesNoAlt: imgs.filter(t => !(attr(t, 'alt') || '').trim()).length,
    internalLinks: new Set(links.filter(l => l.startsWith(origin))).size,
    externalLinks: new Set(links.filter(l => !l.startsWith(origin))).size,
    jsOnly: text.split(' ').length < 50 && /<script/i.test(html),
  };
}

/** The same site: the same host, with or without www, or one a subdomain of the other. */
const bare = (u) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return null; } };
const sameSite = (a, b) => { const [x, y] = [bare(a), bare(b)]; return !!x && !!y && (x === y || x.endsWith('.' + y) || y.endsWith('.' + x)); };

async function sitemapUrls(origin, max) {
  const seen = new Set(); const pages = []; const queue = [origin + '/sitemap.xml', origin + '/sitemap_index.xml'];
  const robots = await get(origin + '/robots.txt');
  for (const m of robots.text.matchAll(/^sitemap:\s*(\S+)/gim)) queue.unshift(m[1]);
  while (queue.length && pages.length < max && seen.size < MAX_SITEMAPS) {
    const sm = queue.shift(); if (seen.has(sm)) continue; seen.add(sm);
    const r = await get(sm); if (r.status !== 200) continue;
    for (const m of r.text.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/gi)) {
      const u = m[1].replace(/&amp;/g, '&');
      if (/\.xml(\?|$)/i.test(u)) queue.push(u); else if (pages.length < max && sameSite(u, origin) && !pages.includes(u)) pages.push(u);
    }
  }
  return pages;
}

async function main() {
  const args = process.argv.slice(2);
  const flag = (n) => args.includes(n);
  const opt = (n, d) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : d; };
  const urls = args.filter((a, i) => !a.startsWith('--') && !['--max', '--out'].includes(args[i - 1]))
    .map(u => new URL(/^https?:\/\//.test(u) ? u : 'https://' + u).href);
  if (!urls.length) { console.error('Usage: site-snapshot.mjs <url> [url …] [--sitemap] [--max 25] [--out file.json]'); process.exit(1); }
  const max = Number(opt('--max', 25));
  if (!Number.isInteger(max) || max < 1 || max > 200) { console.error('--max must be a whole number from 1 to 200'); process.exit(1); }

  const results = [];
  for (const url of urls) {
    const targets = [url];
    if (flag('--sitemap')) for (const u of await sitemapUrls(new URL(url).origin, max)) if (!targets.includes(u)) targets.push(u);
    for (const t of targets.slice(0, flag('--sitemap') ? max : 1)) results.push(analyse(t, await get(t)));
  }

  const cut = (s, n) => (s || '—').length > n ? s.slice(0, n - 1) + '…' : (s || '—');
  for (const r of results) {
    console.log(`\n${r.url}  [${r.status}${r.error ? ' ' + r.error : ''}, ${r.ms} ms, lang=${cut(r.lang, 20)} dir=${cut(r.dir, 10)}]`);
    console.log(`  title (${(r.title || '').length}): ${cut(r.title, 90)}`);
    console.log(`  description (${(r.description || '').length}): ${cut(r.description, 110)}`);
    console.log(`  h1: ${cut(r.h1.join(' | '), 100)}   h2: ${r.h2.length}   words: ${r.words}${r.jsOnly ? '  (little text without JavaScript)' : ''}${r.truncated ? '  (only the first 2 MB of the page were read)' : ''}`);
    console.log(`  schema: ${cut(r.schema.join(', '), 120)}   hreflang: ${r.hreflang.length}   canonical: ${r.canonical ? 'yes' : 'no'}   og:image: ${r.og.image ? 'yes' : 'no'}`);
    console.log(`  images: ${r.images} (${r.imagesNoAlt} without alt)   links: ${r.internalLinks} internal / ${r.externalLinks} external`);
  }
  const out = opt('--out');
  if (out) { mkdirSync(dirname(resolve(out)), { recursive: true }); writeFileSync(out, JSON.stringify(results, null, 2)); console.log(`\nFull data: ${resolve(out)}`); }
}
if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) await main();
