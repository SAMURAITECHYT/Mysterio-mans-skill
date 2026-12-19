// node --test pipeline/talking-head.test.mjs
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {mkdtempSync, readFileSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {asked, choose, inkOn, motion, phrases, place, scenesOf} from '../templates/talking-head/build.mjs';

const say = (text, from = 0, each = .4) => text.split(' ').map((t, i) => ({text: t, start: from + i * each, end: from + i * each + each * .9}));
const words = [...say('No apps, no editing at all.'), ...say('Then I typed one prompt.', 3)], scenes = scenesOf(null, words, 6);

test('a scene per sentence, with no gap between them', () => {
  assert.deepEqual(scenes.map(s => [s.at, s.end]), [[0, 3], [3, 6]]);
});
test('a graphic lands on the word it names, and leaves when the next one lands', () => {
  const [a, b] = place([{scene: 1, text: 'NO APPS'}, {scene: 1, says: 'editing', text: 'NO EDITING'}], scenes, words);
  assert.equal(b.start, 1.2); assert.equal(a.end, b.start); assert.equal(b.end, 3);
});
test('mistakes in a spec are said plainly', () => {
  assert.throws(() => place([{scene: 9, text: 'X'}], scenes, words), /no scene 9/);
  assert.throws(() => place([{scene: 1, says: 'banana', text: 'X'}], scenes, words), /"banana" is not said in scene 1/);
  assert.throws(() => place([{scene: 1, text: 'X', word: 'Y'}], scenes, words), /exactly one graphic/);
  assert.throws(() => place([{scene: 1, text: 'X'}, {scene: 1, says: 'apps', text: 'Y'}], scenes, words), /too short to read/);
});
test('without a spec only what was said is set as text', () => {
  const said = words.map(w => w.text.toUpperCase().replace(/[,.]/g, '')).join(' ');
  const found = phrases(scenes, words); assert.ok(found.length);
  for (const p of found) assert.ok(said.includes(p.text[0].replace(/[,.]/g, '')), p.text[0]);
});
test('letters that can be read on the accent', () => { assert.equal(inkOn('#38BDF8'), '#121213'); assert.equal(inkOn('#1E3A8A'), '#FFFFFF'); });

test('effects come from the theme, alternate with transitions, and stay off the hook and the cuts a card covers', () => {
  const root = new URL('..', import.meta.url).pathname, scenes = [0, 2, 4, 6, 8, 10].map(at => ({at, end: at + 2, text: ''}));
  assert.deepEqual(motion('none', scenes, [], root, 'modern'), {effects: [], transitions: []});
  const lots = motion('lots', scenes, [[4, 6]], root, 'modern');
  assert.deepEqual(lots.effects.filter(e => e.where === 'all').map(e => [e.name, e.at]), [['punch_zoom', 8]]);
  assert.deepEqual(lots.transitions.map(t => [t.name, t.at]), [['strip_wipe', 2], ['flash_cut', 10]]);
  assert.ok(!lots.effects.some(e => e.at === 0) && !lots.transitions.some(t => t.at === 0), 'the hook plays clean');
  assert.ok(lots.effects.filter(e => e.where === 'all').every(e => e.sound), 'a takeover lands on a sound');
  const before = motion('lots', scenes, [[8.8, 9.6]], root, 'modern').effects.find(e => e.at === 8);
  assert.ok(before.at + before.seconds <= 8.8, 'a takeover ends before a card comes in');
  assert.ok(!lots.effects.some(e => e.at === 4), 'nothing lands under the card');
  assert.ok(!lots.transitions.some(t => t.at === 6), 'no transition out of a card');
  assert.ok(motion('some', scenes, [], root, 'modern').effects.length < lots.effects.length + 1);
  assert.throws(() => motion('loads', scenes, [], root, 'modern'), /"effects" must be one of "none", "some", "lots"/);
});

test('a punch-in never lifts the face under the app\'s top bar, and the check says so when a storyboard would', async () => {
  const {zoomRoom, faceHighProblems} = await import('./timeline.js');
  // a face 0.22 of the frame tall whose top sits at y 0.18 (346 px): its forehead clears the bar (220 px) unzoomed, not at 1.18
  const track = Array.from({length: 61}, (_, i) => [i / 10, .3, .18, .4, .22, 0]), faces = {duration: 6, track};
  const room = zoomRoom(track, 0, 6);
  assert.ok(room > 1 && room < 1.18, `room ${room}`);
  const at = scale => ({footage: {file: 'footage.mp4', duration: 6}, layouts: [{at: 0, to: 'full', ramp: 0}], zooms: [{start: 1, end: 3, scale, rampIn: 0, rampOut: 0}]});
  assert.match(faceHighProblems(at(1.18), faces)[0] ?? '', /under the app's top bar .* at 1\.0-3\.0s: lower the scale of the zoom 1-3s \(1\.18\)/);
  assert.deepEqual(faceHighProblems(at(Math.floor(room * 100) / 100), faces), []);
  assert.deepEqual(faceHighProblems({...at(1.18), layouts: [{at: 0, to: 'bottom', ramp: 0}]}, faces), [], 'a face in a window under a card is placed by the layout, not pushed up by the zoom');
});

test('the user\'s own words fill in what the spec leaves out, and the spec wins', () => {
  const words = 'fast paced graphics, modern theme font, baby blue as main accent colors, lots of full screen visual effects';
  assert.deepEqual(asked({request: words}, ['modern', 'tech']), {pace: 'fast', effects: 'lots', busy: true, theme: 'modern', accent: '#89CFF0'});
  assert.deepEqual(asked({effects: 'some', accent: '#FF0000', request: words}, ['modern']), {pace: 'fast', effects: 'some', busy: true, theme: 'modern', accent: '#FF0000'});
  assert.deepEqual(asked({}), {pace: 'normal', effects: 'none', busy: false});
  assert.deepEqual(asked({request: 'calm, no effects please'}), {pace: 'calm', effects: 'none', busy: false});
  // A minimal edit gets none of the template's own effects, and is never busy, even when it names effects or a pace.
  assert.deepEqual(asked({request: 'keep it clean and simple, just a few subtle effects'}), {pace: 'normal', effects: 'none', busy: false});
  assert.deepEqual(asked({request: 'minimal edit but fast paced'}), {pace: 'fast', effects: 'none', busy: false});
  assert.equal(asked({request: 'lots of full screen effects, nothing minimal'}).effects, 'lots', 'asking for lots wins');
  assert.equal(asked({request: 'quick cut in sky blue'}).accent, '#87CEEB', 'the longest colour name wins over "blue"');
  assert.throws(() => asked({pace: 'frantic'}), /"pace" must be one of "calm", "normal", "fast"/);
});

test('a busy edit draws a graphic from what each scene says, and only what was said', () => {
  const lines = ['It learned my style from every reel I posted.', 'And that\'s not even the crazy part.', 'Claude, change my theme to sunset.',
    'Claude also posted it to nine platforms and set up DM automations to send everyone my links.',
    'To set this up, just open Claude code and type setup content skills, then drop in your video.', 'If you want it, hit follow and comment edit and I\'ll DM you.'];
  let at = 0; const words = lines.flatMap(line => { const ws = say(line, at); at = ws.at(-1).end + .3; return ws; });
  const scenes = scenesOf(null, words, at), picked = choose(scenes, words);
  const one = n => picked.filter(e => e.scene === n).map(({scene, start, end, look, typing, dropping, ...g}) => g);
  assert.deepEqual(one(1), [{word: 'STYLE'}], 'the last thing the first sentence names');
  assert.deepEqual(one(2), [{word: 'CRAZY'}], 'a strong word first');
  assert.deepEqual(one(3), [{prompt: 'change my theme to sunset'}]);
  assert.deepEqual(one(4), [{stat: {value: '9', label: 'PLATFORMS'}}, {messages: [['DM automations', 'Send everyone my links']]}]);
  assert.deepEqual(one(5), [{terminal: 'setup content skills', file: 'video.mov'}]);
  assert.deepEqual(one(6), [{word: 'EDIT', kicker: 'COMMENT'}], 'the keyword of the ask, and no DM card under it');
  assert.equal(picked.find(e => e.kicker).look, 'slot');
  for (const e of picked) assert.ok(e.end - e.start >= .6 && e.start >= scenes[e.scene - 1].at && e.end <= scenes[e.scene - 1].end, JSON.stringify(e));
  // a word already up on a tab is not set again, and a scene its tab mostly fills gets nothing more
  assert.deepEqual(choose(scenes.slice(1, 2), words, [{scene: 1, start: scenes[1].at, end: scenes[1].end, text: ['THE CRAZY PART']}]), []);
});

test('a plan shows the thing that is said: an effect with its own sound shares its moment with a graphic', async () => {
  const {default: build} = await import('../templates/talking-head/build.mjs');
  const root = new URL('..', import.meta.url).pathname, dir = mkdtempSync(join(tmpdir(), 'talking-head-'));
  writeFileSync(join(dir, 'words.json'), JSON.stringify({words: [...say('Add some sirens.'), ...say('Add some charts.', 2), ...say('Then I typed one prompt.', 4)]}));
  writeFileSync(join(dir, 'faces.json'), JSON.stringify({duration: 6.5, track: Array.from({length: 66}, (_, i) => [i / 10, .3, .3, .4, .22, 0])}));
  const make = scenes => build({dir, project: 'p', root, spec: {theme: 'modern', effects: 'lots', scenes}});
  await make([
    {scene: 1, says: 'sirens', effect: 'cop_lights', sound: 'siren'},
    {scene: 1, says: 'sirens', text: ['SIRENS']},
    {scene: 2, says: 'charts', chart: {items: [['A', 2], ['B', 5], ['C', 9]], figures: false}},
  ]);
  const board = JSON.parse(readFileSync(join(dir, 'storyboard.json'), 'utf8')), lights = board.effects.find(e => e.name === 'cop_lights');
  assert.deepEqual([lights.at, lights.seconds, lights.sound, lights.where], [.8, 1.2, 'siren', 'all']);
  assert.ok(board.overlays.some(o => o.props.lines?.[0] === 'SIRENS' && o.start === .8 && o.end === 2), 'the graphic keeps its moment');
  assert.equal(board.overlays.find(o => o.piece === 'd3/bar-chart').props.values, false, 'bars without invented figures');
  assert.ok(!board.effects.some(e => e !== lights && e.at < lights.at + lights.seconds && e.at + e.seconds > lights.at), "the template's own effects keep off it");
  assert.ok(!board.transitions.some(t => t.at === 2), 'no transition out of it');
  await assert.rejects(make([{scene: 1, effect: 'sirens'}]), /no effect "sirens" in modern/);
  await assert.rejects(make([{scene: 1, effect: 'cop_lights', sound: 'nee-naw'}]), /no sound "nee-naw"/);
});

test('scene by scene: the cut alone first, then only the scenes that are asked for', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'scenes-')), put = (name, value) => writeFileSync(join(dir, name), JSON.stringify(value)), read = () => JSON.parse(readFileSync(join(dir, 'storyboard.json'), 'utf8'));
  const {default: build} = await import('../templates/talking-head/build.mjs'), {root} = await import('./check.mjs');
  put('words.json', {words}); put('faces.json', {duration: 6, track: Array.from({length: 61}, (_, i) => [i / 10, .3, .3, .4, .22, 0])}); writeFileSync(join(dir, 'footage.mp4'), '');
  const run = spec => build({dir, root, project: 'scenes', spec: {theme: 'modern', effects: 'lots', ...spec}, duration: 6, video: {duration: 6}});
  await run({only: []}); const cut = read();
  assert.deepEqual([cut.overlays, cut.effects, cut.transitions, cut.sections.length], [[], [], [], 2]);
  const entries = [{scene: 2, says: 'prompt', word: 'PROMPT'}];
  await run({only: [2], scenes: entries}); const one = read();
  assert.ok(one.overlays.length && one.overlays.every(o => o.start >= 3)); assert.deepEqual(one.sections, cut.sections);
  put('storyboard.json', {...one, title: 'Mine'}); await run({only: [1], scenes: [{scene: 1, text: 'NO APPS'}, ...entries]});
  assert.equal(read().title, 'Mine'); assert.deepEqual(read().overlays.filter(o => o.start >= 3), one.overlays); assert.ok(read().overlays.some(o => o.start < 3));
  await run({only: [2], scenes: [{scene: 2}]}); assert.ok(!read().overlays.some(o => o.start >= 3), 'an entry with no graphic clears its scene');
  await assert.rejects(run({only: [7], scenes: []}), /There is no scene 7/);
});
