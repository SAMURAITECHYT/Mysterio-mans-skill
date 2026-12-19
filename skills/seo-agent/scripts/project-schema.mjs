#!/usr/bin/env node
/**
 * Schema (JSON-LD) for a project page written in the seo-agent page format (page-file.mjs), plus length checks.
 *
 *   node skills/seo-agent/scripts/project-schema.mjs <project.md> [--org https://site/#org]
 *
 * Besides the rows every page has, it reads Project, Location, Role and Status, and the Images table: Place, File, then
 * one "<LANG> alt" column per language (| Place | File | FR alt | EN alt |).
 * Writes <project>.schema.<lang>.json for each language: WebPage, CreativeWork (the project, with its images, location,
 * status and the company's role) and BreadcrumbList. Fails on a title over 60 or a meta description outside 120–155.
 */
import { lengthProblems, pageArguments, readPage, report } from './page-file.mjs';

const { file, org } = pageArguments('project-schema.mjs');
const page = readPage(file, ['URL', '<title>', 'Meta description', 'Project', 'Location']);
const title = page.row('<title>'), meta = page.row('Meta description'), name = page.row('Project'), location = page.row('Location'), role = page.row('Role');
// Said in any of the page's languages; a status that is neither is left out instead of guessed.
const said = Object.values(page.row('Status')).join(' ');
const status = /on-?going|in progress/i.test(said) ? 'InProgress' : /complete|finished|delivered/i.test(said) ? 'Completed' : null;

const [header = [], ...rows] = page.images, altAt = (code) => header.findIndex((cell) => cell.toLowerCase() === `${code} alt`.toLowerCase());
const problems = rows.length ? [] : ['no images in the Images table'];
for (const code of page.codes) {
  const url = page.urls[code], { list, unlinked } = page.breadcrumb(code), words = page.words(code), alt = altAt(code);
  const images = rows.map((cells) => ({ '@type': 'ImageObject', '@id': new URL(cells[1], page.origin).href, contentUrl: new URL(cells[1], page.origin).href, ...(cells[alt] ? { caption: cells[alt] } : {}) }));
  const out = page.write(code, [
    { '@type': 'WebPage', '@id': `${url}#page`, url, name: title[code], description: meta[code], inLanguage: code, isPartOf: { '@id': `${page.origin}/#site` },
      mainEntity: { '@id': `${url}#project` }, breadcrumb: { '@id': `${url}#breadcrumb` }, ...(images[0] ? { primaryImageOfPage: { '@id': images[0]['@id'] } } : {}) },
    { '@type': 'CreativeWork', '@id': `${url}#project`, name: name[code], description: meta[code], inLanguage: code, creator: { '@id': org ?? `${page.origin}/#org` },
      ...(status ? { creativeWorkStatus: status } : {}), locationCreated: { '@type': 'Place', name: location[code] }, ...(role[code] ? { abstract: role[code] } : {}), image: images },
    list,
  ]);
  console.log(`${code.toUpperCase()}  title ${title[code].length}  meta ${meta[code].length}  words ${words}  images ${images.length}  → ${out}`);
  problems.push(...lengthProblems(code, title[code], meta[code]), ...unlinked.map((crumb) => `${code} breadcrumb "${crumb}" has no link: write [${crumb}](/its-page/)`));
  if (rows.length && (alt < 0 || rows.some((cells) => !cells[alt]))) problems.push(`${code} alt text is missing in the Images table (column "${code.toUpperCase()} alt")`);
  if (words < 250) problems.push(`${code} only ${words} words (250 at least)`);
}
report(problems);
