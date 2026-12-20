// The pieces of a theme folder (library/themes/<theme>/<category>/pieces/<name>.js): which there are, its parents' too,
// and which of them no storyboard can use. For check-theme.mjs and the library's tests.
import {existsSync, readdirSync, readFileSync} from 'node:fs';
import {join} from 'node:path';
import {themeParent} from './tools.mjs';

/** The theme's folder, then those of the themes it extends, nearest first. */
export function pieceFolders(dir) {
  const folders = [dir];
  // themeFile resolves up to four parent hops.
  for (let hop = 0; hop < 4; hop++) {
    const parent = themeParent(dir);
    if (!parent) break;
    dir = join(dir, '..', parent);
    if (folders.includes(dir)) break;
    folders.push(dir);
  }
  return folders;
}

/** The names of a category's piece files in these folders, without ".js". */
export function pieceNames(folders, category) {
  const names = new Set();
  for (const folder of folders) {
    const dir = join(folder, category, 'pieces');
    if (!existsSync(dir)) continue;
    for (const entry of readdirSync(dir, {withFileTypes: true})) {
      if (entry.isFile() && entry.name.endsWith('.js')) names.add(entry.name.slice(0, -3));
    }
  }
  return names;
}

/**
 * What in a theme's folder no storyboard can use, one sentence each. A storyboard finds a piece only by the "piece" of an
 * entry in its category's catalog (readLibrary in check.mjs), so a file no entry names, an entry without a "piece" and an
 * entry whose file does not exist are all dead. A file whose name starts with "_" is a helper. A parent's file counts.
 */
export function unusablePieces(dir) {
  const folders = pieceFolders(dir), issues = [];
  const categories = new Set(folders.flatMap(folder => readdirSync(folder).filter(name => existsSync(join(folder, name, 'pieces')))));
  for (const category of [...categories].sort()) {
    const file = join(dir, category, 'catalog.json'), catalog = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {};
    const listed = new Set();
    for (const {id, piece} of [...(catalog.items ?? []), ...(catalog.retired ?? [])]) {
      listed.add(piece ?? `${category}/${id}`);
      if (!piece) { issues.push(`${category}/catalog.json: "${id}" has no "piece", so no storyboard can use it; add "piece": "${category}/${id}"`); continue; }
      const [folder, name] = piece.split('/');
      if (!pieceNames(folders, folder).has(name)) issues.push(`${category}/catalog.json: "${id}" names the piece "${piece}", but there is no ${folder}/pieces/${name}.js`);
    }
    for (const name of pieceNames([dir], category)) {
      if (!name.startsWith('_') && !listed.has(`${category}/${name}`)) issues.push(`${category}/pieces/${name}.js is not in ${category}/catalog.json, so no storyboard can use it; add an entry with "piece": "${category}/${name}"`);
    }
  }
  return issues;
}
