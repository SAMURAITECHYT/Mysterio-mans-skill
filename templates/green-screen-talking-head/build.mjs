// Green screen talking head: two upright videos become one. The background video fills the frame; the speaker is cut out of
// their room and stands in the bottom right corner, with no box and no border, and their words come up one at a time in the
// free space beside the face. No green screen is needed to film it: the person is found by the library's own cut-out.
// The speaker is laid over the background here, when the project is built, so footage.mp4 already is the finished picture:
// the storyboard page plays exactly what the video will show, and everything the pipeline does to footage works on it.
// How to film for it, what each field does and what happens to a background that is too short or too long: README.md.
import {spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {closeSync, copyFileSync, existsSync, mkdirSync, openSync, readFileSync, readSync, renameSync, rmSync, statSync, writeFileSync} from 'node:fs';
import {cpus} from 'node:os';
import {join} from 'node:path';
import {sectionsOf} from '../../pipeline/sections.js';

const ID = 'green-screen-talking-head', W = 1080, H = 1920, FPS = 30;
const FACE = {size: .31, x: .71, y: .79};      // the face in the finished frame (0..1): how wide it is and where its middle sits, on the right; mirrored on the left
const BIGGEST = 1.3;                           // a take is never enlarged more than this: the picture goes soft
const EDGE = 76;                               // a phone taller than 9:16 trims about 56 px off each side of the frame: the words stay clear of that
const FEATHER = 10;                            // px over which the straight edge fades where the take itself cut off an arm or a shoulder
const HOLD = 1.5;                              // a background this much too short (seconds) waits on its last frame; a shorter one starts again
const WORDS = {middle: 1555, height: 170, button: 945, air: 16};      // the captions' lane: its height in the frame, and the app's buttons on the right
const r3 = x => Math.round(x * 1000) / 1000, clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const bare = s => String(s ?? '').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
const median = list => { const s = [...list].sort((a, b) => a - b); return s[Math.floor(s.length / 2)]; };
const isFace = frame => typeof frame[1] === 'number';

/** Where a new shot starts in the take (frame numbers, 0 first): the picture changes all at once and the face is somewhere else
 *  after it. `seen` is cutout.py's: [change, cx, cy, w, h] for each frame, [change, null] where there is no face. */
export function shotsOf(seen) {
  const starts = [0], around = (i, n) => seen.slice(Math.max(1, i - n), i).concat(seen.slice(i + 1, i + 1 + n)).map(f => f[0]);
  for (let i = 1; i < seen.length; i++) {
    if (!(seen[i][0] > 6 && seen[i][0] > 4 * median(around(i, 6)))) continue;
    const before = seen.slice(Math.max(starts.at(-1), i - 6), i).filter(isFace), after = seen.slice(i, i + 6).filter(isFace);
    if (!before.length || !after.length) { starts.push(i); continue; }
    const [a, b] = [before, after].map(list => [1, 2, 3].map(n => median(list.map(f => f[n]))));
    if (Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1]) * H / W) > .08 * b[2] || Math.abs(b[2] / a[2] - 1) > .06) starts.push(i);
  }
  return starts;
}

/** Where the whole take goes in the finished frame for one shot, so that the speaker's face has the size and the place asked
 *  for: {scale, x, y} (its top left corner, frame pixels). It holds still for the shot: a take that followed the head would
 *  make the body swim over a background that does not move. null when the shot shows no face. */
export function placeSpeaker(seen, from, to, want) {
  const faces = seen.slice(from, to).filter(isFace); if (!faces.length) return null;
  const [cx, cy, fw] = [1, 2, 3].map(n => median(faces.map(f => f[n]))), right = want.side !== 'left';
  const scale = r3(Math.min(BIGGEST, want.size / fw)), w = Math.round(W * scale), h = Math.round(H * scale);
  // The take always reaches the frame's own side and bottom, so the body is never cut off there with the background showing past it.
  const x = want.x * W - cx * w, y = Math.max(want.y * H - cy * h, H - h);
  return {scale, x: Math.round(right ? Math.max(x, W - w) : Math.min(x, 0)), y: Math.round(y)};
}

/** The face through the finished video, in the form pipeline/faces.py writes ([seconds, x, y, w, h, age]), from where it is in
 *  the take and where the take went. Smoothed inside a shot, never across a cut. */
