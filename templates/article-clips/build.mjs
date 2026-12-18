// Article clips: a talking head explains a piece of news and shows the receipts. Real screenshots of the articles, posts and
// pages come up as white sheets on near-black, and the words that matter are marked while they are said. The speaker is
// full frame for the hook and for each "number two", in the bottom half while a source is read, and gone for a moment when
// a whole page or a pile of posts takes the screen. Hard cuts, no zooms, no music: the change of layout is the pace.
// The rules it follows and the measurements it was taken from are in README.md.
import {spawnSync} from 'node:child_process';
import {copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import {extname, join} from 'node:path';
import {quoteMarks} from '../../library/_shared/quote-marks.js';

const INK = '#121213';                                        // the ground behind every sheet
const TAG = {x: 60, y: 222};                                  // "02 | THE PAY", just under the app's top bar
const HEAD = {x: 60, y: 226, high: 200, width: 960, max: 340, smallest: 54};           // a clipping above the speaker's head, and how small its type may get
const SPLIT = {x: 60, y: 304, width: 960, height: 358};       // a clipping over the speaker, who fills the bottom half
const PAGE = {x: 40, y: 330, width: 1000, height: 900};       // a page that takes the whole screen
const STACK = {                                               // posts fanned out, the last one in front
  1: [{x: 150, y: 330, width: 780, height: 960, tilt: -1}],
  2: [{x: 40, y: 260, width: 620, height: 780, tilt: -4}, {x: 270, y: 470, width: 730, height: 880, tilt: 2}],
  3: [{x: 36, y: 250, width: 560, height: 760, tilt: -4}, {x: 480, y: 320, width: 550, height: 760, tilt: 4}, {x: 190, y: 500, width: 700, height: 870, tilt: -1}],
};
const REEL = {fps: 15, split: 430, page: 1060};               // a clip on a sheet: pictures a second, and how tall it may be
const LABEL = 62;                                             // the source's tab under a sheet
const WHOLE = {x: 0, y: 0, width: 1080, height: 1920};         // a sheet that takes the screen is laid out on the whole frame
const LEAD = .08;                                             // a picture arrives two frames before its word
const FACE = 'library/themes/editorial/fonts/files/Newsreader-Variable.ttf';   // a headline of the user's own: a news site's black serif, with a round 3 (a flat-topped one reads as a 5 on a phone)
const SHOWS = ['clip', 'word', 'bar', 'stack', 'split', 'page', 'stat', 'talk'];
const HALF = new Set(['split', 'stat']), FULL = new Set(['page', 'stack']);      // the rest show the speaker full frame

const bare = s => String(s ?? '').toLowerCase().normalize('NFKD').replace(/[^\p{L}\p{N}]/gu, '');
const r3 = x => Math.round(x * 1000) / 1000, clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const bounds = boxes => { const x = Math.min(...boxes.map(b => b.x)), y = Math.min(...boxes.map(b => b.y)); return {x, y, width: Math.max(...boxes.map(b => b.x + b.width)) - x, height: Math.max(...boxes.map(b => b.y + b.height)) - y}; };
const middle = list => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)];

/** The lines of text of a capture: words side by side, split where a gap says "another column". */
function linesOf(words) {
  const rows = [];
  for (const w of words) {
    const row = rows.find(r => Math.abs(r.y + r.height / 2 - (w.y + w.height / 2)) < Math.min(r.height, w.height) * .5 && w.x - (r.x + r.width) < w.height * 2 && r.x - (w.x + w.width) < w.height * 2);
    if (row) { Object.assign(row, bounds([row, w])); row.type = Math.max(row.type, w.height); } else rows.push({x: w.x, y: w.y, width: w.width, height: w.height, type: w.height});
  }
  return rows;
}

/**
 * The part of a screenshot a sheet of this shape shows, so that the marked words are in it and can be read on a phone:
 * the column the passage sits in, no wider than it needs to be, its edges between two lines of text.
 */
