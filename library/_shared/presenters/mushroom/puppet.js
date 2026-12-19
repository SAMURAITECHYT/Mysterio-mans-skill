// The mushroom as a puppet: writes one Lottie animation of the whole performance (acts.js) with every joint keyframed.
// The parts it shares with the idle character (cap, gills, skin, feet, mouth) come from body.json and mouth.json, so the
// two always look the same; the arms, the hands with fingers, the eyes and the phone are drawn here.
import {MUSHROOM as C, OUT, ellipse, fill, group, line, path, still, stroke} from '../lottie-draw.js';
import {BUILD} from '../acts.js';

const LIMB = 32, HAND = 1.12, WHITE = '#ffffff';
const LINEAR = {i: {x: [1], y: [1]}, o: {x: [0], y: [0]}};

/** A property that follows sampled values, one per frame, keeping only the frames a straight line between its neighbours would miss. */
function follow(frames, value, slack) {
  const at = f => [value(f)].flat(), first = at(0), keep = [0]; let moves = false;
  for (let f = 1, from = 0; f < frames; f++) {
    const v = at(f); if (!moves && v.some((x, k) => Math.abs(x - first[k]) > slack)) moves = true;
    if (f === frames - 1) { keep.push(f); break; }
    const a = at(from), next = at(f + 1);
    let straight = f + 1 - from < 40;
    for (let g = from + 1; straight && g <= f; g++) { const u = (g - from) / (f + 1 - from), m = at(g); if (m.some((x, k) => Math.abs(x - (a[k] + (next[k] - a[k]) * u)) > slack)) straight = false; }
    if (!straight) { keep.push(f); from = f; }
  }
  if (!moves) return still(first.length > 1 ? first : first[0]);
  return {a: 1, k: keep.map((f, i) => ({t: f, s: at(f).map(x => +x.toFixed(3)), ...(i < keep.length - 1 ? LINEAR : {})}))};
}
/** A property that holds each value until it changes. */
function hold(frames, value) {
  const k = []; let last;
  for (let f = 0; f < frames; f++) { const v = value(f); if (v !== last) k.push({t: f, s: [v], h: 1}); last = v; }
  return k.length > 1 ? {a: 1, k} : still(k[0].s[0]);
}
const turned = (items, tr) => { const g = group(items); Object.assign(g.it.at(-1), tr); return g; };

/** Hands, drawn from the wrist with the fingers along +y and the thumb at +x. "soft" parts are outlined as one silhouette; "marks" are lines on top. */
const bar = (x1, y1, x2, y2, w) => ({bar: [x1, y1, x2, y2, w]}), ball = (w, h, x, y) => ({ball: [w, h, x, y]});
const HANDS = {
  mitt: {soft: [ball(50, 54, 0, 22), bar(12, 14, 25, 25, 17)]},
  fist: {soft: [ball(54, 50, 0, 21), bar(12, 10, 23, 24, 18)], marks: [[-13, 31, -13, 41], [0, 33, 0, 44]]},
  point: {soft: [ball(50, 46, 0, 18), bar(-4, 28, -4, 72, 20), bar(14, 14, 23, 30, 17)], marks: [[9, 32, 9, 40]]},
  two: {soft: [ball(50, 46, 0, 18), bar(-9, 28, -21, 72, 19), bar(7, 28, 17, 73, 19), bar(16, 12, 10, 26, 16)]},
  open: {soft: [ball(52, 46, 0, 20), bar(-14, 28, -27, 60, 18), bar(0, 32, -2, 71, 18), bar(13, 28, 22, 63, 18), bar(18, 14, 42, 24, 17)]},
  thumb: {soft: [ball(52, 52, 0, 22), bar(10, 18, 47, 12, 21)], marks: [[-20, 18, -6, 18], [-21, 29, -6, 29]]},
  you: {soft: [ball(70, 66, 0, 22), bar(22, 8, 42, 2, 20)], rings: [[40, 40, -6, 26]], marks: [[-14, 22, -4, 18]]},
};
const shapeOf = (part, color, extra) => part.bar
  ? group([line(part.bar.slice(0, 2), part.bar.slice(2, 4)), stroke(color, part.bar[4] + extra)])
  : group([ellipse([part.ball[0] + extra, part.ball[1] + extra], part.ball.slice(2)), fill(color)]);

/**
 * @param perf   what acts.js perform() returned
 * @param parts  {body, mouth}: the character's own files
 * @param voice  {open, round}: the mouth track, 60 a second (presenter.js mouthTrack)
 * @param place  {width, height, scale}: the frame, and the size of the character in it
 */
