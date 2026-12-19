#!/usr/bin/env node
// The best frames of a finished video for a thumbnail, on one numbered sheet to pick from.
//   node pipeline/thumbnails.mjs <project> [--count 12]        4 to 24 frames
// Measures moments spread over the whole of projects/<project>/out/cut.mp4 (pipeline/thumbnails.py: sharpness, movement,
// light, a face), scores them, and keeps the best that are spread over the video. Writes projects/<project>/out/thumbnails/:
//   01.jpg … NN.jpg    the chosen frames at the video's full size, numbered in the order they come in the video
//   sheet.jpg          all of them on one sheet, each labelled with its number and its time
//   thumbnails.json    for each number: its time, its scores and, in a few plain words, why it is there
// The shortlist is mechanical. Which frame becomes the thumbnail is a judgment, and stays with whoever picks: look at the
// sheet and say a number. "Number 7" is out/thumbnails/07.jpg; there is no second command.
// A second run replaces the folder, so no number of an earlier run stays behind. Nothing else in the project is touched.
import {spawn, spawnSync} from 'node:child_process';
import {existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {lockProject} from './lock.mjs';
import {sheetArgs} from './sheet.mjs';
import {effectsPython, root} from './tools.mjs';

export const MIN_COUNT = 4, MAX_COUNT = 24, DEFAULT_COUNT = 12;
/** The most moments of a video that are measured, however long it is: a long video stays quick. */
const SAMPLES = 240;
const FACE_MODEL = join(root, 'library/models/yunet/face_detection_yunet_2026may.onnx');
const USAGE = `Usage: node pipeline/thumbnails.mjs <project> [--count ${DEFAULT_COUNT}]   (${MIN_COUNT} to ${MAX_COUNT} frames; a folder name inside projects/)`;

// How a frame is scored. Each part runs from 0 to 1 and comes from one thing pipeline/thumbnails.py measured:
//   sharp    √(its sharpness / the video's 90th-percentile sharpness), at most 1. Against the video's own sharp frames,
//            so a soft recording still has a best frame; the root keeps a page of small text from burying a face.
//   steady   1 while it moves no more than the video's calm moments (the 10th percentile of movement, at least 0.01),
//            falling to 0 at four times that: the middle of a transition or a fast move.
//   face     the largest face's share of the frame / 0.05, at most 1; 0 with no face.
//   light    its contrast / 0.2, at most 1, times the share of the picture that is neither nearly black nor nearly white.
//   score  = 0.30 sharp + 0.30 steady + 0.25 face + 0.15 light
// A blank frame (nearly one flat tone, or nearly all black or all white) is never offered while the video has a clearer
// one, whatever it scores. A video that is plain from end to end (text on a quiet backdrop) still gets its frames, and
// the sheet says they are plain; only a picture of one single tone has nothing to offer.
const WEIGHTS = {sharp: .3, steady: .3, face: .25, light: .15};
const CALM_FLOOR = .01, FULL_FACE = .05, FULL_CONTRAST = .2, FLAT = .05, CLIPPED = .97, ONE_TONE = .01;
/** A moment this far from the one measured before it (0..1) starts a new scene. */
const NEW_SCENE = .12;
/** Two picks are never closer than this, in seconds: closer is the same moment. */
const MIN_GAP = 1;

const clamp = x => Math.max(0, Math.min(1, x));
const percentile = (values, p) => { const v = [...values].sort((a, b) => a - b); return v.length ? v[Math.min(v.length - 1, Math.floor(p * v.length))] : 0; };

/**
 * Scores the measured moments (in the order they come in the video) and says which scene each is in.
 * Returns them with `scores` (the four parts), `score`, `scene` (a number, from 0) and `blank`.
 */
export function scoreFrames(frames) {
  const sharpest = Math.max(1e-6, percentile(frames.map(f => f.sharpness), .9));
  const calm = Math.max(CALM_FLOOR, percentile(frames.map(f => f.motion), .1));
  let scene = 0;
  return frames.map((f, i) => {
    if (i > 0 && f.change > NEW_SCENE) scene++;
    const blank = f.contrast < FLAT || f.dark > CLIPPED || f.bright > CLIPPED;
    const scores = {
      sharp: clamp(Math.sqrt(f.sharpness / sharpest)),
      steady: clamp(1 - (f.motion - calm) / (3 * calm)),
      face: f.face ? clamp(f.face.area / FULL_FACE) : 0,
      light: blank ? 0 : clamp(f.contrast / FULL_CONTRAST) * clamp(1 - f.dark - f.bright),
    };
    const score = Object.entries(WEIGHTS).reduce((sum, [part, weight]) => sum + weight * scores[part], 0);
    return {...f, scene, blank, scores, score};
  });
}

/**
 * The shortlist: the `count` best of the scored moments, spread over the video, in the order they come in it.
 * - Two picks are at least a gap apart: one second, or for a long video the time `count` picks would need to cover half of it.
 * - The places are given out in rounds, and a round gives each scene one more place (its best frame left): every scene
 *   has its first place before any scene has a second, so one scene cannot take them all and none is passed over
 *   while there are places for it. A scene with no frame left to give sits a round out.
 * Fewer than `count` come back when the video has fewer moments that far apart.
 * Blank moments are left out; when every moment is blank, the ones that are not a single tone stand in for them.
 */
export function pickFrames(scored, count, duration = 0) {
  const clear = scored.filter(f => !f.blank);
  const usable = (clear.length ? clear : scored.filter(f => f.contrast >= ONE_TONE)).sort((a, b) => b.score - a.score || a.t - b.t);
  const gap = Math.max(MIN_GAP, duration / (2 * count));
  const chosen = [], taken = new Map();
  // In round n a scene may hold n places. A round that adds nothing means no frame left is far enough from the picks.
  for (let places = 1, added = true; added && chosen.length < count; places++) {
    added = false;
    for (const f of usable) {
      if (chosen.length >= count) break;
      if ((taken.get(f.scene) ?? 0) >= places || chosen.some(c => Math.abs(c.t - f.t) < gap)) continue;
      chosen.push(f); taken.set(f.scene, (taken.get(f.scene) ?? 0) + 1); added = true;
    }
  }
  return chosen.sort((a, b) => a.t - b.t);
}

/** Why a frame is on the sheet, in a few plain words. */
export function reasonFor({scores, face, blank}) {
  if (blank) return 'a plain picture: the video has none with more in it';
  const why = [];
  if (scores.sharp >= .75) why.push('sharp');
  if (scores.steady >= .75) why.push('steady');
  if (face) why.push(scores.face >= .5 ? 'face in frame' : 'small face in frame');
  if (scores.light >= .75) why.push('good contrast');
  return why.join(', ') || 'the best frame of its part of the video';
}

/** `<project> [--count N]`, checked: the project is a folder name, the count a whole number in range. */
export function readArgs(argv) {
  const [project, ...rest] = argv;
  if (!/^[a-z0-9][a-z0-9-]*$/.test(project ?? '')) throw Error(USAGE);
  let count = DEFAULT_COUNT;
  if (rest.length) {
    if (rest.length !== 2 || rest[0] !== '--count') throw Error(USAGE);
    count = /^[0-9]{1,2}$/.test(rest[1]) ? Number(rest[1]) : NaN;
    if (!(count >= MIN_COUNT && count <= MAX_COUNT)) throw Error(`--count takes a whole number from ${MIN_COUNT} to ${MAX_COUNT} (default ${DEFAULT_COUNT}); "${rest[1]}" is not one.`);
  }
  return {project, count};
}

const two = n => String(n).padStart(2, '0');
const run = (command, args) => new Promise((ok, bad) => spawn(command, args, {stdio: 'inherit'}).on('error', bad).on('close', ok));

/** Measures, chooses and writes the shortlist of `project`'s finished video. Returns what thumbnails.json holds. */
export async function thumbnails(project, count = DEFAULT_COUNT) {
  const dir = join(root, 'projects', project), out = join(dir, 'out'), video = join(out, 'cut.mp4');
  if (!existsSync(dir)) throw Error(`No project "${project}" in projects/.`);
  if (!existsSync(video)) throw Error(`The video of "${project}" must be made first: there is no projects/${project}/out/cut.mp4 to pick frames from yet.`);
  // The project's render lock is held from here to the end, as make and trim hold it. While a make (or another run of this
  // command) holds it, this stops at once and says who does; a make that starts meanwhile waits for this to finish. So
  // nothing else writes in out/ while the frames are taken, and two runs never share the folder they are written to.
  const release = await lockProject(project, {wait: false});

  // Everything is written beside the folder and moved in at the end: a run that fails leaves an earlier shortlist whole.
  const fresh = join(out, '.thumbnails-new'), final = join(out, 'thumbnails');
  try {
    rmSync(fresh, {recursive: true, force: true}); mkdirSync(fresh, {recursive: true});
    const measured = join(fresh, 'measured.json');
    const measure = spawnSync(effectsPython(), [join(root, 'pipeline/thumbnails.py'), video, measured, FACE_MODEL, '--samples', String(SAMPLES)], {stdio: 'inherit'});
    if (measure.error) throw Error(`Could not start measuring the video: ${measure.error.message}`);
    if (measure.status !== 0) throw Error('The video could not be measured (see above).');
    const {frames, duration, fps, width, height} = JSON.parse(readFileSync(measured, 'utf8'));
    rmSync(measured);
    const picks = pickFrames(scoreFrames(frames), count, duration);
    if (!picks.length) throw Error('No frame of this video can be offered: every moment measured is one flat tone, with nothing in it to see.');

    // Each pick at the video's full size. Asking for half a frame before its time gets exactly that frame: ffmpeg starts at the first frame at or after the time asked for.
    const shots = picks.map((f, i) => ({...f, number: i + 1, file: `${two(i + 1)}.jpg`}));
    for (let i = 0; i < shots.length; i += 4) {
      const done = await Promise.all(shots.slice(i, i + 4).map(f => run('ffmpeg', ['-v', 'error', '-y', '-ss', Math.max(0, (f.frame - .5) / fps).toFixed(6), '-i', video, '-frames:v', '1', '-q:v', '2', join(fresh, f.file)])));
      const failed = shots.slice(i, i + 4).find((f, n) => done[n] !== 0 || !existsSync(join(fresh, f.file)));
      if (failed) throw Error(`The frame at ${failed.t.toFixed(2)} s could not be taken from the video (ffmpeg could not write ${failed.file}).`);
    }
    // The sheet is made from those very files, so a tile is always the picture its number names.
    const cols = shots.length > 12 ? 6 : 4, sheet = sheetArgs(shots.map(f => join(fresh, f.file)), shots.map(f => `${two(f.number)}  ${f.t.toFixed(1)}s`), join(fresh, 'sheet.jpg'), {cols, width: shots.length > 12 ? 300 : 360, size: 34});
    if (spawnSync('ffmpeg', sheet, {stdio: 'inherit'}).status !== 0) throw Error('Could not write the sheet of thumbnail frames.');

    const round = x => Math.round(x * 100) / 100;
    const result = {
      made: Date.now(), video: 'out/cut.mp4', duration, width, height, asked: count, measured: frames.length, sheet: 'sheet.jpg',
      frames: shots.map(f => ({number: f.number, file: f.file, t: f.t, score: round(f.score), scores: Object.fromEntries(Object.entries(f.scores).map(([part, value]) => [part, round(value)])), reason: reasonFor(f)})),
    };
    writeFileSync(join(fresh, 'thumbnails.json'), JSON.stringify(result, null, 1) + '\n');
    rmSync(final, {recursive: true, force: true});
    renameSync(fresh, final);
    return result;
  } finally { rmSync(fresh, {recursive: true, force: true}); release(); }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    const {project, count} = readArgs(process.argv.slice(2));
    const {frames, measured, duration} = await thumbnails(project, count);
    console.log(`Thumbnail frames: projects/${project}/out/thumbnails/ (the best ${frames.length} of ${measured} moments measured)`);
    for (const f of frames) console.log(`  ${two(f.number)}   ${f.t.toFixed(2).padStart(7)} s   score ${f.score.toFixed(2)}   ${f.reason}`);
    if (frames.length < count) console.log(`Only ${frames.length} of the ${count} asked for: a ${duration.toFixed(1)} s video has no more moments far enough apart to be different pictures.`);
    console.log(`Sheet: projects/${project}/out/thumbnails/sheet.jpg`);
    const last = frames.at(-1);
    console.log(`Look at the sheet and pick a number. The shortlist is measured (sharp, steady, well lit, a face); the pick is a judgment. Number ${last.number} is out/thumbnails/${last.file}, at the video's full size.`);
  } catch (error) { console.error(error.message); process.exitCode = 1; }
}