function viewOf(picture, boxes, width, height) {
  const passage = bounds(boxes), type = middle(boxes.map(b => b.height)), lines = linesOf(picture.words ?? []);
  const around = lines.filter(l => l.x < passage.x + passage.width && l.x + l.width > passage.x), near = around.filter(l => l.type > type * .6 && l.type < type * 1.7 && l.y + l.height > passage.y - type * 6 && l.y < passage.y + passage.height + type * 6);
  const column = bounds(near.length ? near : boxes), pad = type * .7;
  // Lines of text between 36 px and 92 px tall on the frame: a narrow column is not blown up, a wide one is not shown whole.
  let w = clamp(column.width + 2 * pad, type * width / 92, Math.max(type * width / 36, passage.width + 2 * pad));
  w = Math.min(picture.width, Math.max(w, (passage.height + type * 1.2) * width / height));
  const h = Math.min(picture.height, w * height / width);
  let x = column.x - pad;
  if (passage.x + passage.width + pad > x + w) x = passage.x + passage.width + pad - w;
  let y = passage.y + passage.height / 2 - h * .5;
  // Neither edge cuts through a line when there is a place near the middle where that is so; the top one matters most.
  const cuts = edge => around.filter(l => edge > l.y + l.height * .06 && edge < l.y + l.height * .94).length;
  const score = top => Math.abs(top - y) / type + 4 * cuts(top) + 2 * cuts(top + h);
  const tops = around.flatMap(l => [l.y - type * .12, l.y + l.height, l.y + l.height + type * .12 - h]).filter(top => top >= 0 && top <= passage.y && top + h >= passage.y + passage.height);
  if (tops.length) y = tops.reduce((best, top) => (score(top) < score(best) ? top : best));
  return {x: Math.round(clamp(x, 0, picture.width - w)), y: Math.round(clamp(y, 0, Math.max(0, picture.height - h))), width: Math.round(w), height: Math.round(h)};
}
const wider = (view, picture, by = 1.12) => {
  const width = Math.min(picture.width, view.width * by), height = Math.min(picture.height, view.height * width / view.width);
  return {x: Math.round(clamp(view.x - (width - view.width) / 2, 0, picture.width - width)), y: Math.round(clamp(view.y - (height - view.height) / 2, 0, picture.height - height)), width: Math.round(width), height: Math.round(height)};
};

