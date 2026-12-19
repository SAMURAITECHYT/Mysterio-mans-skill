/**
 * Reads a page written in the seo-agent page format, for page-schema.mjs and project-schema.mjs.
 *
 *   | | Français | English |
 *   |---|---|---|
 *   | `lang` | fr | en |            the languages of the columns, in order: one or more
 *   | URL | https://… | https://… |
 *   ## Page copy: fr                 one section per language
 *   **Breadcrumb:** [Accueil](/) › [Services](/services/) › Jardins      the last one is the page itself
 *   ## FAQ: Questions fréquentes     questions in **bold** on a line of their own, each followed by its answer
 *   ## Images
 *
 * "## English page copy", "## النص العربي للصفحة", "**مسار التنقل:**", "## Frequently asked questions" and
 * "## الأسئلة الشائعة" are read too.
 */
import { readFileSync, writeFileSync } from 'node:fs';

const COPY = { en: 'English page copy', ar: 'النص العربي للصفحة' };
const FAQ = /^## (?:FAQ\b.*|Frequently asked questions|الأسئلة الشائعة)\s*$/m;

export const cells = (line) => line.replace(/\\\|/g, '\u0000').split('|').slice(1, -1).map((s) => s.replace(/\u0000/g, '|').replace(/`/g, '').trim());

/** The page file, or a message saying what is missing and the end of the script. */
export function readPage(file, required) {
  const stop = (message) => { console.error(`${message} Nothing was written.`); process.exit(1); };
  // The schema is written beside the page under its name, so a name without .md would make the two the same file.
  if (!/\.md$/i.test(file)) stop(`${file} is not a .md file: give the page's Markdown file.`);
  let text;
  try { text = readFileSync(file, 'utf8').replace(/\r\n?/g, '\n'); } catch { stop(`${file} could not be read.`); }
  if (!text.trim()) stop(`${file} is empty: write the page first (skills/seo-agent/SKILL.md, "The page format").`);

  const rows = new Map(text.split('\n').filter((line) => /^\| *[^\s|-]/.test(line)).reverse().map((line) => { const [label, ...values] = cells(line); return [label, values]; }));
  const codes = (rows.get('lang') ?? rows.get('lang / dir') ?? []).map((value) => value.split(/[\s/]/)[0]);
  if (!codes.length || codes.some((code) => !/^[a-z]{2,3}(-[a-z0-9]+)*$/i.test(code))) stop(`${file} needs a "lang" row with one language code per column, such as | lang | fr | en |.`);
  const row = (label) => { const values = rows.get(label); return Object.fromEntries(codes.map((code, i) => [code, values?.[i] ?? ''])); };

  const starts = (code) => [`## Page copy: ${code}`, ...(COPY[code] ? [`## ${COPY[code]}`] : [])];
  const ends = new RegExp(`\\n## (?:Page copy: |${Object.values(COPY).join('|')}|Images|Schema)`);
  const copy = Object.fromEntries(codes.map((code) => {
    const start = starts(code).map((heading) => `\n${text}`.indexOf(`\n${heading}\n`)).find((at) => at >= 0);
    return [code, start === undefined ? '' : `\n${text}`.slice(start + 1).split('\n').slice(1).join('\n').split(ends)[0]];
  }));
  const crumbLine = (code) => /\*\*(?:Breadcrumb|مسار التنقل):\*\*\s*(.+)/.exec(copy[code])?.[1];

  const missing = [
    ...required.flatMap((label) => codes.filter((code) => !row(label)[code]).map((code) => `the "${label}" row (${code})`)),
    ...codes.filter((code) => !copy[code]).map((code) => `the section "## Page copy: ${code}"`),
    ...codes.filter((code) => copy[code] && !crumbLine(code)).map((code) => `the "**Breadcrumb:**" line (${code})`),
  ];
  if (missing.length) stop(`${file} is missing ${missing.join(', ')}.`);
  const urls = row('URL');
  for (const code of codes) if (!/^https?:\/\//.test(urls[code]) || !URL.canParse(urls[code])) stop(`The "URL" row (${code}) is not a full web address: ${urls[code]}`);

  return {
    codes, row, copy, urls, origin: new URL(urls[codes[0]]).origin,
    images: (text.split(/\n## Images[^\n]*\n/)[1]?.split('\n## ')[0] ?? '').split('\n').filter((line) => /^\| *[^\s|-]/.test(line)).map(cells),
    faqs: (code) => [...(copy[code].split(FAQ)[1]?.split(/\n## /)[0] ?? '').matchAll(/^\*\*(.+?)\*\*[ \t]*\n+([\s\S]*?)(?=\n\s*\n|\n\*\*|$(?![\s\S]))/gm)]
      .map(([, question, answer]) => [question.trim(), answer.replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/\s+/g, ' ').trim()]),
    /** BreadcrumbList, and the crumbs that still need a link: only the last one may go without (it is this page). */
    breadcrumb(code) {
      const crumbs = crumbLine(code).split('›').map((part) => { const link = /^\[(.+)\]\((.+)\)$/.exec(part.trim()); return { name: link?.[1] ?? part.trim(), href: link?.[2] }; });
      const first = new URL(urls[code]).pathname.split('/')[1], home = `${new URL(urls[code]).origin}/${first === code ? `${code}/` : ''}`;
      const items = crumbs.map(({ name, href }, i) => {
        const item = i === crumbs.length - 1 ? urls[code] : href ? new URL(href, urls[code]).href : i === 0 ? home : undefined;
        return { '@type': 'ListItem', position: i + 1, name, ...(item ? { item } : {}) };
      });
      return { name: crumbs.at(-1).name, list: { '@type': 'BreadcrumbList', '@id': `${urls[code]}#breadcrumb`, itemListElement: items }, unlinked: items.filter((item) => !item.item).map((item) => item.name) };
    },
    words: (code) => copy[code].replace(/[#*\[\]()|→←·\-]/g, ' ').split(/\s+/).filter(Boolean).length,
    /** Writes <page>.schema.<code>.json beside the page and returns its path. */
    write(code, graph) { const out = file.replace(/\.md$/i, `.schema.${code}.json`); writeFileSync(out, JSON.stringify({ '@context': 'https://schema.org', '@graph': graph }, null, 2) + '\n'); return out; },
  };
}

/** <page.md> and the organisation's schema id from the command line. */
export function pageArguments(script) {
  const args = process.argv.slice(2), at = args.indexOf('--org'), org = at >= 0 ? args[at + 1] : null;
  const file = args.find((arg, i) => !arg.startsWith('--') && i !== (at >= 0 ? at + 1 : -1));
  if (!file || (at >= 0 && !org)) { console.error(`Usage: ${script} <page.md> [--org <url#org>]`); process.exit(1); }
  return { file, org };
}

/** Length problems every page shares. */
export function lengthProblems(code, title, meta) {
  return [...(title.length > 60 ? [`${code} title is ${title.length} characters (60 at most)`] : []),
    ...(meta.length < 120 || meta.length > 155 ? [`${code} meta description is ${meta.length} characters (aim 120–155)`] : [])];
}

export function report(problems) {
  if (problems.length) { console.error('Fix: ' + problems.join('; ')); process.exit(1); }
  console.log('OK');
}
