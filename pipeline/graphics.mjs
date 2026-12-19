#!/usr/bin/env node
// From an approved cut to a storyboard with graphics and its scene pictures, in one step:
//   node pipeline/graphics.mjs <project> [spec.json] [--precut <folder>] [--pictures]
// 1. The cut of the instant draft in projects/<project>/out/draft/ is made for real (pipeline/precut.mjs). Often it is
//    made already: pipeline/instant.mjs starts it in <folder> the moment the draft exists, and this takes it over.
//    Skipped when that very draft has been cut, so trying other graphics is quick.
// 2. The storyboard is built from the talking-head template (templates/talking-head/) and the spec: which graphic each
//    scene gets. Without a spec the template chooses plain ones from the words.
// 3. With --pictures, the scene pictures are drawn with their graphics (pipeline/frames.mjs --scenes). Left out by default:
//    the storyboard page shows the draft's plain pictures with a line saying what goes on each, and the graphics are
//    drawn once, when the video is made.
// 2 and 3 need only the cut's words and the face through it, which exist within a second, so they run while the
// picture is still being written; the graphics are put on the footage when it arrives.
// Scene by scene: with "only" in the spec ({"only": [3]}) just those scenes are filled in, in the storyboard that is there
// (pipeline/scenes.js), and then checked: covered faces, captions with no clear spot, letters too small to read. What was
// found is in out/scene-check.json. {"only": []} lays down the cut alone, for the editor to open on.
// The video itself is made when the user asks for it.
import {spawn, spawnSync} from 'node:child_process';
import {copyFileSync, cpSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync} from 'node:fs';
import {join, resolve} from 'node:path';
import {problemsOf, readStoryboard, root} from './check.mjs';
import {houseLufs} from './settings.mjs';
import {preview} from './qa.mjs';
import {toDraw} from './scenes.js';

