// Talking head with graphics: a few lines of spec (which graphic on which scene of the draft) become a storyboard on the
// approved cut. What each graphic is and how it is placed is decided here, once; see README.md.
import {existsSync, readdirSync, readFileSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {zoomRoom} from '../../pipeline/timeline.js';
import {captionStep, fillScenes} from '../../pipeline/scenes.js';

const INK = '#121213', WHITE = '#FFFFFF', CARDS = ['prompt', 'steps', 'chart', 'messages', 'picture', 'terminal'], GRAPHICS = ['text', 'word', 'stat', 'effect', 'piece', ...CARDS];
const PLACES = ['card', 'over', 'full'];
const SHORTEST = .6;            // a graphic on screen for less than this cannot be read
const r3 = x => Math.round(x * 1000) / 1000;
const bare = s => String(s ?? '').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
const ends = w => /[.!?]["'”’]?$/.test(w.text);
const stops = w => /[,.!?;:]["'”’]?$/.test(w.text);
/** Dark or light letters, whichever reads better on a colour. */
export const inkOn = hex => { const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4); return .2126 * r + .7152 * g + .0722 * b > .3 ? INK : WHITE; };

// ---------- what the user asked for, in their own words ----------
// The agent passes the user's request as it was said ("fast paced graphics, modern theme font, baby blue as main
// accent colors, lots of full screen visual effects"). What a field of the spec already says wins; the words fill in
// the rest. Nothing here guesses: a colour is one of these names, a pace or an amount of effects one of these phrases.
const COLOURS = {
  'baby blue': '#89CFF0', 'sky blue': '#87CEEB', 'light blue': '#ADD8E6', 'powder blue': '#B0E0E6', 'royal blue': '#4169E1', navy: '#1F3A93', cobalt: '#0047AB',
  teal: '#14B8A6', turquoise: '#40E0D0', cyan: '#22D3EE', mint: '#98FF98', sage: '#9CAF88', lime: '#A3E635', green: '#22C55E', emerald: '#10B981',
  yellow: '#FACC15', gold: '#F5C542', orange: '#F97316', coral: '#FF7F50', peach: '#FFCBA4', red: '#EF4444', 'hot pink': '#FF69B4', pink: '#F9A8D4',
  magenta: '#D946EF', lavender: '#C4B5FD', lilac: '#C8A2C8', purple: '#A855F7', violet: '#8B5CF6', blue: '#3B82F6',
};
const PACES = ['calm', 'normal', 'fast'];
/** The look from the spec, with what the user's own words ("request") say about anything the spec leaves out. */
export function asked(spec = {}, themes = []) {
  const said = String(spec.request ?? '').toLowerCase(), has = re => re.test(said);
  if (spec.pace !== undefined && !PACES.includes(spec.pace)) throw Error(`"pace" must be one of ${PACES.map(p => `"${p}"`).join(', ')}, not "${spec.pace}".`);
  const colour = Object.keys(COLOURS).sort((a, b) => b.length - a.length).find(name => new RegExp(`\\b${name}\\b`).test(said));
  const pace = spec.pace ?? (has(/fast[- ]?pac|\bfast\b|\bquick\b|snappy|punchy|high[- ]energy|energetic|\bhype/) ? 'fast' : has(/\bslow\b|\bcalm\b|relaxed|breathe/) ? 'calm' : 'normal');
  // A minimal edit ("keep it clean and simple", "subtle") gets none of the template's own effects: the plan places the
  // few that are named, and nothing is busy.
  const minimal = has(/\bminimal(ist)?\b|\bsubtle\b|\bunderstated\b|(keep it|make it|very|super|nice and) (simple|clean|minimal)|light[- ]touch|less is more|not too (much|busy|flashy)|nothing (too )?(flashy|crazy|over the top)|no (fancy|flashy)/);
  const effects = spec.effects ?? (has(/\b(no|without) (visual )?(effects|transitions)\b/) ? 'none'
    : has(/full[- ]?screen|(lots|loads|tons|plenty) of [\w -]*(effects|transitions)|(effects|transitions) everywhere/) ? 'lots'
    : minimal ? 'none' : has(/\b(effects|transitions)\b/) ? 'some' : pace === 'fast' ? 'lots' : 'none');
  const theme = spec.theme ?? themes.find(name => new RegExp(`\\b${name}\\b (theme|look|style|font)`).test(said));
  const busy = !minimal && (effects === 'lots' || pace === 'fast') || has(/(lots|loads|tons|plenty) of (graphics|visuals)|(graphics|visuals) everywhere/);
  return {pace, effects, busy, ...(theme ? {theme} : {}), ...(spec.accent ?? (colour && COLOURS[colour]) ? {accent: spec.accent ?? COLOURS[colour]} : {})};
}

// ---------- graphics drawn from what is said ----------
// For a busy edit (lots of effects, or a fast pace) and no "scenes" in the spec, each scene gets a graphic picked from
// its own words, in this order: an order to Claude becomes the prompt typed into the app; "Claude Code … type X" a
// terminal typing X; a figure ("nine platforms") counts up; DMs or messages drop in as notifications; "comment X" puts
// the keyword up; otherwise one strong word of the scene lands big ("crazy", "unique", or the last thing the first
// sentence names). Each word goes up once in the whole video. Everything shown is something the speaker said.
const FIGURES = {two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, fifteen: 15, twenty: 20, thirty: 30, forty: 40, fifty: 50, hundred: 100, thousand: 1000, million: '1M', billion: '1B'};
const STRONG = new Set(['crazy', 'insane', 'wild', 'unique', 'secret', 'free', 'best', 'worst', 'fastest', 'easiest', 'instantly', 'automatically', 'viral', 'massive', 'huge', 'perfect', 'magic', 'unlimited', 'impossible', 'never', 'zero']);
const PLAIN = new Set(('a an the and or but so if then than that this these those it its it\'s i i\'m i\'ve i\'ll me my mine you your you\'re we our they their he she his her him them what which who when where why how ' +
  'is are was were be been being do does did done have has had can could will would should may might must just also even not no yes all any some every each ' +
  'of in on at to for from with by into onto over under about through up down out off again here there now very really much more most ' +
  'thing things stuff part parts way lot lots kind sort something anything everything nothing someone anyone everyone ' +
  'make makes made get gets got go goes went want wants tell told say said see show shows let lets need needs know think ' +
  'here\'s that\'s what\'s there\'s don\'t didn\'t can\'t won\'t isn\'t aren\'t wasn\'t i\'d you\'ll we\'re they\'re').split(' ').map(bare));
const NAMES = new Set(['the', 'a', 'an', 'my', 'your', 'our', 'their', 'his', 'her', 'this', 'its']);
const LOOKS = ['behind', 'slot'];

/** Graphics for the scenes, from their words: [{scene, start, end, <graphic>}], in time order. `tabs`: the phrases
 *  already set as tabs; their words are not set again, and a scene they mostly fill gets no word of its own. */
export function choose(scenes, words, tabs = []) {
  const out = [], said = new Set(tabs.flatMap(t => [t.text].flat().join(' ').split(/\s+/).map(bare)));
  const text = ws => ws.map(w => w.text).join(' ').replace(/[,.!?;:"'”’]+$/, '');
  scenes.forEach((scene, i) => {
    const inside = words.filter(w => w.start >= scene.at - .02 && w.start < scene.end - .02), low = inside.map(w => bare(w.text));
    if (!inside.length) return;
    const n = i + 1, mine = [], add = (start, end, graphic) => mine.push({scene: n, start: r3(start), end: r3(Math.min(scene.end, end)), ...graphic});
    const clause = (k, stop = () => false) => { const xs = []; for (let j = k; j < inside.length && !stop(j); j++) { xs.push(inside[j]); if (stops(inside[j])) break; } return xs; };
    const opens = k => k === 0 || ends(inside[k - 1]);
    // An order to Claude, said to it: "Claude, change my theme to sunset."
    const ask = low.findIndex((w, k) => w === 'claude' && /,$/.test(inside[k].text) && opens(k));
    if (ask >= 0) { const order = clause(ask + 1); if (order.length >= 2) add(inside[ask].start, scene.end, {prompt: text(order)}); }
    // Claude Code in a terminal: "open Claude Code and type setup …, then drop in your video."
    const code = low.findIndex((w, k) => (w === 'code' && low[k - 1] === 'claude') || w === 'terminal'), typed = code < 0 ? -1 : low.findIndex((w, k) => k > code && w === 'type');
    if (typed > 0) {
      const command = clause(typed + 1, j => ['then', 'and'].includes(low[j]));
      const from = ['open', 'launch', 'start'].includes(low[code - 2]) ? code - 2 : low[code - 1] === 'claude' ? code - 1 : code;
      const drop = low.findIndex((w, k) => k > typed && ['drop', 'attach', 'upload'].includes(w) && low.slice(k).some(x => ['video', 'clip', 'file', 'recording'].includes(x)));
      if (command.length) add(inside[from].start, scene.end, {terminal: text(command), typing: inside[typed + 1].start, ...(drop > 0 ? {file: 'video.mov', dropping: inside[drop].start} : {})});
    }
    // A figure and what it counts: "nine platforms", "98 seconds", "10x".
    const fig = low.findIndex((w, k) => (FIGURES[w] !== undefined || /^\d[\d,.]*(k|m|x)?$/.test(w)) && k + 1 < inside.length && !stops(inside[k]) && !PLAIN.has(low[k + 1]));
    if (fig >= 0) {
      const what = clause(fig + 1, j => j > fig + 2 || PLAIN.has(low[j])), value = String(FIGURES[low[fig]] ?? inside[fig].text.replace(/[,.!?;:]+$/, ''));
      if (what.length) add(inside[fig].start, inside[fig].start + 2, {stat: {value, label: text(what).toUpperCase()}});
    }
    // "comment EDIT": the keyword of the ask, big.
    const cta = low.findIndex((w, k) => w === 'comment' && k + 1 < inside.length && !PLAIN.has(low[k + 1]));
    if (cta >= 0) { const key = inside[cta + 1].text.replace(/[,.!?;:"'”’]+$/, '').toUpperCase(); said.add(bare(key)); add(inside[cta].start, scene.end, {word: key, kicker: 'COMMENT'}); }
    // DMs and messages: "set up DM automations to send everyone my links."
    const dm = cta >= 0 ? -1 : low.findIndex(w => ['dm', 'dms', 'messages', 'texts', 'emails'].includes(w));
    if (dm >= 0) {
      const name = clause(dm, j => j > dm + 1 || PLAIN.has(low[j])), rest = clause(dm + name.length).filter((w, k) => k || bare(w.text) !== 'to');
      if (rest.length >= 2 && !stops(name.at(-1))) { const body = text(rest); add(inside[dm].start, scene.end, {messages: [[text(name), body[0].toUpperCase() + body.slice(1)]]}); }
    }
    // Nothing said that draws itself: one word, the strongest the scene has, once in the video.
    const long = scene.end - scene.at, tabbed = tabs.filter(t => t.scene === n).reduce((s, t) => s + Math.min(scene.end, t.end ?? scene.end) - Math.max(scene.at, t.start), 0);
    if (!mine.length && (!tabbed || (long >= 4.5 && tabbed < long / 2))) {
      const first = inside.findIndex(ends), lead = first < 0 ? inside.length : first + 1;
      const fresh = k => scene.end - inside[k].start >= SHORTEST + .15 && !said.has(low[k]) && !PLAIN.has(low[k]) && !/\d/.test(low[k]) && low[k].length >= 4 && !/(ing|ly)$/.test(low[k]);
      const named = k => NAMES.has(low[k - 1]) || (NAMES.has(low[k - 2]) && !stops(inside[k - 2]));
      // a strong word; else the last thing the first sentence names ("the full storyboard", "my style"); else its last word that says something
      let k = low.findIndex((w, j) => STRONG.has(w) && fresh(j));
      for (const fits of [named, () => true]) for (let j = lead - 1; k < 0 && j >= 0; j--) if (fresh(j) && fits(j)) k = j;
      if (k >= 0) add(inside[k].start, Math.max(inside[k].start + 1.4, (inside.find((w, j) => j > k && stops(w)) ?? inside[k]).end + .3), {word: inside[k].text.replace(/[,.!?;:"'”’]+$/, '').toUpperCase()});
    }
    for (const e of mine) if (e.word) said.add(bare(e.word));
    out.push(...mine.sort((a, b) => a.start - b.start).slice(0, 2));
  });
  let look = 0;
  for (const e of out) if (e.word !== undefined) e.look = e.kicker ? 'slot' : LOOKS[look++ % LOOKS.length];
  return out;
}

/** The scenes of the cut: the draft's own, or (with no draft) one per sentence. */
export function scenesOf(draft, words, duration) {
  if (draft) return draft.scenes.map((s, i) => ({at: s.at, end: i + 1 < draft.scenes.length ? draft.scenes[i + 1].at : duration, text: s.text}));
  const out = []; let line = [];
  for (const w of words) { line.push(w); if (ends(w) || w === words.at(-1)) { out.push({at: out.length ? line[0].start : 0, text: line.map(x => x.text).join(' ')}); line = []; } }
  return out.map((s, i) => ({...s, end: out[i + 1]?.at ?? duration}));
}

/** The scenes as a storyboard that is there already has them: a scene keeps its number when the video was trimmed since. */
export function scenesIn(storyboard, words) {
  const found = (storyboard?.sections ?? []).flatMap(s => { const n = /^scene-(\d+)$/.exec(s.id ?? ''); return n ? [{n: Number(n[1]), at: s.start, end: s.end, text: words.filter(w => w.start >= s.start - .02 && w.start < s.end - .02).map(w => w.text).join(' ') || s.title}] : []; });
  return found.length ? found : null;
}

/** With no spec: the short phrases the speaker says ("No apps," "typed one prompt,"), each on its own words. */
export function phrases(scenes, words) {
  const out = [], said = new Set();
  scenes.forEach((scene, i) => {
    let part = [];
    for (const w of words.filter(w => w.start >= scene.at - .02 && w.start < scene.end - .02)) {
      part.push(w);
      if (!/[,.!?;:]["'”’]?$/.test(w.text)) continue;
      const text = part.map(x => x.text).join(' ').replace(/[,.;:]+$/, ''), long = part.at(-1).end - part[0].start;
      if (part.length >= 2 && part.length <= 4 && long >= .4 && !said.has(bare(text))) { said.add(bare(text)); out.push({scene: i + 1, start: part[0].start, text: [text.toUpperCase()]}); }
      part = [];
    }
  });
  return out;
}

/** Each entry of the spec with the second it lands and the second it leaves. */
export function place(entries, scenes, words) {
  const timed = entries.map((e, i) => {
    const name = `scenes[${i}]`, scene = scenes[0]?.n ? scenes.find(s => s.n === e.scene) : scenes[e.scene - 1], kind = GRAPHICS.filter(k => e[k] !== undefined);
    if (!scene) throw Error(`${name}: there is no scene ${e.scene}. The cut has ${scenes.length}: ${scenes.map((s, n) => `${s.n ?? n + 1} "${s.text}"`).join('; ')}`);
    if (kind.length !== 1) throw Error(`${name} needs exactly one graphic: ${GRAPHICS.join(', ')}.`);
    const inside = words.filter(w => w.start >= scene.at - .02 && w.start < scene.end - .02);
    const hear = (word, from) => { const w = inside.find(w => w.start >= from && bare(w.text) === bare(word)); if (!w) throw Error(`${name}: "${word}" is not said in scene ${e.scene}: "${scene.text}".`); return w; };
    const start = e.start ?? (e.says ? hear(e.says, 0).start : scene.at);
    // A terminal's typing and the file dropping in land on words too ("type", "drop"), or on seconds into the video.
    const when = v => typeof v === 'string' ? hear(v, 0).start : v, at = {...(e.typing !== undefined ? {typing: when(e.typing)} : {}), ...(e.dropping !== undefined ? {dropping: when(e.dropping)} : {})};
    return {...e, ...at, name, kind: kind[0], start: r3(start), end: r3(e.end ?? (e.until ? hear(e.until, start).end : scene.end))};
  }).sort((a, b) => a.start - b.start);
  // A graphic ends where the next graphic starts, an effect where the next effect does: the two may share a moment.
  const lane = e => e.kind === 'effect';
  timed.forEach((e, i) => { const next = timed.slice(i + 1).find(x => lane(x) === lane(e)); if (next && next.start < e.end) e.end = next.start; });
  for (const e of timed) if (e.end - e.start < SHORTEST) {
    if (e.start !== undefined && entries.some(x => x.start !== undefined)) { e.skip = true; continue; }      // the template's own choice: leave it out
    throw Error(`${e.name}: it would be on screen for ${(e.end - e.start).toFixed(2)} s, too short to read. Land it on an earlier word ("says"), or drop the one after it.`);
  }
  return timed.filter(e => !e.skip);
}

// Full-screen effects and transitions, placed by the template so nobody has to write them: the first of each list that the
// theme has is used, in turn. Layout effects take over the whole frame for a beat at a scene's start; a beat effect hits on
// the cut; a transition carries one scene into the next.
const LAYOUT = ['punch_zoom', 'mosaic', 'slot_reveal', 'strip_split'], HIT = ['mono_flash', 'zoom_blur'];
const MOVES = ['strip_wipe', 'flash_cut', 'card_punch', 'zoom_through', 'mosaic_flip', 'swing_doors', 'tile_flip', 'accordion_fold'];
const TAKE = ['whoosh_fast', 'impact', 'whoosh_low', 'punch', 'trailer_hit'];      // a takeover lands on a sound, never the same twice in a row
const AMOUNTS = ['none', 'some', 'lots'];

/** The effects and transitions for "some" (every other scene) or "lots" (every scene), none where a card covers the cut.
 *  The hook plays clean (the face and the first words carry it); the first takeover lands on the second scene. */
export function motion(amount, scenes, covered, root, theme) {
  if (!AMOUNTS.includes(amount)) throw Error(`"effects" must be one of ${AMOUNTS.map(a => `"${a}"`).join(', ')}, not "${amount}".`);
  const effects = [], transitions = [];
  if (amount === 'none') return {effects, transitions};
  const has = kind => { try { return new Set(JSON.parse(readFileSync(join(root, 'library/themes', theme, kind, 'catalog.json'), 'utf8')).items.map(i => i.id)); } catch { return new Set(); } };
  const fx = has('effects'), tr = has('transitions');
  const layout = LAYOUT.filter(n => fx.has(n)), hit = HIT.filter(n => fx.has(n)), moves = MOVES.filter(n => tr.has(n));
  const carded = t => covered.some(([a, b]) => t >= a - .05 && t < b);
  const every = amount === 'lots' ? 1 : 2;
  let l = 0, h = 0, m = 0;
  scenes.forEach((s, i) => {
    const long = s.end - s.at;
    if (i === 0 || i % every || long < 1.2 || carded(s.at + .05)) return;
    // Scenes alternate a layout effect (a full-frame takeover, ended before a card comes in) with a transition and a hit on the cut.
    if ((i / every) % 2 === 0 || !moves.length) {
      const card = covered.find(([a]) => a > s.at), seconds = Math.min(1.4, long - .2, card ? card[0] - s.at - .05 : 9);
      if (layout.length && seconds >= .6) effects.push({name: layout[l++ % layout.length], at: r3(s.at), seconds: r3(seconds), amount: 1, where: 'all', sound: TAKE[l % TAKE.length]});
      else if (hit.length) effects.push({name: hit[h++ % hit.length], at: r3(s.at), seconds: .4, amount: .9, where: 'in'});
      return;
    }
    if (!carded(s.at - .05)) transitions.push({name: moves[m++ % moves.length], at: r3(s.at), seconds: .5});
    if (hit.length && amount === 'lots') effects.push({name: hit[h++ % hit.length], at: r3(s.at), seconds: .4, amount: .9, where: 'in'});
  });
  return {effects, transitions};
}

export default async function build(ctx) {
  const {spec, dir, project, root} = ctx, json = file => JSON.parse(readFileSync(join(dir, file), 'utf8'));
  if (!existsSync(join(dir, 'faces.json')) || !existsSync(join(dir, 'words.json'))) throw Error('This template works on a cut take. Make the draft first, then run "graphics" (node pipeline/graphics.mjs <project>), which cuts it and calls this template.');
  const themes = readdirSync(join(root, 'library/themes'), {withFileTypes: true}).filter(d => d.isDirectory() && /^[a-z0-9-]+$/.test(d.name)).map(d => d.name);
  const want = asked(spec, themes), theme = want.theme ?? 'modern', themeFile = join(root, 'library/themes', theme, 'theme.json');
  if (!/^[a-z0-9-]+$/.test(theme) || !existsSync(themeFile)) throw Error(`There is no theme "${theme}".`);
  const own = JSON.parse(readFileSync(themeFile, 'utf8')).look?.accent, accent = want.accent ?? (/^#[0-9a-f]{6}$/i.test(own ?? '') ? own : '#38BDF8');
  if (!/^#[0-9a-f]{6}$/i.test(accent)) throw Error(`"accent" must be a colour such as "#38BDF8", not "${accent}".`);
  const words = json('words.json').words, faces = json('faces.json'), duration = faces.duration;
  // "only": the scenes to fill in now, by number; the rest of the storyboard that is there stays as it is. With none of them
  // ([]) and no storyboard yet, the cut alone: its zooms and captions, and no graphics.
  let only = Array.isArray(spec.only) ? spec.only.map(Number) : null;
  const saved = only && existsSync(join(dir, 'storyboard.json')) ? json('storyboard.json') : null, there = saved?.sections?.length ? saved : null, entries = spec.scenes ?? [];
  if (only && !there) only = [...new Set([...only, ...entries.map(e => Number(e.scene))])];      // nothing to add to yet: every scene planned so far goes in
  const draft = existsSync(join(dir, 'out/draft/draft.json')) ? json('out/draft/draft.json') : null, scenes = scenesIn(there, words) ?? scenesOf(draft, words, duration);
  for (const n of only ?? []) if (!scenes.some((s, i) => (s.n ?? i + 1) === n)) throw Error(`There is no scene ${n} in this video${there ? ' any more' : ''}. Its scenes are: ${scenes.map((s, i) => `${s.n ?? i + 1} "${s.text}"`).join('; ')}`);
  // No spec of scenes: the short phrases as tabs, and for a busy edit a graphic drawn from what each scene says.
  const tabs = only || spec.scenes?.length ? [] : phrases(scenes, words), drawn = !only && !spec.scenes?.length && want.busy;
  // Scene by scene, an entry with no graphic ({"scene": 4}) leaves that scene on the speaker's face. What was planned for the
  // scenes that are done only says what lies next to the new ones: if it no longer fits (its word was trimmed away) it is let go.
  const shows = list => place(list.filter(e => GRAPHICS.some(k => e[k] !== undefined)), scenes, words), done = only ? entries.filter(e => !only.includes(Number(e.scene))) : [];
  const placed = only ? [...shows(entries.filter(e => only.includes(Number(e.scene)))), ...[...new Set(done.map(e => e.scene))].flatMap(n => { try { return shows(done.filter(e => e.scene === n)); } catch { return []; } })].sort((a, b) => a.start - b.start)
    : place(entries.length ? entries : [...tabs, ...(drawn ? choose(scenes, words, place(tabs, scenes, words)) : [])], scenes, words);
  const letters = inkOn(accent), modern = theme === 'modern' ? {} : {theme: 'modern'}, claude = {theme: 'ui/claude'};
  // What an "effect" entry may name: the theme's effects and the shared ones; and the sounds one may bring.
  const ids = (...folders) => new Set(folders.flatMap(f => { try { return JSON.parse(readFileSync(join(root, f, 'catalog.json'), 'utf8')).items.map(i => i.id); } catch { return []; } }));
  const fxNames = ids(`library/themes/${theme}/effects`, 'library/_shared/edit-fx', 'library/_shared/element-fx', 'library/_shared/overlay-fx', 'library/_shared/signature'), sounds = ids('library/_shared/sfx');
  const planned = [];          // the effects the plan names, each on its own moment

  const overlays = [], layouts = [{at: 0, to: 'full', ramp: 0}], zooms = [], covered = [];
  // The face over a stretch: the top of its box, its chin, and its brow (the forehead's top, as the face checks measure it).
  const faceAt = (a, b) => { const seen = faces.track.filter(t => t[0] >= a && t[0] <= b); return seen.length ? {top: Math.min(...seen.map(t => t[2])) * 1920, chin: Math.max(...seen.map(t => t[2] + t[4])) * 1920, brow: Math.min(...seen.map(t => t[2] - .2 * t[4])) * 1920} : {top: 700, chin: 1100, brow: 600}; };
  const pieceOf = e => { if (!/^[a-z0-9-]+\/[a-z0-9-]+$/.test(String(e.piece))) throw Error(`${e.name}: "piece" must be a piece's id with its category, such as "three/bar-chart-3d", not "${e.piece}".`); return String(e.piece); };
  const propsOf = e => e.props && typeof e.props === 'object' && !Array.isArray(e.props) ? e.props : {};
  let cards = 0;
  const loud = new Set();       // the big moments of a full-frame stretch (a word, a figure): a punch-in lands on each
  const above = new Map();      // those set above the head, with their lowest pixel: a punch-in may not push the face into them
  for (const e of placed) {
    const {start, end} = e, life = end - start, add = (piece, props, more = {}) => { overlays.push({piece, start, end, ...more, props}); return overlays.at(-1); };
    if (e.kind === 'text') {
      const lines = [e.text].flat().map(String).slice(0, 3), size = Math.max(...lines.map(l => l.length)) > 16 ? 72 : 92, face = faceAt(start, end);
      // Above the head; on the chest when the face is too high for that.
      const high = 300, fits = face.top > high + (lines.length - 1) * size * 1.5 + size * .8;
      add('overlays/label-tabs', {lines, y: fits ? high : Math.round(Math.min(1250, face.chin + 130)), size, fill: accent, color: letters});
      continue;
    }
    if (e.kind === 'word') {
      // Behind the head in the accent colour; where the head is too high for that (or the look says so), in an accent slot.
      const face = faceAt(start, end), word = String(e.word);
      if (!e.look || (e.look === 'behind' && face.top >= 560)) loud.add(add('overlays/big-word', {word, y: 470, size: 250, step: .03, ...(e.look ? {color: accent} : {})}, {behind: 'person', ...modern}));
      else {
        const high = face.brow >= 380 + 85 + (e.kicker ? 38 : 0) + 16, y = high ? 380 : Math.round(Math.min(1300, face.chin + 160));
        const o = add('overlays/slot-word', {word, sub: e.kicker ? String(e.kicker) : '', y, size: 120, fill: accent, color: letters}, modern);
        loud.add(o); if (high) above.set(o, y + 85 + (e.kicker ? 38 : 0));
      }
      continue;
    }
    if (e.kind === 'effect') {
      // A named effect on the moment it belongs to: police lights on "sirens", a sunset on "sunset". It changes the
      // footage, so it never takes a graphic's place, and it brings its own sound when the plan names one.
      const name = String(e.effect);
      if (!fxNames.has(name)) throw Error(`${e.name}: there is no effect "${name}" in ${theme} or the shared library. contentskills_list_library_items {"slug": "${theme}", "category": "effects"} lists the theme's.`);
      if (e.sound !== undefined && e.sound !== null && !sounds.has(String(e.sound))) throw Error(`${e.name}: there is no sound "${e.sound}". The sounds are: ${[...sounds].join(', ')}.`);
      const props = e.props && typeof e.props === 'object' && !Array.isArray(e.props) ? {props: e.props} : {};
      planned.push({name, at: start, seconds: r3(life), amount: 1, where: 'all', ...props, ...(e.sound !== undefined ? {sound: e.sound === null ? null : String(e.sound)} : {})});
      continue;
    }
    if (e.kind === 'piece' && e.place !== 'card') {
      // A piece named by itself (a 3D scene, a Lottie animation, one made for this very moment): over the clip, or the whole screen.
      const place = e.place ?? 'full'; if (!PLACES.includes(place)) throw Error(`${e.name}: "place" must be one of ${PLACES.map(p => `"${p}"`).join(', ')}, not "${e.place}".`);
      add(pieceOf(e), propsOf(e), {...(place === 'full' ? {cutaway: true, region: {x: 0, y: 0, width: 1080, height: 1920}} : {}), ...(e.theme ? {theme: String(e.theme)} : {})});
      continue;
    }
    if (e.kind === 'stat') {
      // The figure counts up in the accent colour, above the head when there is room, else on the chest.
      if (e.stat?.value === undefined) throw Error(`${e.name}: "stat" needs "value" (and a "label"): {"value": "9", "label": "PLATFORMS"}.`);
      const face = faceAt(start, end), bottom = (y, size) => y + size * .36 + 84, fit = [[390, 220], [350, 170]].find(([y, size]) => face.brow >= bottom(y, size) + 16), up = !!fit;
      const [y, size] = fit ?? [Math.round(Math.min(1250, face.chin + 170)), 180];
      const o = add('overlays/stat', {value: String(e.stat.value), label: String(e.stat.label ?? ''), note: '', color: accent, y, size}, modern);
      loud.add(o); if (up) above.set(o, bottom(y, size));
      continue;
    }
    const backdrop = ['chart', 'picture', 'piece'].includes(e.kind) ? INK : accent;
    covered.push([start, end]); layouts.push({at: start, to: 'bottom', ramp: 0, backdrop}); cards++;
    if (e.kind === 'terminal') {
      // Claude Code opens, the command types as it is said, the video drops in when the speaker says so, and it is sent.
      const at = t => r3(Math.max(0, Math.min(life - .5, t - start))), typeAt = Math.max(.9, at(e.typing ?? start + 1)), command = String(e.terminal);
      const typeFor = r3(Math.min(1.6, Math.max(.6, command.length * .045), life - typeAt - .6)), dropAt = e.file ? Math.max(at(e.dropping ?? end), typeAt + typeFor + .1) : 99;
      add('overlays/terminal', {command, file: String(e.file ?? ''), reply: 'On it…', cwd: '~', open: false, launchAt: .3, typeAt: r3(typeAt), typeFor, dropAt: r3(dropAt), sendAt: r3(Math.min(life - .3, (e.file ? dropAt : typeAt + typeFor) + .6)), x: 50, y: 200, w: 980, h: 700, size: 34}, claude);
    }
    if (e.kind === 'prompt') { const typeFor = Math.min(1.2, life * .45); add('overlays/prompt', {text: String(e.prompt), status: 'Working on it…', typeAt: .2, typeFor: r3(typeFor), sendAt: r3(Math.min(life - .4, .35 + typeFor)), y: 400}, claude); }
    if (e.kind === 'steps') {
      const items = (e.steps.items ?? []).slice(0, 5).map(x => [x].flat()), each = Math.max(0, (life - .6) / Math.max(1, items.length));
      if (!items.length) throw Error(`${e.name}: "steps" needs "items".`);
      add('overlays/worklog', {title: String(e.steps.title ?? 'Working…'), label: 'WORKING', steps: items.map(([label, detail = ''], i) => ({label: String(label), detail: String(detail), at: r3(.1 + i * Math.min(.6, each))})), doneAt: r3(.1 + items.length * Math.min(.6, each)), done: 'Done', y: 230}, claude);
    }
    if (e.kind === 'chart') {
      const items = (e.chart.items ?? []).slice(0, 5);
      if (!items.length || items.some(([label, value]) => !label || typeof value !== 'number')) throw Error(`${e.name}: "chart" needs "items" as [label, number] pairs.`);
      add('d3/bar-chart', {title: String(e.chart.title ?? ''), unit: String(e.chart.unit ?? ''), note: false, ...(e.chart.figures === false ? {values: false} : {}), items: items.map(([label, value], i) => ({label: String(label), value, tone: i === items.length - 1 ? 'cobalt' : 'steel'}))}, {region: {x: 180, y: 225, width: 720, height: 720}, offset: r3(Math.max(0, Math.min(1.3, 2.2 - life))), ...modern});
    }
    if (e.kind === 'piece') add(pieceOf(e), propsOf(e), {region: {x: 60, y: 225, width: 960, height: 720}, ...(e.theme ? {theme: String(e.theme)} : {})});
    if (e.kind === 'messages') { const items = e.messages.slice(0, 4); add('overlays/notif-stack', {y: 230, gap: r3(Math.min(.55, life / (items.length + 1))), max: 4, items: items.map(([title, body = '']) => ({title: String(title), body: String(body)}))}); }
    if (e.kind === 'picture') {
      const file = String(e.picture).replace(/^\/?projects\/[^/]+\//, '');
      if (file.split('/').includes('..') || !existsSync(join(dir, file))) throw Error(`${e.name}: there is no file "${e.picture}" in this project. Upload it first.`);
      add('overlays/picture-pop', {src: `/projects/${project}/${file}`, x: 60, y: 230, width: 960, height: 680, radius: 20});
    }
  }
  // Back to full frame where a card leaves and no other takes its place.
  for (const [, end] of covered) if (end < duration - .05 && !covered.some(([a]) => Math.abs(a - end) < .05)) layouts.push({at: end, to: 'full', ramp: 0});
  layouts.sort((a, b) => a.at - b.at); if (layouts[1]?.at === 0) layouts.shift();

  // The template's own effects keep off the cards and off the effects the plan placed.
  const {effects, transitions} = motion(want.effects, scenes, [...covered, ...planned.map(f => [f.at, f.at + f.seconds])].sort((a, b) => a[0] - b[0]), root, theme);
  // A big word or figure is not drawn under a takeover: it waits for the takeover to end, if it is still up long enough.
  for (const o of loud) {
    const over = effects.find(f => f.where === 'all' && o.start >= f.at - .02 && o.start < f.at + f.seconds);
    if (over && o.end - (over.at + over.seconds) >= SHORTEST + .4) o.start = r3(over.at + over.seconds);
  }
  effects.push(...planned); effects.sort((a, b) => a.at - b.at);
  // A hard punch-in on every stretch that plays full frame: a little closer, then closer still on a word near its middle.
  for (const s of scenes) {
    let from = s.at;
    for (const [a, b] of [...covered.filter(([a, b]) => b > s.at && a < s.end), [s.end, s.end]]) {
      const to = Math.min(a, s.end);
      if (to - from >= .5) {
        const inner = words.filter(w => w.start > from + .45 && w.start < to - .45), middle = (from + to) / 2, w = inner.sort((x, y) => Math.abs(x.start - middle) - Math.abs(y.start - middle))[0];
        // A busy edit punches harder, on the moment its big word or figure lands.
        const hit = want.busy && [...loud].find(o => o.start > from + .45 && o.start < to - .45);
        if (hit) zooms.push({start: r3(from), end: hit.start, scale: 1.06, rampIn: 0, rampOut: 0}, {start: hit.start, end: r3(to), scale: 1.26, rampIn: 0, rampOut: 0});
        else if (w) zooms.push({start: r3(from), end: w.start, scale: 1.06, rampIn: 0, rampOut: 0}, {start: w.start, end: r3(to), scale: 1.18, rampIn: 0, rampOut: 0});
        else zooms.push({start: r3(from), end: r3(to), scale: 1.12, rampIn: 0, rampOut: 0});
      }
      from = Math.max(from, b);
    }
  }
  // A jump cut inside a stretch changes the framing, so it reads as a punch, not a skip. A busy edit also never holds one
  // framing for much more than two seconds: a long stretch steps in or out on the word nearest its middle.
  const split = (i, t) => { const z = zooms[i]; zooms.splice(i, 1, {...z, end: r3(t)}, {...z, start: r3(t), scale: r3(z.scale >= 1.12 ? z.scale - .1 : z.scale + .1)}); };
  for (let i = 0; want.busy && i < zooms.length; i++) {
    const z = zooms[i], middle = (z.start + z.end) / 2, w = words.filter(w => w.start > z.start + .8 && w.start < z.end - .8).sort((x, y) => Math.abs(x.start - middle) - Math.abs(y.start - middle))[0];
    if (z.end - z.start > 2.6 && w) split(i--, w.start);
  }
  let joined = 0;
  const cut = there && existsSync(join(dir, 'edit/edl.json')) ? json('edit/edl.json') : null;      // trimmed since the draft: its own record says where the joins are now
  for (const seg of (cut?.trims?.length && cut.segments) || (draft?.segments ?? [])) { joined += seg.out - seg.in; const i = zooms.findIndex(z => joined > z.start + .3 && joined < z.end - .3); if (i >= 0) split(i, joined); }
  // No closer than the face allows: a punch-in pushes toward the face, and where the face is high in the frame it would
  // rise under the app's top bar (the quality check after the make fails on that). Too little room for any: no zoom.
  for (let i = zooms.length - 1; i >= 0; i--) {
    const z = zooms[i], top = Math.max(220, ...[...above].filter(([o]) => o.start < z.end && o.end > z.start).map(([, y]) => y)), room = Math.floor(zoomRoom(faces.track, z.start, z.end, top) * 100) / 100;
    if (z.scale > room) { if (room < 1.03) zooms.splice(i, 1); else z.scale = room; }
  }
  const title = text => { const t = text.replace(/[.!?,]+$/, ''); return t.length <= 42 ? t : t.slice(0, 42).replace(/\s+\S*$/, '') + '…'; };
  const backed = () => { const items = JSON.parse(readFileSync(join(root, 'library/themes', theme, 'captions/catalog.json'), 'utf8')).items; return (items.find(i => i.backed) ?? items[0]).id; };
  const storyboard = {
    title: spec.title ?? title(scenes[0].text), theme, captions: theme === 'modern' ? 'coal-tab' : backed(),
    footage: {file: 'footage.mp4', duration},
    ...(theme === 'modern' ? {style: {name: 'talking-head', theme, colors: {accent}, captions: {font: 'Montserrat', weight: 800, size: 6.2, case: 'upper', color: WHITE, highlight: {mode: 'color', color: accent}, future: 'hide', words: 3, background: {mode: 'box', color: INK, opacity: .94, radius: .12}}}} : {}),
    layouts, zooms, effects, transitions, overlays,
    captionTrack: layouts.slice(1).map(l => captionStep(l, duration)),      // no "plan": the template is the plan
    sections: scenes.map((s, i) => ({id: `scene-${s.n ?? i + 1}`, title: title(s.text), start: r3(s.at), end: r3(s.end), job: i === 0 ? 'hook' : i === scenes.length - 1 ? 'ask' : 'demo'})),
    template: {id: 'talking-head', graphics: placed.length},
  };
  const write = it => writeFileSync(join(dir, 'storyboard.json'), JSON.stringify(it, null, 2) + '\n');
  if (only) {
    // The cut alone has no effects or transitions of its own yet: each comes with its scene.
    const plain = there ?? {...storyboard, effects: [], transitions: [], template: {id: 'talking-head', graphics: 0}};
    const filled = only.length ? fillScenes(plain, storyboard, only.map(n => `scene-${n}`), {look: Boolean(spec.relook)}) : plain;
    if (!filled) throw Error('These scenes could not be put into the storyboard that is there: its sections are not the scenes of this cut any more.');
    write(filled);
    const mine = placed.filter(e => only.includes(e.scene));
    console.log(only.length ? `Scene${only.length > 1 ? 's' : ''} ${only.join(', ')}: ${mine.length} graphic${mine.length === 1 ? '' : 's'}${mine.length ? ` (${mine.map(e => e.kind).join(', ')})` : ''}.` : `${scenes.length} scenes, the cut alone. The graphics go on scene by scene.`);
    return;
  }
  write(storyboard);
  console.log(`${scenes.length} scenes, ${placed.length} graphics (${cards} with a card), ${effects.length} effects, ${transitions.length} transitions${spec.scenes?.length ? '' : drawn ? '. No scenes were given, so the graphics come from what is said' : '. No spec was given, so only short phrases were set as text'}.`);
  // A minimal edit leaves scenes on the face on purpose; a busy one is told which are still bare (an effect counts).
  const shown = [...placed.map(e => [e.start, e.end]), ...planned.map(f => [f.at, f.at + f.seconds])];
  const plain = scenes.map((s, i) => shown.some(([a, b]) => a < s.end && b > s.at) ? null : i + 1).filter(Boolean);
  if (plain.length && want.busy) console.log(`Scenes with nothing on them yet: ${plain.join(', ')}.`);
}
