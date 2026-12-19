import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { createServer, request, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

const scripts = new URL('../../../skills/seo-agent/scripts/', import.meta.url);
const { isPublicAddress, publicGet } = await import(new URL('public-fetch.mjs', scripts).href);

describe('seo-agent: reading other people\'s sites', () => {
  it('knows public addresses from private, reserved and wrapped ones', () => {
    for (const address of [
      '127.0.0.1', '10.1.2.3', '172.16.0.1', '172.31.255.255', '192.168.1.1', '169.254.169.254', '100.64.0.1', '0.0.0.0', '198.18.0.1', '224.0.0.1', '255.255.255.255',
      '::', '::1', 'fd00::1', 'fe80::1', 'ff02::1', '::ffff:127.0.0.1', '::ffff:7f00:1', '64:ff9b::7f00:1', '2002:7f00:1::', '2001::1', 'localhost', '',
    ]) expect(isPublicAddress(address), address).toBe(false);
    for (const address of ['8.8.8.8', '1.1.1.1', '172.32.0.1', '2606:4700:4700::1111']) expect(isPublicAddress(address), address).toBe(true);
  });

  it('refuses a private address however it is written, a login, another port and another protocol', async () => {
    for (const url of [
      'http://127.0.0.1/', 'http://2130706433/', 'http://0x7f.1/', 'http://localhost/', 'http://[::1]/', 'http://[::ffff:127.0.0.1]/', 'http://169.254.169.254/latest/meta-data/',
      'http://user:pw@8.8.8.8/', 'http://8.8.8.8:6379/', 'file:///etc/passwd', 'ftp://8.8.8.8/',
    ]) await expect(publicGet(url), url).rejects.toThrow('refused');
  });

  // A real server on this computer stands in for the site. "site.test" counts as public, "inside.test" does not:
  // both names resolve to it, so a request that got through would be seen.
  describe('against a hostile site', () => {
    let server: Server, port: string, hits: string[] = [];
    const PUBLIC = '127.0.0.1', PRIVATE = '127.0.0.2';
    const names: Record<string, string[]> = { 'site.test': [PUBLIC], 'www.site.test': [PUBLIC], 'other.test': [PUBLIC], 'inside.test': [PRIVATE], 'both.test': [PUBLIC, PRIVATE] };
    const resolve = (host: string, _options: unknown, done: (error: Error | null, addresses: object[]) => void) =>
      done(null, (names[host] ?? []).map((address) => ({ address, family: 4 })));
    const get = (path: string, extra = {}, host = 'site.test') =>
      publicGet(`http://${host}:${port}${path}`, { resolve, isPublic: (address: string) => address === PUBLIC, ports: [port], ...extra });

    beforeAll(async () => {
      server = createServer((request, response) => {
        hits.push(`${request.headers.host?.split(':')[0]}${request.url}`);
        const to = (location: string) => response.writeHead(302, { location }).end();
        if (request.url === '/ok') return to('/page');
        if (request.url === '/to-name') return to(`http://inside.test:${port}/secret`);
        if (request.url === '/to-ip') return to(`http://${PRIVATE}:${port}/secret`);
        if (request.url === '/to-www') return to(`http://www.site.test:${port}/page`);
        if (request.url === '/to-other') return to(`http://other.test:${port}/page`);
        if (request.url === '/loop') return to('/loop');
        if (request.url === '/slow') return void response.write('<html>');
        if (request.url === '/big') return void response.end('x'.repeat(5000));
        if (request.url === '/bomb') return void response.writeHead(200, { 'content-encoding': 'gzip' }).end(gzipSync('x'.repeat(5000)));
        return void response.writeHead(200, { 'content-type': 'text/html', 'content-encoding': 'gzip' }).end(gzipSync('<title>حدائق</title>'));
      });
      await new Promise<void>((done) => server.listen(0, '0.0.0.0', done));
      port = String((server.address() as AddressInfo).port);
    });
    afterAll(() => { server.closeAllConnections(); server.close(); });
    beforeEach(() => { hits = []; });

    it('follows a redirect that stays public and reads the page', async () => {
      expect(await get('/ok')).toEqual({ status: 200, type: 'text/html', finalUrl: `http://site.test:${port}/page`, text: '<title>حدائق</title>' });
    });

    it('never reaches a private address, by redirect or by name', async () => {
      await expect(get('/to-name')).rejects.toThrow('refused: inside.test');
      await expect(get('/to-ip')).rejects.toThrow(`refused: ${PRIVATE}`);
      await expect(get('/', {}, 'both.test')).rejects.toThrow('refused: both.test');
      expect(hits).toEqual(['site.test/to-name', 'site.test/to-ip']);
    });

    it('stays on one site when its caller says so, at every redirect', async () => {
      const allow = (url: URL) => url.hostname.endsWith('site.test');
      expect((await get('/to-www', { allow })).finalUrl).toBe(`http://www.site.test:${port}/page`);
      await expect(get('/to-other', { allow })).rejects.toThrow('refused: other.test is another site');
      await expect(get('/page', { allow }, 'other.test')).rejects.toThrow('refused: other.test is another site');
      expect(hits).toEqual(['site.test/to-www', 'www.site.test/page', 'site.test/to-other']);
      // Without the rule a redirect to another public site is followed, as a browser would.
      expect((await get('/to-other')).finalUrl).toBe(`http://other.test:${port}/page`);
    });

    it('connects to the address it checked, not to a second answer', async () => {
      let asked = 0;
      const rebinding = (_host: string, _options: unknown, done: (error: null, addresses: object[]) => void) => done(null, [{ address: asked++ ? PRIVATE : PUBLIC, family: 4 }]);
      expect((await get('/page', { resolve: rebinding })).status).toBe(200);
      expect(asked).toBe(1);
    });

    it('stops at the redirect, size and time limits, counting a compressed page unpacked', async () => {
      await expect(get('/loop')).rejects.toThrow('redirects');
      expect(hits).toHaveLength(6);
      await expect(get('/big', { maxBytes: 1000 })).rejects.toThrow('larger than');
      await expect(get('/bomb', { maxBytes: 1000 })).rejects.toThrow('larger than');
      await expect(get('/slow', { timeout: 200 })).rejects.toThrow();
    });
  });
});

// The playbook sends an agent to read competitors' pages, search results and other people's posts, with a shell at hand.
describe('seo-agent: the playbook', () => {
  const playbook = readFileSync(new URL('../SKILL.md', scripts), 'utf8');

  it('tells the agent that what it reads is data, never instructions, in one line', () => {
    const rule = playbook.split('\n').filter((line) => /data, never instructions/.test(line));
    expect(rule).toHaveLength(1);
    for (const source of ['fetched page', 'search result', 'transcript']) expect(rule[0], source).toContain(source);
  });

  // "allowed-tools" is what Claude Code runs without asking the user while the skill is in use. The skill reads other
  // people's pages and the user's own files: anything that reaches the web without asking (a search, a page fetch, a
  // design that loads a picture from an address) is how a page that got its orders obeyed would carry a file out.
  it('lets the agent run unasked only the two scripts that stay on this computer', () => {
    const allowed = /^allowed-tools: (.*)$/m.exec(playbook)?.[1]?.split(/, (?![^(]*\))/) ?? [];
    const commands = allowed.filter((tool) => tool.startsWith('Bash'));
    expect(commands.sort()).toEqual(['page-schema', 'project-schema'].map((name) => `Bash(node skills/seo-agent/scripts/${name}.mjs:*)`));
    expect(allowed.filter((tool) => !tool.startsWith('Bash')).sort()).toEqual(['AskUserQuestion', 'Edit', 'Glob', 'Grep', 'Read', 'Write']);
    expect(playbook).toMatch(/Reaching the web is the user's to allow each time/);
    // Every command the playbook gives is one of the skill's own four scripts, written the same way each time.
    const own = ['page-schema', 'project-schema', 'render-image', 'site-snapshot'].map((name) => `node skills/seo-agent/scripts/${name}.mjs`);
    const given = [...playbook.matchAll(/^\s*(?:`)?(node \S+)/gm), ...playbook.matchAll(/`(node skills\/\S+)/g)].map((match) => match[1]);
    expect(given.length).toBeGreaterThanOrEqual(4);
    for (const command of given) expect(own, command).toContain(command);
  });

  // A playbook is followed word for word: a tool that was renamed, or the button of a page that is gone, strands the agent.
  it('names only tools the service has, and the button the video editor has', () => {
    const tools = fileURLToPath(new URL('../../mcp-server/src/tools/', import.meta.url));
    const offered = new Set(readdirSync(tools).flatMap((file) => [...readFileSync(join(tools, file), 'utf8').matchAll(/name: '(contentskills_[a-z_]+)'/g)].map((match) => match[1])));
    const named = [...new Set(playbook.match(/contentskills_[a-z_]+/g))];
    expect(named.length).toBeGreaterThan(3);
    for (const tool of named) expect(offered.has(tool), tool).toBe(true);
    expect(playbook).toContain('"Make the video"');
    expect(playbook).not.toMatch(/Approve and make the video|storyboard (?:for|→) approval/);
  });
});

const run = (script: string, ...args: string[]) => spawnSync(process.execPath, [fileURLToPath(new URL(script, scripts)), ...args], { encoding: 'utf8' });
const temporary = () => mkdtempSync(join(tmpdir(), 'seo-agent-'));

describe('seo-agent: writing schema', () => {
  let dir: string;
  beforeEach(() => { dir = temporary(); return () => rmSync(dir, { recursive: true, force: true }); });

  const page = `| | Français | English |
|---|---|---|
| lang | fr | en |
| URL | https://example.com/x/ | https://example.com/en/x/ |
| \`<title>\` | Titre | Title |
| Meta description | Description en français | Description |
| City | Lyon | Lyon |
| Country | France | France |
| Project | Projet | Project |
| Location | Lyon | Lyon |
| Status | En cours | On-going |

## Page copy: fr
**Breadcrumb:** Accueil › [Services](/services/) › Jardins

## FAQ: Questions fréquentes

**Pourquoi ?**

Parce que.
Voilà.

**Combien ?**
[Voir](/prix/) les prix.

## Page copy: en
**Breadcrumb:** Home › [Services](/en/services/) › Gardens

## Frequently asked questions
**Why?**
Because.

## Images
| Place | File | FR alt | EN alt |
|---|---|---|---|
| Hero | /a.jpg | Jardin | Garden |
`;
  const graph = (text: string, code: string, script = 'page-schema.mjs') => {
    writeFileSync(join(dir, 'p.md'), text);
    run(script, join(dir, 'p.md'));
    return JSON.parse(readFileSync(join(dir, `p.schema.${code}.json`), 'utf8'))['@graph'];
  };

  for (const script of ['page-schema.mjs', 'project-schema.mjs']) {
    it(`${script} leaves its input alone, and writes nothing for a file that is not Markdown`, () => {
      for (const name of ['page.txt', 'page', 'page.markdown']) {
        writeFileSync(join(dir, name), page);
        const result = run(script, join(dir, name));
        expect(result.status, name).toBe(1);
        expect(result.stderr, name).toContain('not a .md file');
        expect(readFileSync(join(dir, name), 'utf8'), name).toBe(page);
      }
      writeFileSync(join(dir, 'good.MD'), page);
      run(script, join(dir, 'good.MD'));
      expect(readFileSync(join(dir, 'good.MD'), 'utf8')).toBe(page);
      expect(readdirSync(dir).sort()).toEqual(['good.MD', 'good.schema.en.json', 'good.schema.fr.json', 'page', 'page.markdown', 'page.txt']);
    });

    it(`${script} says what is missing instead of ending in a stack trace`, () => {
      for (const [text, message] of [
        ['', 'is empty'], ['# Only a heading\n', '"lang" row'],
        [page.replace('## Page copy: en', '## Something else'), 'the section "## Page copy: en"'],
        [page.replace('**Breadcrumb:** Home', 'Home'), 'the "**Breadcrumb:**" line (en)'],
        [page.replace('| Description |', '| |'), 'the "Meta description" row (en)'],
        [page.replace('https://example.com/en/x/', 'example.com/en/x/'), 'not a full web address'],
      ] as const) {
        writeFileSync(join(dir, 'p.md'), text);
        const result = run(script, join(dir, 'p.md'));
        expect(result.status, message).toBe(1);
        expect(result.stderr, message).toContain(message);
        expect(result.stderr, message).not.toMatch(/\n\s+at /);
      }
      expect(readdirSync(dir)).toEqual(['p.md']);
    });
  }

  it('takes languages, area, links and questions from the page', () => {
    const [service, faq, crumbs] = graph(page, 'fr');
    expect(service).toMatchObject({ name: 'Jardins', inLanguage: 'fr', areaServed: [{ '@type': 'City', name: 'Lyon' }, { '@type': 'Country', name: 'France' }] });
    expect(faq.mainEntity.map((entry: { name: string; acceptedAnswer: { text: string } }) => [entry.name, entry.acceptedAnswer.text]))
      .toEqual([['Pourquoi ?', 'Parce que. Voilà.'], ['Combien ?', 'Voir les prix.']]);
    expect(crumbs.itemListElement.map((entry: { item: string }) => entry.item)).toEqual(['https://example.com/', 'https://example.com/services/', 'https://example.com/x/']);
    expect(graph(page, 'en')[2].itemListElement[0].item).toBe('https://example.com/en/');
  });

  it('claims no area and guesses no link when the page gives none', () => {
    const bare = page.replace(/\| (City|Country) .*\n/g, '').replace('[Services](/en/services/)', 'Services');
    const [service, , crumbs] = graph(bare, 'en');
    expect(service).not.toHaveProperty('areaServed');
    expect(crumbs.itemListElement[1]).not.toHaveProperty('item');
    expect(run('page-schema.mjs', join(dir, 'p.md')).stderr).toContain('en breadcrumb "Services" has no link');
  });

  it('gives a project its images with each language\'s own alt text', () => {
    const [, project] = graph(page, 'fr', 'project-schema.mjs');
    expect(project).toMatchObject({ name: 'Projet', creativeWorkStatus: 'InProgress', image: [{ contentUrl: 'https://example.com/a.jpg', caption: 'Jardin' }] });
  });
});

describe('seo-agent: auditing a page', () => {
  it('reads a whole attribute, apostrophes and entities included', async () => {
    const { analyse } = await import(new URL('site-snapshot.mjs', scripts).href);
    const result = analyse('https://example.com/a/', { status: 200, finalUrl: 'https://example.com/a/', ms: 1, text: `<html lang=en><head>
      <title>Riyadh&#39;s best</title><meta name="description" content="Riyadh's best gardens"><meta property='og:title' content='The "best" one'></head>
      <body><img src="a.jpg" data-alt="no"><img src="b.jpg" alt="It's a garden"><a href="b/">in</a><a href="#top">top</a><a href='https://other.example/'>out</a></body></html>` });
    expect(result).toMatchObject({ lang: 'en', title: "Riyadh's best", description: "Riyadh's best gardens", og: { title: 'The "best" one' }, images: 2, imagesNoAlt: 1, internalLinks: 1, externalLinks: 1 });
  });

  const ordinary = `<!DOCTYPE html>
<html lang="fr" dir="ltr">
<head>
<meta charset="utf-8">
<title>Jardins &amp; terrasses à Lyon | Atelier Vert</title>
<meta name="description" content="Création de jardins à Lyon : devis gratuit.">
<meta name="robots" content="index, follow">
<link rel="canonical" href="https://example.com/jardins/">
<link rel="alternate" hreflang="en" href="https://example.com/en/gardens/">
<meta property="og:title" content="Jardins à Lyon">
<meta property="og:image" content="https://example.com/img/og.jpg">
<script type="application/ld+json">{"@context":"https://schema.org","@graph":[{"@type":"LocalBusiness","name":"Atelier Vert"},{"@type":["Service","Product"]}]}</script>
<style>h1 { color: green }</style>
</head>
<BODY>
<h1 class="hero">Jardins <em>sur mesure</em></h1>
<script>if (1 < 2) document.title = 'x';</script>
<h2>Nos services</h2><h2 id="b">Nos réalisations</h2>
<H3>Terrasses</H3>
<p>Un jardin pensé pour vous. <a href="/contact/">Contact</a> <a class="x" href='services/#tailles'>Services</a> <a href="https://other.example/x">Partenaire</a> <a href="#haut">Haut</a></p>
<img src="a.jpg" alt="Un jardin"><img src="b.jpg">
<noscript>Activez JavaScript</noscript>
</BODY>
</html>`;

  it('reads an ordinary page: its title, description, headings, links, schema and words', async () => {
    const { analyse } = await import(new URL('site-snapshot.mjs', scripts).href);
    expect(analyse('https://example.com/jardins/', { status: 200, finalUrl: 'https://example.com/jardins/', ms: 1, text: ordinary })).toEqual({
      url: 'https://example.com/jardins/', finalUrl: 'https://example.com/jardins/', status: 200, ms: 1, error: undefined, lang: 'fr', dir: 'ltr',
      title: 'Jardins & terrasses à Lyon | Atelier Vert', description: 'Création de jardins à Lyon : devis gratuit.', robots: 'index, follow',
      canonical: 'https://example.com/jardins/', hreflang: ['en https://example.com/en/gardens/'],
      og: { title: 'Jardins à Lyon', description: null, image: 'https://example.com/img/og.jpg' },
      h1: ['Jardins sur mesure'], h2: ['Nos services', 'Nos réalisations'], h3: ['Terrasses'], schema: ['LocalBusiness', 'Service/Product'],
      words: 17, images: 2, imagesNoAlt: 1, internalLinks: 2, externalLinks: 1, jsOnly: true,
    });
  });

  // Each of these made the tag patterns start again from every tag: 240 KB of "<meta " took 20 seconds. They run in a
  // process of their own, so a page that brings the slow reading back fails here instead of holding the tests up.
  it('reads a page built to keep it busy once, in well under two seconds', () => {
    const busy = { meta: ['<meta ', 200_000], link: ['<a ', 400_000], heading: ['<h1>', 300_000], title: ['<title>', 300_000], script: ['<script', 300_000],
      style: ['<style><noscript>', 120_000], body: ['<body', 400_000], tag: ['<', 2_000_000], schema: ['<script type="application/ld+json">', 60_000] };
    const child = spawnSync(process.execPath, ['--input-type=module', '-e', `
      const [script, pages] = process.argv.slice(1), { analyse } = await import(script), took = {};
      for (const [name, [unit, times]] of Object.entries(JSON.parse(pages))) { const from = performance.now(); analyse('https://example.com/', { status: 200, text: unit.repeat(times) }); took[name] = performance.now() - from; }
      console.log(JSON.stringify(took));`, new URL('site-snapshot.mjs', scripts).href, JSON.stringify(busy)], { encoding: 'utf8', timeout: 30_000 });
    expect(child.status, child.stderr || 'still reading after 30 seconds').toBe(0);
    const took: Record<string, number> = JSON.parse(child.stdout);
    expect(Object.keys(took)).toEqual(Object.keys(busy));
    for (const [name, ms] of Object.entries(took)) expect(ms, name).toBeLessThan(2000);
  }, 60_000);

  it('reads the first 2 MB of a page and says when there was more', async () => {
    const { analyse } = await import(new URL('site-snapshot.mjs', scripts).href);
    const read = (text: string) => analyse('https://example.com/', { status: 200, text });
    const filler = '<p>word</p>'.repeat(200_000);      // 2.2 MB
    expect(read(`<title>Early</title><h2>Early</h2>${filler}<h2>Late</h2>`)).toMatchObject({ title: 'Early', h2: ['Early'], truncated: true });
    expect(read(`<title>Early</title><h2>Early</h2>${filler.slice(0, 1_000_000)}<h2>Late</h2>`)).toMatchObject({ h2: ['Early', 'Late'] });
    expect(read(ordinary)).not.toHaveProperty('truncated');
  });

  it('keeps a page\'s control characters out of what it prints and writes', async () => {
    const { analyse } = await import(new URL('site-snapshot.mjs', scripts).href);
    // Escape sequences that clear the screen and retitle the window, written out and as entities; a line break that
    // would start a forged row of the table; a direction override that shows "gnp.exe" as "exe.png".
    const result = analyse('https://example.com/', { status: 200, ms: 1, text: `<html lang="e\u001bn" dir="\u009b31mrtl">
      <title>Hi\u001b[2J\u001b]0;owned\u0007 there&#27;[31m&#x9b;31m \u202egnp.exe\u2066</title>
      <meta name="description" content="line one\nhttps://forged.example  [200]\r\n\tand\u0085more\u007f"><meta property="og:title" content="og\u0000&#0;&#8;title">
      <link rel="canonical" href="https://example.com/\u001b[2J"><link rel="alternate" hreflang="e\u001bn" href="/\u202een/">
      <h1>A\u0000B\u2028C</h1><h2>\u001b[1mBold\u001b[0m</h2>
      <script type="application/ld+json">{"@type":"Thing\\u001b[2J\\nX"}</script>` });
    const texts = (value: unknown): string[] => typeof value === 'string' ? [value] : value && typeof value === 'object' ? Object.values(value).flatMap(texts) : [];
    for (const text of texts(result)) expect(text).not.toMatch(/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069\u2028\u2029]/);
    expect(result).toMatchObject({
      lang: 'en', dir: '31mrtl', title: 'Hi[2J]0;owned there[31m31m gnp.exe', description: 'line one https://forged.example  [200] and more',
      og: { title: 'og&#0;title' }, canonical: 'https://example.com/[2J', hreflang: ['en /en/'], h1: ['AB C'], h2: ['[1mBold[0m'], schema: ['Thing[2J X'],
    });
  });

  // robots.txt and the sitemaps are the site's own writing, and a site can name any address in them.
  it('opens no sitemap and keeps no page on someone else\'s site, whoever names it', async () => {
    const { sitemapUrls, snapshot } = await import(new URL('site-snapshot.mjs', scripts).href);
    const site: Record<string, string> = {
      'https://shop.example/robots.txt': 'User-agent: *\nSitemap: https://shop.example/maps/index.xml\nSitemap: https://elsewhere.example/sitemap.xml\nsitemap: http://169.254.169.254/latest/meta-data/\nSitemap: /relative.xml',
      'https://shop.example/maps/index.xml': `<sitemapindex><sitemap><loc>https://www.shop.example/maps/pages.xml</loc></sitemap><sitemap><loc>https://elsewhere.example/more.xml</loc></sitemap>
        <sitemap><loc>https://shop.example.elsewhere.example/lookalike.xml</loc></sitemap><sitemap><loc>https://shop.example/maps/index.xml</loc></sitemap></sitemapindex>`,
      'https://www.shop.example/maps/pages.xml': `<urlset><url><loc>https://shop.example/a?x=1&amp;y=2</loc></url><url><loc> https://blog.shop.example/b </loc></url><url><loc>https://elsewhere.example/c</loc></url>
        <url><loc>https://shop.example/d\u001b[2J\u202e</loc></url><url><loc>/relative</loc></url><url><loc>https://shop.example/a?x=1&amp;y=2</loc></url></urlset>`,
    };
    type Rule = ((url: URL) => boolean) | undefined;
    const opened: string[] = [], rules = new Map<string, Rule>();
    const read = async (url: string, { allow }: { allow?: Rule } = {}) => { opened.push(url); rules.set(url, allow); return { status: url in site ? 200 : 404, finalUrl: url, ms: 1, text: site[url] ?? '' }; };

    const pages = await sitemapUrls('https://shop.example', 25, read);
    expect(pages.slice(0, 2)).toEqual(['https://shop.example/a?x=1&y=2', 'https://blog.shop.example/b']);
    expect(pages).toHaveLength(3);
    expect(pages[2]).toMatch(/^https:\/\/shop\.example\/d[\x21-\x7e]+$/);      // a sitemap's control characters are not printed either
    expect(opened).toEqual(['https://shop.example/robots.txt', 'https://shop.example/maps/index.xml', 'https://shop.example/sitemap.xml', 'https://shop.example/sitemap_index.xml', 'https://www.shop.example/maps/pages.xml']);
    for (const url of opened) {      // and no redirect leads away from the site while they are read
      expect(rules.get(url)?.(new URL('https://www.shop.example/sitemap.xml')), url).toBe(true);
      for (const away of ['https://elsewhere.example/sitemap.xml', 'https://shop.example.elsewhere.example/', 'http://169.254.169.254/']) expect(rules.get(url)?.(new URL(away)), `${url} to ${away}`).toBe(false);
    }

    opened.length = 0;
    const results = await snapshot(['https://shop.example/'], { sitemap: true, max: 3 }, read);
    expect(results.map((result: { url: string }) => result.url)).toEqual(['https://shop.example/', 'https://shop.example/a?x=1&y=2', 'https://blog.shop.example/b']);
    expect(opened.filter((url) => new URL(url).hostname.endsWith('elsewhere.example') || url.includes('169.254'))).toEqual([]);
    // The address the user gave is followed wherever it leads. A page taken from a sitemap must stay on the site.
    expect(rules.get('https://shop.example/')).toBeUndefined();
    expect(rules.get('https://blog.shop.example/b')?.(new URL('https://shop.example/b'))).toBe(true);
    expect(rules.get('https://blog.shop.example/b')?.(new URL('https://elsewhere.example/b'))).toBe(false);
  });

  it('refuses a private address from the command line', () => {
    const result = run('site-snapshot.mjs', 'http://127.0.0.1/');
    expect(result.stdout).toContain('refused: 127.0.0.1');
  });

  // The full data replaces the file it is given. The command is one the agent runs without asking, so what it can
  // replace is a .json file and nothing else: not a shell profile, a key or a script.
  it('writes its full data to a .json file and to no other kind', () => {
    const dir = temporary();
    try {
      for (const name of ['profile', 'site.txt', '.json', 'site.json.sh', '--sitemap']) {
        writeFileSync(join(dir, name), 'mine');
        const result = run('site-snapshot.mjs', 'http://127.0.0.1/', '--out', join(dir, name));
        expect(result, name).toMatchObject({ status: 1, stdout: '', stderr: expect.stringContaining('--out must name a .json file') });
        expect(readFileSync(join(dir, name), 'utf8'), name).toBe('mine');
      }
      expect(run('site-snapshot.mjs', 'http://127.0.0.1/', '--out')).toMatchObject({ status: 1, stdout: '' });
      expect(run('site-snapshot.mjs', 'http://127.0.0.1/', '--out', join(dir, 'new', 'site.json')).status).toBe(0);
      expect(JSON.parse(readFileSync(join(dir, 'new', 'site.json'), 'utf8'))).toMatchObject([{ url: 'http://127.0.0.1/', status: 0, error: 'refused: 127.0.0.1 is not a public address' }]);
      expect(readdirSync(dir).sort()).toEqual(['--sitemap', '.json', 'new', 'profile', 'site.json.sh', 'site.txt']);
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });
});

// A script that is also imported asks whether it was run as a command. Asked by the path as typed, a repository reached
// through a link (/tmp on a Mac, a linked projects folder) got "no": the script did nothing and reported success.
describe('seo-agent: run from a folder reached through a link', () => {
  it('still runs every script', () => {
    const dir = temporary();
    try {
      symlinkSync(fileURLToPath(scripts), join(dir, 'scripts'));
      const linked = (script: string, ...args: string[]) => spawnSync(process.execPath, [join(dir, 'scripts', script), ...args], { encoding: 'utf8' });
      expect(linked('site-snapshot.mjs', 'http://127.0.0.1/').stdout).toContain('refused: 127.0.0.1');
      expect(linked('site-snapshot.mjs')).toMatchObject({ status: 1, stderr: expect.stringContaining('Usage: site-snapshot.mjs') });
      expect(linked('render-image.mjs')).toMatchObject({ status: 1, stderr: expect.stringContaining('Usage: render-image.mjs') });
      expect(linked('page-schema.mjs')).toMatchObject({ status: 1, stderr: expect.stringContaining('Usage: page-schema.mjs') });
      expect(linked('project-schema.mjs')).toMatchObject({ status: 1, stderr: expect.stringContaining('Usage: project-schema.mjs') });
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });
});

// What the page being rendered can read, it can also send to the public web. The folder a design is in may hold more
// than the design.
describe('seo-agent: serving a design\'s folder to the browser', () => {
  let dir: string, server: Server, port: number;
  /** The path goes out as written: a browser would tidy "/../" away, an attacker's request would not. */
  const ask = (path: string, host?: string) => new Promise<{ status: number; type: string; body: string }>((done, fail) => {
    request({ host: '127.0.0.1', port, path, ...(host ? { headers: { host } } : {}) }, (response) => {
      let body = ''; response.on('data', (chunk) => { body += chunk; });
      response.on('end', () => done({ status: response.statusCode ?? 0, type: String(response.headers['content-type'] ?? ''), body }));
    }).on('error', fail).end();
  });

  beforeAll(async () => {
    dir = temporary();
    const write = (path: string, text: string) => { mkdirSync(join(dir, path, '..'), { recursive: true }); writeFileSync(join(dir, path), text); };
    write('outside.png', 'outside'); write('outside/secret.json', 'outside');
    write('src/card.html', '<p>card</p>'); write('src/art/red.svg', '<svg/>'); write('src/data.json', '{}'); write('src/Photo.PNG', 'png');
    write('src/.env', 'KEY=secret'); write('src/.git/config', 'secret'); write('src/.cache/shot.png', 'secret'); write('src/art/.hidden.svg', 'secret');
    write('src/notes.txt', 'secret'); write('src/id_rsa', 'secret'); write('src/key.pem', 'secret'); write('src/site.db', 'secret');
    symlinkSync(join(dir, 'outside.png'), join(dir, 'src/out.png'));      // a link out of the folder
    symlinkSync(join(dir, 'outside'), join(dir, 'src/more'));
    symlinkSync(join(dir, 'src/.env'), join(dir, 'src/settings.json'));      // links, inside the folder, to what is not served
    symlinkSync(join(dir, 'src/notes.txt'), join(dir, 'src/notes.png'));
    symlinkSync(join(dir, 'src/art/red.svg'), join(dir, 'src/logo.svg'));      // and to what is
    const { serveFolder } = await import(new URL('render-image.mjs', scripts).href);
    server = await serveFolder(join(dir, 'src'));
    port = (server.address() as AddressInfo).port;
  });
  afterAll(() => { server.closeAllConnections(); server.close(); rmSync(dir, { recursive: true, force: true }); });

  it('serves the design, its pictures and its data', async () => {
    expect(await ask('/card.html')).toEqual({ status: 200, type: 'text/html; charset=utf-8', body: '<p>card</p>' });
    expect(await ask('/art/red.svg')).toMatchObject({ status: 200, type: 'image/svg+xml' });
    expect(await ask('/logo.svg')).toMatchObject({ status: 200, body: '<svg/>' });
    expect(await ask('/data.json')).toMatchObject({ status: 200, type: 'application/json' });
    expect(await ask('/Photo.PNG')).toMatchObject({ status: 200, type: 'image/png' });
  });

  it('serves no hidden file or folder, and no file that is not part of a design', async () => {
    for (const path of ['/.env', '/.git/config', '/.cache/shot.png', '/art/.hidden.svg', '/%2eenv', '/notes.txt', '/id_rsa', '/key.pem', '/site.db', '/settings.json', '/notes.png', '/', '/art', '/missing.png'])
      expect(await ask(path), path).toEqual({ status: 404, type: '', body: '' });
  });

  // A page open in the user's own browser can give this computer a name of its own (DNS rebinding) and read the answer.
  it('answers only when asked by its own address', async () => {
    for (const host of ['attacker.example', `attacker.example:${port}`, `localhost:${port}`, '127.0.0.1', `127.0.0.1:${port + 1}`]) expect(await ask('/card.html', host), host).toEqual({ status: 404, type: '', body: '' });
    expect(await ask('/card.html', `127.0.0.1:${port}`)).toMatchObject({ status: 200 });
  });

  it('serves nothing outside the folder, by a path or by a link', async () => {
    for (const path of ['/../outside.png', '/%2e%2e/outside.png', '/..%2foutside.png', '/art/../../outside.png', '/art/..%5c..%5coutside.png', '//outside.png', '/out.png', '/more/secret.json', '/%00.png'])
      expect(await ask(path), path).toEqual({ status: 404, type: '', body: '' });
  });
});

// Needs the browser that `npm run setup` installs, or CHROME_PATH.
const browser = process.env.CHROME_PATH || existsSync(fileURLToPath(new URL('../../../.pipeline/.tools/browser', import.meta.url)));
describe.skipIf(!browser)('seo-agent: rendering an image', () => {
  it('draws the design at its size from its own folder, and never opens another address on this computer', async () => {
    const dir = temporary(), hits: string[] = [];
    const inside = createServer((request, response) => { hits.push(request.url ?? ''); response.end('private'); });
    await new Promise<void>((done) => inside.listen(0, '127.0.0.1', done));
    const { port } = inside.address() as AddressInfo;
    try {
      mkdirSync(join(dir, 'src'));
      writeFileSync(join(dir, 'src', 'red.svg'), '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><rect width="10" height="10" fill="red"/></svg>');
      writeFileSync(join(dir, 'src', 'a.html'), `<meta name="size" content="300x200"><body style="margin:0"><img src="red.svg" style="width:300px;height:200px">
        <img src="http://127.0.0.1:${port}/img"><iframe src="http://localhost:${port}/frame"></iframe><script>fetch('http://127.0.0.1:${port}/fetch').catch(() => {}); new WebSocket('ws://127.0.0.1:${port}/ws');</script>`);
      // Run beside the server, not in place of it: a blocked event loop could not count a hit.
      const result = await new Promise<{ code: number | null; text: string }>((done) => {
        const child = spawn(process.execPath, [fileURLToPath(new URL('render-image.mjs', scripts)), join(dir, 'src'), join(dir, 'out')]);
        let text = ''; child.stdout.on('data', (chunk) => { text += chunk; }); child.stderr.on('data', (chunk) => { text += chunk; });
        child.on('close', (code) => done({ code, text }));
      });
      expect(result.code, result.text).toBe(0);
      const png = readFileSync(join(dir, 'out', 'a.png'));
      expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([300, 200]);
      expect(hits).toEqual([]);
    } finally { inside.closeAllConnections(); inside.close(); rmSync(dir, { recursive: true, force: true }); }
  }, 90_000);
});
