#!/usr/bin/env node
/**
 * Render self-contained HTML designs to PNG with the headless Chrome that `npm run setup` installs (free, local).
 *
 *   node skills/seo-agent/scripts/render-image.mjs <html file or folder> [out folder]
 *
 * Size per page: <meta name="size" content="1080x1350"> in its head (default 1080x1350).
 * Each <name>.html becomes <out>/<name>.png.
 * A page can load the pictures, fonts, styles and scripts in its own folder and public web addresses, and nothing else
 * on this computer or the local network: what it loads ends up in the picture, and a page can send on what it reads.
 * A hidden file (.env, .git) and any other kind of file in that folder are not served.
 */
import { execFile } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { basename, dirname, extname, isAbsolute, join, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { promisify } from 'node:util';
import { guardBrowser } from '../../../pipeline/net-guard.mjs';

/** What a design is made of. A file of any other kind is not served. */
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif',
  '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf', '.otf': 'font/otf' };

const stop = (message) => { console.error(message); process.exit(1); };

/** Setup installs the browser in the run folder, .pipeline/; a copy of the pipeline that runs in place has its own. */
async function findBrowser() {
  const root = fileURLToPath(new URL('../../../', import.meta.url));
  let problem;
  for (const tools of [join(root, '.pipeline/pipeline/tools.mjs'), join(root, 'pipeline/tools.mjs')]) {
    if (!existsSync(tools)) continue;
    try { return (await import(pathToFileURL(tools).href)).browserBinary(); } catch (error) { problem = error; }
  }
  throw problem;
}

/**
 * Serves the designs' own folder, and only that: the one local address the browser may open. A page can send what it
 * reads to the public web, so it is given a design's own files and nothing a folder may also hold: not a hidden file
 * or folder (.env, .git/config), and not a file that is no picture, font, style, script or page (TYPES). It answers only
 * when asked by its own address: a web page open in the user's own browser can point a name of its own at this computer
 * and read what answers, and that name is not 127.0.0.1.
 */
export async function serveFolder(folder) {
  const root = realpathSync(folder);
  const hidden = (path) => path.split(/[\\/]/).some((part) => part.startsWith('.'));
  const server = createServer((request, response) => {
    const refuse = () => response.writeHead(404).end();
    if (request.headers.host !== `127.0.0.1:${server.address().port}`) return refuse();
    let asked, file;
    try { asked = decodeURIComponent(new URL(request.url, 'http://localhost').pathname); file = realpathSync(join(root, asked)); } catch { return refuse(); }
    const inside = relative(root, file);      // after links are followed, so a link cannot lead out of the folder
    if (!inside || inside.startsWith('..') || isAbsolute(inside) || !statSync(file).isFile()) return refuse();
    const type = TYPES[extname(file).toLowerCase()];      // of the file itself: a link named a.png to notes.txt is notes.txt
    if (!type || hidden(asked) || hidden(inside)) return refuse();
    response.writeHead(200, { 'content-type': type, 'x-content-type-options': 'nosniff' }).end(readFileSync(file));
  });
  await new Promise((done, fail) => { server.once('error', fail); server.listen(0, '127.0.0.1', done); });
  return server;
}

async function main() {
  const [input, outArg] = process.argv.slice(2);
  if (!input) stop('Usage: render-image.mjs <html file or folder> [out folder]');
  const src = resolve(input);
  if (!existsSync(src)) stop(`${input} does not exist.`);
  const isFolder = statSync(src).isDirectory(), folder = realpathSync(isFolder ? src : dirname(src));
  const names = isFolder ? readdirSync(src).filter((f) => extname(f) === '.html' && !f.startsWith('.')) : [basename(src)];
  if (!names.length) stop(`No .html files in ${src}`);
  const out = resolve(outArg ?? folder);

  let chrome;
  try { chrome = await findBrowser(); } catch (error) { stop(error.message); }
  mkdirSync(out, { recursive: true });
  const server = await serveFolder(folder), { port } = server.address(), guard = await guardBrowser({ ownPort: port });
  const profile = mkdtempSync(join(tmpdir(), 'seo-agent-chrome-'));
  try {
    for (const name of names) {
      const size = /<meta\s+name=["']size["']\s+content=["'](\d+)x(\d+)["']/i.exec(readFileSync(join(folder, name), 'utf8'));
      const [w, h] = size ? [size[1], size[2]] : ['1080', '1350'];
      const png = join(out, `${basename(name, extname(name))}.png`);
      rmSync(png, { force: true });      // an old picture must not pass for this one
      const failed = await promisify(execFile)(chrome, [
        '--headless', '--disable-gpu', '--hide-scrollbars', '--no-first-run', '--force-device-scale-factor=1', ...guard.flags, `--user-data-dir=${profile}`,
        `--window-size=${w},${h}`, '--virtual-time-budget=4000', `--screenshot=${png}`, `http://127.0.0.1:${port}/${encodeURIComponent(name)}`,
      ], { timeout: 60_000 }).then(() => null, (error) => error);
      if (!existsSync(png)) { console.error(`Could not render ${name}${failed ? `: ${failed.killed ? 'the browser took over 60 s' : failed.message.split('\n')[0]}` : ''}`); process.exitCode = 1; continue; }
      console.log(`${png}  (${w}x${h})`);
    }
  } finally {
    server.close(); server.closeAllConnections(); guard.close();
    try { rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); } catch {}
  }
}
// Run as a command, not imported for serveFolder. By the real path of both: a folder reached through a link still counts.
const asCommand = () => { try { return realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url)); } catch { return false; } };
if (asCommand()) await main();
