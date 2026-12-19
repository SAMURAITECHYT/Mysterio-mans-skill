#!/usr/bin/env node
/**
 * Schema (JSON-LD) for a service page written in the seo-agent page format (page-file.mjs), plus length checks.
 *
 *   node skills/seo-agent/scripts/page-schema.mjs <page.md> [--org https://site/#org]
 *
 * Writes <page>.schema.<lang>.json for each language of the page: Service, FAQPage and BreadcrumbList, taken from the
 * copy so the two always match. The optional rows "City" and "Country" fill areaServed; without them no area is claimed.
 * Prints title / meta description lengths and word counts, and fails on anything out of range.
 */
import { lengthProblems, pageArguments, readPage, report } from './page-file.mjs';

const { file, org } = pageArguments('page-schema.mjs');
const page = readPage(file, ['URL', '<title>', 'Meta description']);
const title = page.row('<title>'), meta = page.row('Meta description'), city = page.row('City'), country = page.row('Country');

const problems = [];
for (const code of page.codes) {
  const url = page.urls[code], { name, list, unlinked } = page.breadcrumb(code), faqs = page.faqs(code), words = page.words(code);
  const area = [...(city[code] ? [{ '@type': 'City', name: city[code] }] : []), ...(country[code] ? [{ '@type': 'Country', name: country[code] }] : [])];
  const out = page.write(code, [
    { '@type': 'Service', '@id': `${url}#service`, name, serviceType: name, description: meta[code],
      provider: { '@id': org ?? `${page.origin}/#org` }, ...(area.length ? { areaServed: area } : {}), url, inLanguage: code },
    ...(faqs.length ? [{ '@type': 'FAQPage', '@id': `${url}#faq`, inLanguage: code,
      mainEntity: faqs.map(([question, answer]) => ({ '@type': 'Question', name: question, acceptedAnswer: { '@type': 'Answer', text: answer } })) }] : []),
    list,
  ]);
  console.log(`${code.toUpperCase()}  title ${title[code].length}  meta ${meta[code].length}  words ${words}  FAQs ${faqs.length}  → ${out}`);
  problems.push(...lengthProblems(code, title[code], meta[code]), ...unlinked.map((crumb) => `${code} breadcrumb "${crumb}" has no link: write [${crumb}](/its-page/)`));
  if (words < 600) problems.push(`${code} only ${words} words (600 at least)`);
  if (faqs.length < 4) problems.push(`${code} only ${faqs.length} FAQs (4 at least)`);
}
report(problems);