const pause = ms => new Promise(ok => setTimeout(ok, ms)), alive = pid => { try { process.kill(pid, 0); return true; } catch { return false; } };
const json = file => { try { return JSON.parse(readFileSync(file, 'utf8')); } catch { return null; } };
try {
  const argv = process.argv.slice(2), withPictures = argv.includes('--pictures'); if (withPictures) argv.splice(argv.indexOf('--pictures'), 1);
  const at = argv.indexOf('--precut'), given = at >= 0 ? argv.splice(at, 2)[1] : null, [project, spec] = argv;
  if (!/^[a-z0-9-]+$/.test(project || '')) throw Error('Usage: node pipeline/graphics.mjs <project> [spec.json] [--precut <folder>]');
  const dir = join(root, 'projects', project), draftDir = join(dir, 'out/draft'), script = name => join(root, 'pipeline', name);
  const draft = json(join(draftDir, 'draft.json'));
  if (!draft) throw Error('There is no draft of the cut yet. Make one first: node pipeline/instant.mjs <video> projects/' + project + '/out/draft');

  let footage = Promise.resolve();
  if (!existsSync(join(dir, 'footage.mp4')) || json(join(dir, 'edit/edl.json'))?.draft !== draft.id) {
    console.log('\n— Cutting the take');
    // Another cut than the one the storyboard was laid on: its times mean nothing any more, so scenes are not added to it.
    const planned = spec && json(resolve(spec)); if (Array.isArray(planned?.only)) rmSync(join(dir, 'storyboard.json'), {force: true});
    const raw = join(dir, 'raw'), take = existsSync(raw) && readdirSync(raw).find(f => f === draft.source);
    if (!take) throw Error(`The recording ${draft.source} is not in projects/${project}/raw/ any more.`);
    const pre = given ? resolve(given) : join(dir, '.precut'), lufs = houseLufs(), job = json(join(pre, 'job.json'));
    // A cut already made or being made of this very draft, at this loudness, is taken over; anything else is stopped and made here.
    let maker = null;
    if (!(job && job.draft === draft.id && job.lufs === lufs && !existsSync(join(pre, 'failed')) && (existsSync(join(pre, 'done')) || alive(job.pid)))) {
      if (job && alive(job.pid)) try { process.kill(job.pid); } catch {}
      rmSync(pre, {recursive: true, force: true}); mkdirSync(join(pre, 'draft'), {recursive: true});
      for (const f of ['draft.json', 'words.json']) copyFileSync(join(draftDir, f), join(pre, 'draft', f));
      maker = spawn(process.execPath, [script('precut.mjs'), join(raw, take), join(pre, 'draft'), pre, '--lufs', String(lufs)], {stdio: 'ignore', cwd: root});
      maker.exited = false; maker.on('close', () => { maker.exited = true; });
    }
    const until = async file => {
      for (let i = 0; !existsSync(join(pre, file)); i++) {
        if (existsSync(join(pre, 'failed'))) throw Error(`Cutting the take failed.\n${readFileSync(join(pre, 'failed'), 'utf8')}`);
        if (i > 50 && (maker ? maker.exited : !alive(json(join(pre, 'job.json'))?.pid)) && !existsSync(join(pre, file))) throw Error('Cutting the take stopped before it finished. Run it again.');
        await pause(20);
      }
    };
    const move = (from, to) => { try { renameSync(from, to); } catch { copyFileSync(from, to + '.part'); renameSync(to + '.part', to); } };
    rmSync(join(dir, 'footage.mp4'), {force: true});
    await until('words.json'); await until('faces.json');
    for (const f of ['words.json', 'faces.json']) copyFileSync(join(pre, f), join(dir, f));
    footage = (async () => {
      await until('done');
      const source = `projects/${project}/raw/${take}`, named = (file, change) => { const data = json(file); change(data); writeFileSync(file, JSON.stringify(data, null, 1) + '\n'); };
      named(join(pre, 'edit/edl.json'), d => { d.source = source; }); named(join(pre, 'edit/words.json'), d => { d.source = source; }); named(join(pre, 'words.json'), d => { d.source = source; });
      rmSync(join(dir, 'edit'), {recursive: true, force: true}); cpSync(join(pre, 'edit'), join(dir, 'edit'), {recursive: true});
      for (const f of ['words.json', 'faces.json']) copyFileSync(join(pre, f), join(dir, f));
      move(join(pre, 'footage.mp4'), join(dir, 'footage.mp4'));      // last: the pictures wait for this file
      const log = readFileSync(join(pre, 'log.txt'), 'utf8');
      rmSync(pre, {recursive: true, force: true});
      return log;
    })();
    footage.catch(() => {});
  }

  let specFile = spec && resolve(spec);
  if (!specFile) { specFile = join(dir, 'template-spec.json'); writeFileSync(specFile, '{}'); }
  const plan = json(specFile), only = Array.isArray(plan?.only) ? plan.only.map(n => `scene-${Number(n)}`) : null;
  const board = join(dir, 'storyboard.json'), before = only && existsSync(board) ? readFileSync(board, 'utf8') : null;
  const built = spawnSync(process.execPath, [script('template.mjs'), 'talking-head', specFile, project], {encoding: 'utf8', cwd: root});
  if (built.status !== 0) throw Error(`Adding the graphics failed.\n${(built.stderr || built.stdout || '').trim()}`);
  const drawn = !withPictures ? null : new Promise(ok => { let text = ''; const child = spawn(process.execPath, [script('frames.mjs'), project, '--scenes', '--footage-soon'], {stdio: ['ignore', 'pipe', 'pipe'], cwd: root});
    child.stdout.on('data', d => text += d); child.stderr.on('data', d => text += d); child.on('close', status => ok({status, text})); });
  let cut = null;
  if (only?.length) {
    // One wrong name would stop the whole video from playing, so a scene goes in only when the storyboard is sound with it.
    cut = await footage;
    const problems = problemsOf(readStoryboard(project));
    if (problems.length) { if (before === null) rmSync(board, {force: true}); else writeFileSync(board, before); throw Error(`Nothing was added. Fix this and send the scene again:\n- ${problems.join('\n- ')}`); }
  }
  // Said the moment the storyboard is written: the worker shows it to the user then, before the footage and pictures are done.
  console.log(`\n— Adding the graphics\n${built.stdout.trim()}`);
  cut ??= await footage; if (cut) console.log(cut.trimEnd());
  if (only?.length) {
    await preview(project, only);      // findings are for whoever planned the scene to fix: the scene is saved either way
    // Scenes the live player cannot show whole (effects, transitions) and whose clip is not there or is of an earlier
    // version, the ones just sent first: the worker draws them after this, for as long as nothing else is waiting.
    const draw = toDraw(readStoryboard(project), only, id => json(join(dir, 'out/sections', id + '.json'))?.key);
    writeFileSync(join(dir, 'out/scene-draw.json'), JSON.stringify(draw) + '\n');
  }
  if (drawn) {
    const pictures = await drawn;
    console.log(`\n— Drawing the scenes\n${pictures.text.trim()}`);
    if (pictures.status !== 0) throw Error('Drawing the scenes failed.');
  }
} catch (error) { console.error(error.message); process.exitCode = 1; }
