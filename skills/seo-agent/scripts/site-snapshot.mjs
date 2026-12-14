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
 */
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { publicGet } from './public-fetch.mjs';

const MAX_SITEMAPS = 50;
const UA = 'Mozilla/5.0 (compatible; seo-snapshot/1.0)';

async function get(url) {
  const t0 = Date.now();
  try {
    const r = await publicGet(url, { headers: { 'user-agent': UA, 'accept-language': 'en,ar;q=0.8' } });
    return { ...r, ms: Date.now() - t0 };
  } catch (e) { return { status: 0, error: String(e.message || e), ms: Date.now() - t0, text: '' }; }
}

const ENTITIES = { amp: '&', quot: '"', apos: "'", lt: '<', gt: '>', nbsp: ' ' };
const decode = (s) => s.replace(/&(?:#(\d+)|#x([\da-f]+)|(amp|quot|apos|lt|gt|nbsp));/gi, (whole, dec, hex, name) => {
  const code = dec ? Number(dec) : hex ? parseInt(hex, 16) : 0;
  return name ? ENTITIES[name.toLowerCase()] : code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : whole;
});
const strip = (s) => decode(s.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
/** An attribute's value. It ends at the quote it began with: content="Riyadh's gardens" holds an apostrophe. */
const attr = (tag, name) => { const m = new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s"'>]+))`, 'i').exec(tag); return m ? decode(m[1] ?? m[2] ?? m[3]) : null; };
const metas = (html) => [...html.matchAll(/<meta\b[^>]*>/gi)].map(m => m[0]);
const metaBy = (html, key, val) => { const t = metas(html).find(t => (attr(t, key) || '').toLowerCase() === val); return t ? attr(t, 'content') : null; };

export function analyse(url, res) {
  const html = res.text;
  const origin = new URL(res.finalUrl || url).origin;
  const body = (/<body[\s\S]*<\/body>/i.exec(html) || [html])[0].replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<noscript[\s\S]*?<\/noscript>/gi, ' ');
  const heads = (n) => [...html.matchAll(new RegExp(`<h${n}\\b[^>]*>([\\s\\S]*?)<\\/h${n}>`, 'gi'))].map(m => strip(m[1])).filter(Boolean);
  const links = [...html.matchAll(/<a\b[^>]*>/gi)].map(m => attr(m[0], 'href')).filter(h => h && !h.startsWith('#')).map(h => { try { return new URL(h, res.finalUrl || url).href.split('#')[0]; } catch { return null; } }).filter(Boolean);
  const imgs = [...html.matchAll(/<img\b[^>]*>/gi)].map(m => m[0]);
  const ld = [...html.matchAll(/<script[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)].flatMap(m => {
    try { const j = JSON.parse(m[1]); const all = [].concat(j['@graph'] || j); return all.map(x => [].concat(x['@type'] || '?').join('/')); } catch { return ['(invalid JSON-LD)']; }
  });
  const links_ = [...html.matchAll(/<link\b[^>]*>/gi)].map(m => m[0]);
  const htmlTag = (/<html\b[^>]*>/i.exec(html) || [''])[0];
  const text = strip(body);
  return {
    url, finalUrl: res.finalUrl, status: res.status, ms: res.ms, error: res.error,
    lang: attr(htmlTag, 'lang'), dir: attr(htmlTag, 'dir'),
    title: strip((/<title[^>]*>([\s\S]*?)<\/title>/i.exec(html) || ['', ''])[1]),
    description: metaBy(html, 'name', 'description'),
    robots: metaBy(html, 'name', 'robots'),
    canonical: attr(links_.find(l => /rel\s*=\s*["']canonical/i.test(l)) || '', 'href'),
    hreflang: links_.filter(l => /hreflang/i.test(l)).map(l => `${attr(l, 'hreflang')} ${attr(l, 'href')}`),
    og: { title: metaBy(html, 'property', 'og:title'), description: metaBy(html, 'property', 'og:description'), image: metaBy(html, 'property', 'og:image') },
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
    console.log(`\n${r.url}  [${r.status}${r.error ? ' ' + r.error : ''}, ${r.ms} ms, lang=${r.lang || '—'} dir=${r.dir || '—'}]`);
    console.log(`  title (${(r.title || '').length}): ${cut(r.title, 90)}`);
    console.log(`  description (${(r.description || '').length}): ${cut(r.description, 110)}`);
    console.log(`  h1: ${cut(r.h1.join(' | '), 100)}   h2: ${r.h2.length}   words: ${r.words}${r.jsOnly ? '  (little text without JavaScript)' : ''}`);
    console.log(`  schema: ${r.schema.join(', ') || '—'}   hreflang: ${r.hreflang.length}   canonical: ${r.canonical ? 'yes' : 'no'}   og:image: ${r.og.image ? 'yes' : 'no'}`);
    console.log(`  images: ${r.images} (${r.imagesNoAlt} without alt)   links: ${r.internalLinks} internal / ${r.externalLinks} external`);
  }
  const out = opt('--out');
  if (out) { mkdirSync(dirname(resolve(out)), { recursive: true }); writeFileSync(out, JSON.stringify(results, null, 2)); console.log(`\nFull data: ${resolve(out)}`); }
}
if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) await main();