export function trackOf(seen, shots) {
  const track = []; let last = null, seenAt = 0;
  for (const shot of shots) for (let i = shot.from; i < shot.to; i++) {
    if (i % 2) continue;
    const near = seen.slice(Math.max(shot.from, i - 3), Math.min(shot.to, i + 4)).filter(isFace);
    if (near.length) {
      const [cx, cy, fw, fh] = [1, 2, 3, 4].map(n => near.reduce((sum, f) => sum + f[n], 0) / near.length), at = (v, size, from) => (v * size * shot.scale + from) / size;
      last = [at(cx - fw / 2, W, shot.x), at(cy - fh / 2, H, shot.y), fw * shot.scale, fh * shot.scale].map(v => Math.round(v * 1e4) / 1e4); seenAt = i / FPS;
    }
    if (last) track.push([r3(i / FPS), ...last, Math.round((i / FPS - seenAt) * 100) / 100]);
  }
  return track;
}

/** The lane the captions stay in: beside the face, as far as the face ever comes towards it. null when it is too narrow for words. */
export function captionLane(track, side) {
  const right = side !== 'left', edges = track.map(([, x, , w]) => (right ? x - .18 * w : x + 1.18 * w) * W).sort((a, b) => right ? a - b : b - a);
  const inner = edges[Math.floor(edges.length * .01)], from = right ? EDGE : inner + WORDS.air, to = right ? inner - WORDS.air : WORDS.button;
  return to - from < 240 ? null : {x: Math.round(from), y: WORDS.middle - WORDS.height / 2, width: Math.round(to - from), height: WORDS.height};
}

/** Which frame of the background is under each frame of the video. `length`: how many frames the background has; `start`: the
 *  frame it starts on; `beats`: [{at, from, to}] in frames, each a part of the background that starts at that moment of the
 *  video and waits on its last frame until the next. Returns {frames, ending}: what happens when the background runs out. */
export function underFrames(count, length, {start = 0, beats = []} = {}) {
  const frames = [], left = length - start;
  if (beats.length) {
    const parts = beats[0].at > 0 ? [{at: 0, from: start, to: Math.max(start + 1, beats[0].from > start ? beats[0].from : length)}, ...beats] : beats;
    parts.forEach((part, n) => { for (let i = part.at; i < (parts[n + 1]?.at ?? count); i++) frames.push(Math.min(part.from + i - part.at, part.to - 1)); });
    return {frames, ending: 'beats'};
  }
  const ending = left >= count ? 'cut' : length === 1 ? 'still' : count - left <= HOLD * FPS ? 'hold' : 'again';
  for (let i = 0; i < count; i++) frames.push(start + (ending === 'again' ? i % left : Math.min(i, left - 1)));
  return {frames, ending};
}

/** When each beat starts and which part of the background it shows, in frames. "says" is matched as it sounds, in order, across
 *  word boundaries ("ContentSkills" is heard as "content skills"). */
export function beatsOf(beats, words, count, length) {
  let cursor = 0;
  const heard = () => words.map(w => `${w.start.toFixed(1)} ${w.text}`).join(' | ');
  const hear = phrase => {
    const want = bare(phrase);
    for (let i = cursor; want && i < words.length; i++) {
      let got = '', j = i; while (j < words.length && got.length < want.length) got += bare(words[j++].text);
      if (got.startsWith(want) && bare(words[i].text)) { cursor = j; return words[i].start; }
    }
    return null;
  };
  const list = beats.map((beat, i) => {
    const name = `Beat ${i + 1}`, at = typeof beat.at === 'number' ? beat.at : beat.says ? hear(beat.says) : null;
    if (at === null) throw Error(`${name}: ${beat.says ? `could not hear "${beat.says}" after the beat before it` : 'it needs "says" (the first words said when it comes up) or "at" (seconds into the video)'}. The words: ${heard()}`);
    if (!(beat.from >= 0 && Math.round(beat.from * FPS) < length)) throw Error(`${name}: "from" is where that part starts in the background, in seconds from 0 to ${(length / FPS).toFixed(1)}. Got ${JSON.stringify(beat.from)}.`);
    if (beat.to !== undefined && !(beat.to > beat.from)) throw Error(`${name}: "to" is where that part ends in the background, later than "from" (${beat.from}). Got ${JSON.stringify(beat.to)}.`);
    return {at: i === 0 && at < .5 ? 0 : Math.round(at * FPS), from: Math.round(beat.from * FPS), to: beat.to === undefined ? null : Math.round(beat.to * FPS)};
  });
  list.forEach((beat, i) => {
    if (i && beat.at <= list[i - 1].at) throw Error(`Beat ${i + 1} starts at ${(beat.at / FPS).toFixed(2)}s, not after the beat before it. Put the beats in the order they are said.`);
    if (beat.at >= count) throw Error(`Beat ${i + 1} starts at ${(beat.at / FPS).toFixed(2)}s, after the video ends (${(count / FPS).toFixed(2)}s).`);
    const next = list[i + 1]?.from; beat.to = Math.min(length, beat.to ?? (next > beat.from ? next : length));
  });
  return list;
}