export function puppet(perf, {body, mouth}, voice, {width, height, scale}) {
  const {frames, tracks: T, states: S} = perf, copy = v => JSON.parse(JSON.stringify(v)), part = name => copy(body.layers.find(l => l.nm === name).shapes);
  const open = f => voice.open[Math.min(f, voice.open.length - 1)] ?? 0, layers = [], MID = BUILD.middle;
  const add = (nm, shapes, ks = {}, parent = null, more = {}) => { const ind = layers.length + 1; layers.push({ddd: 0, ind, ty: shapes ? 4 : 3, nm, sr: 1, ao: 0, bm: 0, ip: 0, op: frames, st: 0, ...(parent ? {parent} : {}), ks: {o: still(100), r: still(0), p: still([0, 0, 0]), a: still([0, 0, 0]), s: still([100, 100, 100]), ...ks}, ...(shapes ? {shapes} : {}), ...more}); return ind; };

  // ----- the skeleton: where it stands > the body (jump, lean, squash, a little stretch on loud syllables) > the head
  const pop = f => { const t = f / perf.fps; return t < .4 ? 1 - Math.pow(1 - t / .4, 3) * .45 : 1; };            // springs up at the start
  const root = add('stands', null, {a: still([MID, BUILD.feet, 0]), p: follow(frames, f => [T.x[f], T.ground[f], 0], .15), s: follow(frames, f => [scale * 100 * pop(f), scale * 100 * pop(f), 100], .05)});
  const trunk = add('body', null, {a: still([MID, 585, 0]), p: follow(frames, f => [MID, 585 - T.y[f], 0], .15), r: follow(frames, f => T.lean[f], .03),
    s: follow(frames, f => { const q = T.squash[f], o = open(f), breath = .008 * Math.sin(f / perf.fps * 2.6); return [100 * (1 + q * .7 - .02 * o - breath), 100 * (1 - q + .035 * o + breath), 100]; }, .06)}, root);
  const head = add('head', null, {a: still([MID, 440, 0]), p: still([MID, 440, 0]), r: follow(frames, f => T.head[f], .03)}, trunk);

  // ----- arms: two copies of each, one behind the body and one in front of it; the pose says which is seen
  const limb = (side, where) => {
    const n = side < 0 ? 'L' : 'R', hands = S['hand' + n], used = [...new Set(hands)].filter(h => HANDS[h]);
    if (!S['front' + n].includes(where)) return null;
    const since = new Int32Array(frames); for (let f = 1; f < frames; f++) since[f] = hands[f] === hands[f - 1] ? since[f - 1] + 1 : 0;       // a hand that changes shape gives a quick pop, which hides the swap
    since[0] = 99; for (let f = 1; f < frames && hands[f] === hands[0]; f++) since[f] = 99;
    const grow = f => HAND * (since[f] < 10 ? .78 + .3 * Math.sin(Math.min(1, since[f] / 7) * Math.PI * .62) : 1);
    const copyOf = draw => {
      const palm = turned(used.map(h => turned(draw.hand(HANDS[h]), {o: hold(frames, f => hands[f] === h ? 100 : 0)})), {p: still([0, BUILD.fore]), r: follow(frames, f => -side * T[n + 'h'][f], .1), s: follow(frames, f => [100 * side * grow(f), 100 * grow(f)], .4)});
      return turned([turned([palm, ...draw.limb(BUILD.fore)], {p: still([0, BUILD.upper]), r: follow(frames, f => -side * T[n + 'e'][f], .06)}), ...draw.limb(BUILD.upper)], {p: still([MID + side * BUILD.shoulder[0], BUILD.shoulder[1]]), r: follow(frames, f => -side * T[n + 's'][f], .06)});
    };
    const coat = (color, extra) => copyOf({hand: h => h.soft.map(x => shapeOf(x, color, extra)), limb: long => [group([line([0, 0], [0, long]), stroke(color, LIMB + extra)])]});
    const marks = copyOf({hand: h => [...(h.marks ?? []).map(([a, b, c, d]) => group([line([a, b], [c, d]), stroke(C.line, 4)])), ...(h.rings ?? []).map(([w, t, x, y]) => group([ellipse([w, t], [x, y]), fill(C.skin), stroke(C.line, 4.5)]))], limb: () => []});
    // in front, a patch of skin over the shoulder's inner edge joins the arm to the body
    const joint = where === 'front' ? [group([ellipse([30, 34], [MID + side * (BUILD.shoulder[0] - 13), BUILD.shoulder[1] + 2]), fill(C.skin)])] : [];
    return {shapes: [marks, ...joint, coat(C.skin, 0), coat(C.line, 2 * OUT)], ks: {o: hold(frames, f => S['front' + n][f] === where ? 100 : 0)}};
  };
  const arms = where => { for (const side of [-1, 1]) { const l = limb(side, where); if (l) add(`arm-${where}-${side < 0 ? 'left' : 'right'}`, l.shapes, l.ks, trunk); } };
  arms('front');

  if (S.prop.includes('phone')) {
    const since = new Int32Array(frames); for (let f = 1; f < frames; f++) since[f] = S.prop[f] === 'phone' ? since[f - 1] + 1 : 0;      // it pops up once the hands are nearly there
    const box = (w, h, r) => ({ty: 'rc', p: still([0, 0]), s: still([w, h]), r: still(r)}), size = f => { const k = since[f] - 7; return k > 0 ? Math.min(1, k / 8) * (1 + .16 * Math.sin(Math.min(1, k / 14) * Math.PI)) : 0; };
    add('phone', [group([ellipse([9, 9], [0, 46]), fill('#cfcac0')]), group([box(50, 78, 7), fill('#f4f1e8')]), group([box(68, 112, 14), fill('#2a2825'), stroke(C.line, OUT)])],
      {p: still([190, 416, 0]), r: still(-9), s: follow(frames, f => [100 * size(f), 100 * size(f), 100], .5)}, trunk);
  }

  // ----- the head: the face slides a little the way it looks and the cap sits loose on top
  const slide = (far, down) => follow(frames, f => [far * T.lookX[f], down * T.lookY[f], 0], .1), steady = shapes => { for (const g of shapes) if (g.ty === 'gr') g.it.at(-1).r = still(0); return shapes; };
  add('cap', steady(part('cap')), {a: still([MID, 270, 0]), p: follow(frames, f => [MID + 5 * T.lookX[f], 270 - T.capLift[f] + 3 * T.lookY[f], 0], .1), r: follow(frames, f => T.capTurn[f], .04)}, head);
  const M = mouth.meta?.mouthFrames ?? 20;
  add('mouth', null, {p: slide(19, 11)}, head, {ty: 0, refId: 'mouth', w: mouth.w, h: mouth.h, tm: hold(frames, f => +(((voice.round[Math.min(f, voice.round.length - 1)] ? M + 1 : 0) + Math.round(open(f) * M)) / perf.fps).toFixed(5))});
  const sees = kind => hold(frames, f => S.eyes[f] === kind ? 100 : 0), used = new Set(S.eyes);
  const eye = side => {
    const ball = (size, lids = true) => turned([group([ellipse([14, 14], [9, 11]), fill(WHITE, 85)]), group([ellipse([18, 20], [-8, -9]), fill(WHITE)]), group([ellipse([46, 56]), fill(C.eye)])], {s: lids ? follow(frames, f => [100 * size, 100 * size * Math.max(.07, T.lids[f]), 100], .6) : still([100 * size, 100 * size])});
    const arc = () => group([path([[-21, 9], [0, -12], [21, 9]], [[0, 0], [-13, 0], [-3, -12]], [[3, -12], [13, 0], [0, 0]], false), stroke(C.eye, 9)]);
    const kinds = {
      open: () => [ball(1)], wide: () => [ball(1.16, false)], happy: () => [arc()],
      wink: () => side < 0 ? [ball(1, false)] : [arc()],
      squeeze: () => [group([line([-15 * -side, -17], [13 * -side, 0]), line([13 * -side, 0], [-15 * -side, 17]), stroke(C.eye, 9)])],
    };
    return turned(Object.entries(kinds).filter(([k]) => used.has(k)).map(([k, draw]) => turned(draw(), {o: sees(k)})), {p: still([MID + side * 46, 330])});
  };
  add('face', [eye(-1), eye(1), ...part('face').slice(2)], {p: slide(17, 10)}, head);

  // the skin is two parts, so the head can turn on the belly: both fills lie over both outlines
  const [shade, skull, belly] = part('skin')[0].it, shell = g => group([g.it[0], stroke(C.line, OUT * 2)]);
  for (const [nm, shape, on] of [['skin-shade', shade, trunk], ['skin-head', skull, head], ['skin-belly', belly, trunk], ['line-head', shell(skull), head], ['line-belly', shell(belly), trunk]]) add(nm, [copy(shape)], {}, on);
  add('gills', steady(part('gills')), {a: still([MID, 270, 0]), p: follow(frames, f => [MID + 5 * T.lookX[f], 270 - T.capLift[f] * .4, 0], .1), r: follow(frames, f => T.capTurn[f] * .6, .04)}, head);

  // ----- feet stay on the ground while the body squashes, and leave it with a jump
  const [left, right] = part('feet');
  for (const [nm, shape, lift] of [['foot-left', left, T.footL], ['foot-right', right, T.footR]]) add(nm, [shape], {p: follow(frames, f => [0, -T.y[f] - lift[f], 0], .15)}, root);
  arms('back');
  add('shadow', part('shadow'), {a: still([MID, 574, 0]), p: still([MID, 574, 0]), s: follow(frames, f => { const k = 1 / (1 + Math.max(0, T.y[f]) / 160); return [100 * k, 100 * k, 100]; }, .3), o: follow(frames, f => 100 / (1 + Math.max(0, T.y[f]) / 90), .5)}, root);

  return {v: '5.12.2', fr: perf.fps, ip: 0, op: frames, w: width, h: height, nm: 'mushroom-performance', ddd: 0, assets: [{id: 'mouth', layers: copy(mouth.layers)}], layers, meta: {g: 'library/_shared/presenters/mushroom/puppet.js'}};
}