export default async function build(ctx) {
  const {spec, dir, project} = ctx, sources = spec.sources ?? {};
  // A headline the user wrote is a source of its own (no name in "sources" has an underscore).
  const beats = (spec.beats ?? []).map((beat, i) => (beat.show === 'clip' && beat.headline ? {...beat, source: `headline_${i + 1}`} : beat));
  if (!spec.video) throw Error('The spec needs "video": the recording (cut it first with npm run cut, or add "uncut": true for a clip that is already edited).');
  if (!beats.length) throw Error(`The spec needs "beats": what is on screen, in order. Each has a "show" (${SHOWS.join(', ')}) and, after the first, the words it starts on ("says").`);
  beats.forEach((beat, i) => {
    const name = `Beat ${i + 1}`, cards = beat.show === 'stack' ? beat.cards ?? [] : ['clip', 'split', 'page'].includes(beat.show) ? [beat] : [];
    if (!SHOWS.includes(beat.show)) throw Error(`${name}: "show" must be one of ${SHOWS.join(', ')}, not "${beat.show ?? ''}".`);
    if (beat.show === 'stack' && !STACK[cards.length]) throw Error(`${name}: a stack takes one to three "cards", each with a "source".`);
    if (beat.headline) {
      const said = String(beat.headline), tab = bare(beat.label), named = Object.values(sources).filter(source => !source.clip).map(source => bare(String(source.label ?? '').split('·')[0])).filter(Boolean);
      if (beat.show !== 'clip') throw Error(`${name}: "headline" is for "clip", not "${beat.show}".`);
      if (spec.beats[i].source) throw Error(`${name}: give "source" (the article's own headline) or "headline" (words of yours), not both.`);
      if (/\p{Extended_Pictographic}/u.test(said)) throw Error(`${name}: a headline has no emoji. Take it out of "${said}".`);
      if (tab && named.some(site => tab.startsWith(site))) throw Error(`${name}: "${said}" is your own line, so its tab cannot say "${beat.label}", the name of a source. Use your name or handle (and credit a page of your own by what it is: "The guide · your name").`);
      if (!tab) throw Error(`${name}: your own headline needs "label", the name on its tab ("Your Name"). The date is added to it.`);
    } else for (const card of cards) if (!sources[card.source]) throw Error(`${name}: there is no source "${card.source ?? ''}" in "sources" (there is: ${Object.keys(sources).join(', ') || 'none'}).`);
    for (const card of cards) if (sources[card.source]?.clip) {
      if (beat.show !== 'split' && beat.show !== 'page') throw Error(`${name}: "${card.source}" is a moving clip. Show it with "split" or "page", not "${beat.show}".`);
      if (card.marks?.length) throw Error(`${name}: "${card.source}" is a moving clip, so nothing on it can be marked. Leave "marks" out.`);
    }
    if (beat.crop && !['x', 'y', 'width', 'height'].every(key => beat.crop[key] === undefined || (beat.crop[key] >= 0 && beat.crop[key] <= 1))) throw Error(`${name}: "crop" is the part of the clip to show, {x, y, width, height} as 0 to 1 of its picture.`);
    if (beat.start !== undefined && !(beat.start >= 0)) throw Error(`${name}: "start" is the second of the clip to play from.`);
    if ((beat.show === 'word' || beat.show === 'bar') && !beat.text) throw Error(`${name}: "${beat.show}" needs "text", the word or two on screen.`);
    if (beat.show === 'stat' && !beat.value) throw Error(`${name}: "stat" needs "value", the figure as it should read ("$8,000").`);
  });
  // The hook is always an article with its key words highlighted, above the speaker, who is full frame.
  if (beats[0].show !== 'clip') throw Error(`Beat 1: the video opens on the speaker, full frame, under an article's headline. Start with "show": "clip" and the "source" whose headline it is (or a "headline" of your own), not "${beats[0].show}".`);
  if (!(beats[0].marks ?? []).some(mark => (mark.style ?? 'marker') === 'marker')) throw Error('Beat 1: the headline needs its key words highlighted: "marks": [{"text": "<words of the headline>", "says": "<the words you say for them>"}].');

  if (Object.keys(sources).length > 12) throw Error(`The spec has ${Object.keys(sources).length} sources. The limit is 12.`);
  for (const [id, source] of Object.entries(sources)) {
    if (!/^[a-z0-9][a-z0-9-]*$/.test(id)) throw Error(`Source "${id}": name it with lowercase letters, digits and dashes.`);
    if (!source.picture && !source.clip && !/^https?:\/\/\S+$/.test(source.url ?? '')) throw Error(`Source "${id}" needs a "url" to capture (https://…), a "picture" (a screenshot of yours) or a "clip" (a video file).`);
    if (source.clip && !source.label) throw Error(`Source "${id}" needs a "label": whose clip it is stays on screen ("X · @name").`);
    if (source.width !== undefined && !(source.width >= 320 && source.width <= 1600)) throw Error(`Source "${id}": "width" is the width of the page it is captured at, 320 to 1600.`);
  }

  // 1. The footage: 1080x1920, face track, word timings.
  if (!existsSync(join(dir, 'footage.mp4')) || spec.refresh) {
    const args = ['pipeline/footage.mjs', project, ctx.resolve(spec.video)];
    if (spec.words) args.push(ctx.resolve(spec.words));
    args.push('--theme', 'modern');
    if (spec.uncut) args.push('--uncut');
    ctx.run('node', args, 'Preparing the footage');
  }
  const words = JSON.parse(readFileSync(join(dir, 'words.json'), 'utf8')).words, faces = JSON.parse(readFileSync(join(dir, 'faces.json'), 'utf8'));
  const duration = faces.duration, heard = () => words.map(w => `${w.start.toFixed(1)} ${w.text}`).join(' | ');

  // 2. When each beat starts. "says" is matched as it sounds, across word boundaries ("OpenWorks" is heard as "open works").
  const hear = (phrase, from = 0, until = Infinity) => {
    const want = bare(phrase);
    for (let i = from; want && i < words.length && words[i].start < until; i++) {
      let got = '', j = i;
      while (j < words.length && got.length < want.length) got += bare(words[j++].text);
      if (got.startsWith(want) && bare(words[i].text)) return {at: words[i].start, next: j};
    }
    return null;
  };
  let cursor = 0;
  const starts = beats.map((beat, i) => {
    if (typeof beat.at === 'number') { const k = words.findIndex(w => w.start >= beat.at); cursor = k < 0 ? words.length : Math.max(cursor, k); return i === 0 ? 0 : beat.at; }      // the hook is up from 0 s, whatever it says
    if (i === 0 && !beat.says) return 0;
    const found = beat.says ? hear(beat.says, cursor) : null;
    if (!found) throw Error(`Beat ${i + 1} ("${beat.show}"): ${beat.says ? `could not hear "${beat.says}" after the beat before it` : 'it needs "says" (the words it starts on) or "at" (seconds)'}. The words: ${heard()}`);
    cursor = found.next;
    return i === 0 ? 0 : Math.max(0, found.at - LEAD);
  }).map(r3);
  starts.forEach((at, i) => { if (i && at - starts[i - 1] < .4) throw Error(`Beat ${i + 1} starts at ${at}s, ${(at - starts[i - 1]).toFixed(2)}s after the one before it. Give each beat at least 0.4 s.`); });
  const ends = starts.map((_, i) => starts[i + 1] ?? duration);

  // 3. The sources: each is captured once (or copied in), with where every word on it is.
  const folder = join(dir, 'sources'), captured = {};
  mkdirSync(folder, {recursive: true});
  const shownIn = id => new Set(beats.filter(beat => (beat.cards ?? [beat]).some(card => card.source === id)).map(beat => beat.show));
  const asked = id => beats.flatMap(beat => (beat.show === 'stack' ? beat.cards : [beat])).filter(card => card.source === id).flatMap(card => card.marks ?? []).map(mark => mark.text).filter(Boolean);
  const read = file => (existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : null);
  const hairline = (faces.bounds.y - faces.bounds.h * .12) * 1920, above = Math.round(clamp(hairline - HEAD.y - LABEL + 40, 200, HEAD.max));      // above the hair
  const sizeOf = file => { const [width, height] = String(spawnSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', file]).stdout).trim().split(',').map(Number); return {width, height}; };
  // A headline of the user's own has three lines, so it may lie on the hair and the top of the forehead, never on the brows.
  const brows = (from, to) => { const seen = (faces.track ?? []).filter(([at]) => at >= from && at < to).map(([, , y, , h]) => y + h * .24); return 1920 * (seen.length ? Math.min(...seen) : faces.bounds.y + faces.bounds.h * .16); };
  const today = new Date().toLocaleDateString('en-US', {month: 'short', day: 'numeric', year: 'numeric'}), space = new Map();
  beats.forEach((beat, i) => { if (beat.headline) { const foot = brows(starts[i], ends[i]) - LABEL; space.set(beat, {foot, room: Math.round(clamp(foot - HEAD.high, 200, HEAD.max))}); } });      // where its sheet must end, and how tall it may be
  for (const beat of space.keys()) {
    const image = join(folder, `${beat.source}.png`), notes = join(folder, `${beat.source}.json`), ask = join(folder, `${beat.source}.spec.json`);
    writeFileSync(ask, JSON.stringify({text: String(beat.headline), font: join(ctx.root, FACE), width: HEAD.width, room: space.get(beat).room}));
    ctx.run(ctx.python(), [join(ctx.templateDir, 'headline.py'), ask, image, notes], 'Setting the headline');
    captured[beat.source] = {...sizeOf(image), words: read(notes).words, file: image, src: `/projects/${project}/sources/${beat.source}.png`};
    if (!/·/.test(beat.label)) beat.label = `${beat.label}${/\p{Extended_Pictographic}\uFE0F?$/u.test(beat.label) ? '\u00A0' : ''} · ${today}`;      // an emoji is wider than its letter space
  }
  for (const [id, source] of Object.entries(sources)) {
    if (source.clip) {
      const file = ctx.resolve(source.clip), still = join(folder, `${id}.jpg`);
      if (!existsSync(file)) throw Error(`Source "${id}": there is no file at ${source.clip}.`);
      ctx.run('ffmpeg', ['-v', 'error', '-y', '-i', file, '-frames:v', '1', still], `Reading ${source.clip}`);      // as it is seen: turned the way the phone was held
      const seconds = Number(String(spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file]).stdout).trim());
      captured[id] = {...sizeOf(still), clip: file, seconds, words: [], label: source.label};
      continue;
    }
    let image = join(folder, `${id}.png`); const notes = join(folder, `${id}.json`);
    if (source.picture) {
      image = join(folder, id + (extname(source.picture) || '.png').toLowerCase()); copyFileSync(ctx.resolve(source.picture), image);
      const beside = source.words ? ctx.resolve(source.words) : null; if (beside) copyFileSync(beside, notes);
    } else {
      const post = /^https?:\/\/(?:www\.|mobile\.)?(?:x|twitter)\.com\//.test(source.url), quotes = asked(id);
      const missing = () => { const at = read(notes)?.words ?? []; return quotes.filter(text => !quoteMarks(at, text).length); };
      // A phone-wide page at three pixels a point: narrow columns and large type, which is what reads on a sheet. A page
      // that only gives its headline is a little wider, so the headline takes fewer lines above the head.
      const only = shownIn(id), wide = only.size === 1 && only.has('clip') ? 500 : 400;
      const capture = extra => ctx.run('node', ['pipeline/clip.mjs', project, source.url, '--name', id, ...(post ? ['--scale', '3'] : ['--width', String(source.width ?? wide), '--scale', '3']), ...extra], `Capturing ${source.url}`);
      const fresh = !existsSync(image) || read(notes)?.url !== new URL(source.url).href || spec.refresh;
      if (fresh) capture(source.selector ? ['--selector', source.selector, '--max-height', '5000'] : []);
      // The headline block comes first. A passage further down needs the story, or the whole page: the first of these
      // blocks that holds every passage (a page without such a block says so, and the next one is tried).
      for (const block of source.selector || post ? [] : ['article', 'main', 'body']) {
        if (!missing().length) break;
        try { capture(['--selector', block, '--max-height', '5000']); } catch (error) { if (block === 'body') throw error; }
      }
      if (missing().length) throw Error(`Source "${id}": ${missing().map(text => `"${text}"`).join(', ')} is not on the page as it was captured (projects/${project}/sources/${id}.png). Quote it exactly as written there, or name the block that holds it with "selector".`);
    }
    const found = read(notes), size = sizeOf(image);
    if (!size.width) throw Error(`Source "${id}": ${image} is not a picture that can be read.`);
    captured[id] = {...size, words: source.picture && !source.words ? [] : found?.words ?? [], file: image, src: `/projects/${project}/sources/${image.split(/[\\/]/).at(-1)}`, label: source.label ?? found?.site ?? ''};
    if (!captured[id].label) throw Error(`Source "${id}" needs a "label": the name of the site it is from stays on screen.`);
  }

  // A highlighter is see-through ink and does not show on a dark page: there the passage is underlined in its colour.
  const dark = (file, box) => { const px = spawnSync('ffmpeg', ['-v', 'error', '-i', file, '-vf', `crop=${Math.max(2, Math.round(box.width))}:${Math.max(2, Math.round(box.height))}:${Math.max(0, Math.round(box.x))}:${Math.max(0, Math.round(box.y))},scale=1:1:flags=area,format=gray`, '-frames:v', '1', '-f', 'rawvideo', '-']).stdout; return px?.length ? px[0] < 110 : false; };
  /** The boxes of a card's marks, each with the moment it is drawn: on its words when they are said, else soon after the sheet lands. */
  const marksOf = (card, i, start, where) => (card.marks ?? []).flatMap((mark, n) => {
    const picture = captured[card.source], lines = mark.text ? quoteMarks(picture.words, mark.text) : mark.width ? [{x: mark.x, y: mark.y, width: mark.width, height: mark.height}] : [];
    if (!lines.length) throw Error(card.headline ? `${where}: "${mark.text ?? ''}" is not in the headline "${card.headline}". Mark words of it, as they are written there.` : `${where}: "${mark.text ?? ''}" has no place on "${card.source}". A picture of yours has no word list, so give the mark a box in its pixels: x, y, width, height.`);
    const from = words.findIndex(w => w.start >= starts[i] - .02), spoken = mark.says ? hear(mark.says, Math.max(0, from), ends[i]) : hear(mark.text, Math.max(0, from), ends[i]);
    if (mark.says && !spoken) throw Error(`${where}: could not hear "${mark.says}" between ${starts[i]}s and ${r3(ends[i])}s. The words: ${heard()}`);
    const at = typeof mark.at === 'number' ? mark.at - start : spoken ? spoken.at - LEAD - start : .45 + n * .5;
    return lines.map((box, k) => {
      const style = mark.style ?? 'marker', turned = style === 'marker' && dark(picture.file, box);
      return {...box, at: r3(Math.max(.3, at) + k * .25), style: turned ? 'underline' : style, ...(mark.color ? {color: mark.color} : turned ? {color: '#FFE04A'} : {})};
    });
  });
  const sheet = (card, place, marks, extra = {}) => ({src: captured[card.source].src, imgWidth: captured[card.source].width, imgHeight: captured[card.source].height, ...place, marks, label: card.label ?? captured[card.source].label, labelAt: 'bottom', ...extra});
  const headline = picture => { const tall = Math.max(...picture.words.map(w => w.height)); return picture.words.filter(w => w.height > tall * .85); };

  // 4. The storyboard.
  const overlays = [], tags = [], layouts = [];
  let point = null, index = 0;
  beats.forEach((beat, i) => {
    const start = starts[i], end = ends[i], where = `Beat ${i + 1} ("${beat.show}")`, half = HALF.has(beat.show), piece = (name, props, more = {}) => overlays.push({piece: `overlays/${name}`, start, end, ...more, props});
    const shape = half ? 'half' : 'full';
    if (layouts.at(-1)?.shape !== shape) layouts.push({shape, at: start, ...(half ? {to: 'bottom', face: spec.face ?? [.5, .5], backdrop: INK} : {to: 'full'}), ramp: 0});

    if (beat.show === 'clip') {
      const picture = captured[beat.source], marks = marksOf(beat, i, start, where), title = picture.words.length ? headline(picture) : [];
      const room = space.get(beat)?.room ?? above;
      const boxes = title.length ? title : marks;
      // The headline sets the sheet's height.
      let height = room, across = HEAD.width, crop = {x: 0, y: 0, width: picture.width, height: Math.min(picture.height, Math.round(picture.width * room / HEAD.width))};
      if (boxes.length) {
        const all = bounds(boxes), type = middle(boxes.map(b => b.height)), ends = linesOf(boxes).map(l => l.y + l.height + type * .12 - (all.y - type * .25));
        // All of the headline above the hair: in smaller type, on a narrower sheet, when the head is high in the frame.
        // Only when that would be too small to read is it as many whole lines as fit.
        const wide = Math.min(picture.width, Math.max(all.width + type * .8, type * HEAD.width / 100)), whole = Math.max(...ends) * HEAD.width / room;
        const width = whole > wide && type * HEAD.width / whole >= HEAD.smallest ? whole : wide, k = HEAD.width / width;
        const bottoms = ends.filter(h => h * k <= room + 1);
        height = Math.round(bottoms.length ? Math.max(...bottoms) * k : room); across = Math.round(Math.min(width, picture.width) * k);
        crop = {x: Math.round(clamp(all.x - type * .4, 0, Math.max(0, picture.width - width))), y: Math.round(Math.max(0, all.y - type * .25)), width: Math.round(Math.min(width, picture.width)), height: Math.round(height / k)};
        const lost = marks.find(m => m.y + m.height > crop.y + crop.height + 2 || m.y < crop.y - 2);
        if (lost) crop = viewOf(picture, marks, across, height);
      }
      piece('source-clip', sheet(beat, {x: Math.round(540 - across / 2), y: beat.headline ? Math.round(clamp(space.get(beat).foot - height, HEAD.high, HEAD.y)) : HEAD.y, width: across, height}, marks, {crop, enter: i === 0 ? 'cut' : 'drop'}));      // the hook has no entrance: it is whole on frame 0, the cover
    } else if (captured[beat.source]?.clip) {
      // A moving clip: the same sheet and tab as a page, the clip playing on it without its sound.
      const reel = captured[beat.source], part = {x: 0, y: 0, width: 1, height: 1, ...beat.crop}, from = beat.start ?? 0, most = REEL[beat.show], place = beat.show === 'split' ? SPLIT : PAGE;
      if (from >= reel.seconds) throw Error(`${where}: "${beat.source}" is ${reel.seconds.toFixed(1)} s long, so it cannot start at ${from}.`);
      const shape = (reel.width * part.width) / (reel.height * part.height), whole = place.width / shape;
      // A wide clip fills the sheet's width (a little of its top and bottom may go); a tall one is shown whole.
      const height = 2 * Math.round(Math.min(whole, most) / 2), width = whole > most * 1.35 ? 2 * Math.round(height * shape / 2) : place.width;
      const box = {x: Math.round(540 - width / 2), y: beat.show === 'page' ? Math.round(PAGE.y + Math.max(0, (PAGE.height - height) / 2)) : SPLIT.y, width, height};
      // One picture holds all its frames in a grid (the shared clip-cards piece plays it), so the frame shown is exact.
      const frames = Math.max(1, Math.floor(Math.min(end - start + .1, reel.seconds - from) * REEL.fps)), cols = Math.min(frames, Math.floor(7800 / width)), rows = Math.ceil(frames / cols), grid = `${beat.source}_${i + 1}.jpg`;
      ctx.run('ffmpeg', ['-v', 'error', '-y', '-ss', String(from), '-i', reel.clip, '-an', '-vf',
        `crop=iw*${part.width}:ih*${part.height}:iw*${part.x}:ih*${part.y},fps=${REEL.fps},scale=${width}:${height}:force_original_aspect_ratio=increase,crop=${width}:${height},setsar=1,tile=${cols}x${rows}:nb_frames=${frames}`, '-frames:v', '1', '-q:v', '3', join(folder, grid)], `Reading ${beat.source}`);
      piece('source-clip', {src: '', imgWidth: width, imgHeight: height, ...box, marks: [], label: beat.label ?? reel.label, labelAt: 'bottom', enter: 'cut', exit: 'cut', ...(beat.show === 'page' ? {backdrop: INK} : {})}, beat.show === 'page' ? {cutaway: true, region: WHOLE} : {});
      piece('clip-cards', {clips: [{src: `/projects/${project}/sources/${grid}`, x: box.x, y: box.y, width}], cols, rows, frames, fps: REEL.fps, shape: r3(width / height), radius: 0, border: 0, pop: 0});
    } else if (beat.show === 'split' || beat.show === 'page') {
      const place = beat.show === 'split' ? SPLIT : PAGE, picture = captured[beat.source], marks = marksOf(beat, i, start, where);
      const boxes = marks.length ? marks : picture.words.length ? headline(picture) : [{x: 0, y: 0, width: picture.width, height: picture.width * place.height / place.width}];
      const focus = viewOf(picture, boxes, place.width, place.height), last = Math.max(.5, ...marks.map(m => m.at));
      piece('source-clip', sheet(beat, {x: place.x, y: place.y, width: place.width, height: place.height}, marks,
        {crop: wider(focus, picture), focus, pushAt: .2, push: r3(clamp(last + .3, 1, Math.max(1, end - start - .4))), enter: beat.enter ?? 'rise', ...(beat.show === 'page' ? {backdrop: INK} : {})}), beat.show === 'page' ? {cutaway: true, region: WHOLE} : {});
    } else if (beat.show === 'stack') {
      const places = STACK[beat.cards.length], under = beat.point || (point && beat.point === undefined) ? 48 : 0;      // clear of the tag
      beat.cards.forEach((card, n) => {
        const own = card.says ? hear(card.says, Math.max(0, words.findIndex(w => w.start >= start)), end) : null, at = r3(n === 0 ? start : own ? own.at - LEAD : Math.min(end - .5, start + n * .33));
        const picture = captured[card.source], {tilt, ...place} = places[n], height = Math.min(place.height, Math.round(place.width * picture.height / picture.width));
        const front = n === beat.cards.length - 1;      // the first card brings the dark ground; the others land on top of it
        overlays.push({piece: 'overlays/source-clip', start: at, end, ...(n ? {} : {cutaway: true, region: WHOLE}), props: sheet(card, {...place, y: place.y + under, height}, marksOf(card, i, at, where),
          {crop: {x: 0, y: 0, width: picture.width, height: Math.round(picture.width * height / place.width)}, tilt, enter: n % 2 ? 'right' : 'left', ...(n ? {} : {backdrop: INK}), ...(front ? {enter: 'rise'} : {label: ''})})});
      });
    } else if (beat.show === 'word') piece('big-word', {word: beat.text, kicker: beat.kicker ?? '', y: 380, size: 190, width: 980});
    else if (beat.show === 'bar') piece('slot-word', {word: beat.text, sub: beat.sub ?? '', y: 330, size: 110});
    else if (beat.show === 'stat') piece('stat', {value: beat.value, label: beat.label ?? '', note: beat.note ?? '', y: 570, size: 250});

    // The point being made ("02 | THE PAY") stays up until the next one, or until a beat says "point": false.
    if (beat.point !== undefined || ['word', 'bar'].includes(beat.show)) {
      if (point) { tags.push({...point, end: start}); point = null; }
      if (beat.point) point = {piece: 'overlays/tag', start, props: {index: String(beat.index ?? ++index).padStart(2, '0'), text: beat.point, ...TAG}};
      if (beat.point && typeof beat.index === 'number') index = beat.index;
    }
  });
  if (point) tags.push({...point, end: duration});
  overlays.push(...tags.map(({piece, start, end, props}) => ({piece, start, end, props})));

  const existing = read(join(dir, 'storyboard.json')) ?? {}, bright = (faces.captionBand?.light ?? 0) > .15;
  const storyboard = {
    title: spec.name ?? project, theme: spec.theme ?? 'modern',
    captions: spec.captions ?? (bright ? 'block' : 'heavy'),      // white letters with no box cannot be read over a white top
    footage: {...existing.footage, file: 'footage.mp4', duration},
    layouts: layouts.map(({shape, ...layout}) => layout),
    zooms: [], effects: [], transitions: [],
    overlays,
    template: {id: 'article-clips', beats: beats.length},
  };
  writeFileSync(join(dir, 'storyboard.json'), JSON.stringify(storyboard, null, 2) + '\n');
  console.log(beats.map((beat, i) => `${String(starts[i].toFixed(2)).padStart(6)}s  ${beat.show.padEnd(6)} ${beat.headline ?? beat.source ?? beat.text ?? beat.value ?? beat.cards?.map(card => card.source).join(', ') ?? ''}`).join('\n'));
  const still = starts.map((at, i) => ends[i] - at).reduce((a, b) => Math.max(a, b), 0);
  console.log(`${beats.length} beats in ${duration}s, the longest ${still.toFixed(1)}s.${still > 4.5 ? ' Something should change at least every 4 seconds: split that beat in two.' : ''}`);
}