/** The speaker as the spec asks for it: {side, size, x, y}, with what is wrong said plainly. */
export function speakerOf(spec = {}) {
  const side = spec.side ?? 'right', number = (key, low, high, what) => {
    const value = spec[key]; if (value === undefined) return null;
    if (!(typeof value === 'number' && value >= low && value <= high)) throw Error(`"speaker": "${key}" is ${what}, from ${low} to ${high}. Got ${JSON.stringify(value)}.`);
    return value;
  };
  if (!['right', 'left'].includes(side)) throw Error(`"speaker": "side" is "right" or "left". Got ${JSON.stringify(side)}.`);
  return {side, size: number('size', .15, .5, 'how wide the face is, as a part of the frame\'s width') ?? FACE.size,
    x: number('x', .2, .8, 'where the middle of the face is across the frame') ?? (side === 'left' ? r3(1 - FACE.x) : FACE.x), y: number('y', .3, .9, 'where the middle of the face is down the frame') ?? FACE.y};
}

const read = file => (existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : null);
/** Which file this is, whatever its date: its length and its first and last megabyte. */
function stampOf(file) {
  const {size} = statSync(file), part = Buffer.alloc(Math.min(size, 1 << 20)), hash = createHash('sha256').update(String(size)), from = openSync(file, 'r');
  for (const at of [0, size - part.length]) { readSync(from, part, 0, part.length, at); hash.update(part); }
  closeSync(from); return hash.digest('hex').slice(0, 16);
}

/** A copy of a video that keeps its colours as red, green and blue, for cutout.py: no player's guess between them and the result. */
function rgbCopy(ctx, file, out, filters, seconds, label) {
  const [across = 0, down = 0, matrix] = String(spawnSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height,color_space', '-of', 'csv=p=0', file]).stdout).trim().split(',');
  const colours = matrix && matrix !== 'unknown' ? 'auto' : across * down >= 1280 * 720 ? 'bt709' : 'bt601';      // a file that does not say: as a player takes it
  ctx.run('ffmpeg', ['-v', 'error', '-y', '-i', file, '-map', '0:v:0', '-an', ...(seconds ? ['-t', String(seconds)] : []),
    '-vf', [...filters, `scale=in_color_matrix=${colours}:flags=bicubic+accurate_rnd+full_chroma_int+full_chroma_inp`, 'format=rgb24'].join(','), '-fps_mode', 'passthrough',
    '-c:v', 'libx264rgb', '-preset', 'veryfast', '-crf', '12', '-g', '15', out], label);
}

export default async function build(ctx) {
  const {spec, dir, project} = ctx;
  for (const [key, what] of [['video', 'the recording of someone talking'], ['background', 'the video that plays behind them']]) {
    if (typeof spec[key] !== 'string') throw Error(`The spec needs "${key}": ${what}.`);
    if (!existsSync(ctx.resolve(spec[key]))) throw Error(`"${key}": there is no file ${spec[key]}. A path in the spec is relative to the spec file.`);
  }
  const speaker = speakerOf(spec.speaker), beats = spec.beats ?? [], cutout = join(ctx.templateDir, 'cutout.py'), work = join(dir, '.green-screen');
  if (!Array.isArray(beats)) throw Error('"beats" is a list: [{"says": "the first words", "from": 0, "to": 2.4}, …].');
  mkdirSync(work, {recursive: true});
  try {
    // 1. The take: cut (silences, fillers and repeats out, the voice levelled), made 1080x1920, its words and the face in every
    //    frame. Kept as speaker.mp4 and speaker.json, so moving the speaker or changing the background does not do it again.
    const video = ctx.resolve(spec.video), take = join(dir, 'speaker.mp4'), notes = join(dir, 'speaker.json'), stamp = `${stampOf(video)}${spec.uncut ? '-uncut' : ''}`;
    const trimmed = (read(join(dir, 'edit/trims.json'))?.rounds ?? []).length > 0;
    let kept = existsSync(take) ? read(notes) : null;
    const again = !kept || kept.take !== stamp || trimmed || Boolean(spec.refresh), existing = read(join(dir, 'storyboard.json')) ?? {};
    if (again) {
      if (trimmed) console.log('The video was trimmed after it was built. This build starts from the whole take again: trim it once more if you still want to.');
      const placed = existing.template?.id === ID ? (existing.overlays ?? []).length + (existing.sounds ?? []).length : 0;
      if (placed) console.log(`The take is cut again, so its times change: the ${placed} graphic(s) and sound(s) added to this video are not carried over. Add them again on the new times.`);
      for (const old of ['edit/trims.json', 'edit/before-trims']) rmSync(join(dir, old), {recursive: true, force: true});      // they belong to the take before
      const words = spec.words ? [ctx.resolve(spec.words)] : [], theme = ['--theme', spec.theme ?? 'modern'];
      if (spec.uncut) ctx.run('node', ['pipeline/footage.mjs', project, video, ...words, ...theme, '--uncut'], 'Preparing the footage');
      else {
        ctx.run('node', ['pipeline/cut.mjs', project, video, ...words, ...(spec.cut?.drop ? ['--drop', String(spec.cut.drop)] : []), ...(spec.cut?.keep ? ['--keep', String(spec.cut.keep)] : [])], 'Cutting the recording');
        ctx.run('node', ['pipeline/footage.mjs', project, join(dir, 'edit/clean.mp4'), join(dir, 'edit/words.json'), ...theme], 'Preparing the footage');
      }
      renameSync(join(dir, 'footage.mp4'), take);
      ctx.run(ctx.python(), [cutout, 'look', take, join(work, 'seen.json')], 'Finding the speaker');
      kept = {take: stamp, seen: read(join(work, 'seen.json')).frames}; writeFileSync(notes, JSON.stringify(kept));
    }
    const {seen} = kept, count = seen.length, words = read(join(dir, 'words.json'))?.words ?? [];

    // 2. Where the speaker goes, shot by shot: after a jump cut the face is back in its place.
    const starts = shotsOf(seen), shots = starts.map((from, i) => ({from, to: starts[i + 1] ?? count})).map(shot => ({...shot, ...placeSpeaker(seen, shot.from, shot.to, speaker)}));
    const first = shots.find(shot => shot.scale); if (!first) throw Error('No face was found in the recording. Film yourself facing the camera, with your whole face in the picture.');
    shots.forEach((shot, i) => { if (!shot.scale) { const {scale, x, y} = shots[i - 1] ?? first; Object.assign(shot, {scale, x, y}); } });      // nobody in this shot: it stays where the last one was
    const track = trackOf(seen, shots), lane = spec.captions === false ? null : captionLane(track, speaker.side);
    if (spec.captions !== false && !lane) throw Error(`The speaker is too large or too near the middle for captions beside the face. Give "speaker" a smaller "size" (now ${speaker.size}) or move it out with "x" (now ${speaker.x}), or leave the captions out with "captions": false.`);

    // 3. The background: upright, at the video's frame rate, without its sound.
    const under = join(work, 'background.mp4'), from = spec.backgroundStart ?? 0;
    if (!(typeof from === 'number' && from >= 0)) throw Error(`"backgroundStart" is where the background starts, in seconds. Got ${JSON.stringify(from)}.`);
    rgbCopy(ctx, ctx.resolve(spec.background), under, [`fps=${FPS}`, `scale=${W}:${H}:force_original_aspect_ratio=increase`, `crop=${W}:${H}`, 'setsar=1'], beats.length ? null : from + count / FPS + 1, 'Preparing the background');
    const length = Number(String(spawnSync('ffprobe', ['-v', 'error', '-count_packets', '-select_streams', 'v:0', '-show_entries', 'stream=nb_read_packets', '-of', 'csv=p=0', under]).stdout).trim().split(',')[0]);
    if (!(length > 0)) throw Error(`"background": ${spec.background} has no picture in it.`);
    if (Math.round(from * FPS) >= length) throw Error(`"backgroundStart" (${from}s) is after the background ends (${(length / FPS).toFixed(1)}s).`);
    const parts = beatsOf(beats, words, count, length), {frames, ending} = underFrames(count, length, {start: Math.round(from * FPS), beats: parts});

    // 4. The speaker over the background, with the take's own sound.
    const jobs = clamp(Number(process.env.CONTENTSKILLS_COMPOSITORS) || cpus().length - 2, 1, 8), out = join(work, 'footage.mp4'), person = join(work, 'take.mp4');
    rgbCopy(ctx, take, person, ['null'], null, 'Preparing the recording');
    writeFileSync(join(work, 'plan.json'), JSON.stringify({take: person, background: under, sound: take, out, fps: FPS, width: W, height: H, frames, shots, feather: FEATHER, jobs, threads: Math.max(1, Math.floor(cpus().length / jobs)),
      band: lane ? [lane.x, lane.y, lane.width, lane.height] : [100, 1440, 880, 230]}));
    console.log(`Cutting the speaker out of ${(count / FPS).toFixed(1)}s of video and laying them over the background …`);
    ctx.run(ctx.python(), [cutout, 'lay', join(work, 'plan.json')], 'Laying the speaker over the background');
    renameSync(out, join(dir, 'footage.mp4'));
    if (!spec.uncut) copyFileSync(join(dir, 'footage.mp4'), join(dir, 'edit/clean.mp4'));      // a trim in the editor cuts this file, and the footage is made from it again
    const low = n => Math.min(...track.map(t => t[n])), high = (n, size) => Math.max(...track.map(t => t[n] + t[size])), bounds = {x: low(1), y: low(2)};
    const duration = r3(count / FPS);
    writeFileSync(join(dir, 'faces.json'), JSON.stringify({duration, fps: FPS, width: W, height: H, track, bounds: {...bounds, w: r3(high(1, 3) - bounds.x), h: r3(high(2, 4) - bounds.y)}, captionBand: read(`${out}.json`)}));

    // 5. The storyboard. Built again for the same take, it keeps what was added to it since (graphics, sounds, music).
    const added = !again && existing.template?.id === ID ? existing : {};
    const {captions: _, captionPlacement: __, ...rest} = added;
    // The shots by name, cut where the background changes and where a sentence ends, so every picture on the storyboard page is its own shot's.
    const named = sectionsOf({footage: {duration}, transitions: parts.map(part => ({at: part.at / FPS}))}, {words}).map(({id, title, start, end}) => ({id, title, start, end}));
    writeFileSync(join(dir, 'storyboard.json'), JSON.stringify({
      zooms: [], effects: [], transitions: [], overlays: [], sections: named, ...rest, title: spec.title ?? added.title ?? project, theme: spec.theme ?? added.theme ?? 'modern',
      ...(lane ? {captions: spec.captions ?? added.captions ?? 'outline-word', captionPlacement: lane} : {}),
      footage: {...(added.footage ?? {}), file: 'footage.mp4', duration, ...(spec.uncut ? {uncut: true} : {})},
      template: {id: ID, side: speaker.side},
    }, null, 2) + '\n');

    // One picture a section, so the storyboard page shows the finished look in its row of shots at once (a few seconds).
    try { ctx.run('node', ['pipeline/frames.mjs', project, '--scenes'], 'Drawing the scenes'); }
    catch (error) { console.log(`The video is built, but its scene pictures could not be drawn (${error.message}). Draw them with the "frames" job, or: npm run frames ${project} -- --scenes`); }

    const seconds = n => `${(n / FPS).toFixed(1)}s`, wide = median(shots.map(shot => shot.scale));
    for (const [i, part] of parts.entries()) { const until = parts[i + 1]?.at ?? count, waits = until - part.at - (part.to - part.from); console.log(`${(part.at / FPS).toFixed(2).padStart(6)}s  background ${seconds(part.from)} to ${seconds(Math.min(part.to, part.from + until - part.at))}${waits > 3 ? `, then its last frame for ${seconds(waits)}` : ''}`); }
    console.log(`${seconds(count)} of video. ${{still: 'The background is a still picture.', cut: `The background is long enough: it stops when the speaker does.`, hold: `The background is ${seconds(count - length + Math.round(from * FPS))} shorter than the video: its last frame stays up to the end.`,
      again: `The background is shorter than the video (${seconds(length - Math.round(from * FPS))}): it plays again from its start.`, beats: `The background follows the words, ${parts.length} parts.`}[ending]}${ending === 'still' ? '' : ' Its own sound is left out.'}`);
    if (shots.length > 1) console.log(`${shots.length} shots in the recording: the face is put back in its place after each cut.`);
    if (wide >= BIGGEST) console.log('The speaker is small in the recording, so they are smaller here than asked: film closer, head and shoulders, for a sharp picture.');
  } finally { rmSync(work, {recursive: true, force: true}); }
}
