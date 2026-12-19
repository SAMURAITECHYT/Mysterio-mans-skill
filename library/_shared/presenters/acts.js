// What a presenter does with its body: named gestures at moments of the video, turned into a track for every joint.
// Nothing here draws. perform() returns plain numbers per frame and <name>/puppet.js writes them into one Lottie file.
//
// storyboard.presenter.acts = [{at: 2.6, do: 'point', to: [975, 1200]}, {at: 4.0, do: 'cheer', for: .6}]
//   at    seconds in the video: the moment the gesture lands (the arm starts a little earlier, as an animator would)
//   do    a name from ACTS below; "for": seconds it lasts (default: until the next one), then it goes back to talking
//   to    [x, y] in frame pixels: what "point", "press" and "look" aim at; "then" [x, y] with "over" seconds: the aim
//         sweeps on to there, to follow something that moves
//   hand  'left' or 'right' (as seen on screen; default: the side the target is on); "n": how many fingers "count" shows
//
// Every joint chases the pose of the moment on its own spring: the shoulder leads, the elbow and the hand follow late,
// and each settles past its mark and back. That is where the weight comes from. The springs always start at 0 s, so
// the frame at any time is the same in the player and in the render.

/** The character's build, in its own units (a 520 x 600 drawing whose feet stand at y 600). */
export const BUILD = {width: 520, feet: 600, middle: 260, shoulder: [108, 412], upper: 120, fore: 104, palm: 24};
export const FPS = 60;
const STEP = 2;                     // simulation steps per frame
const LEAP = .42;                   // seconds in the air between two places
const HANDOVER = .14;               // seconds one gesture takes to hand over to the next
const FASTEST = 1500;               // degrees a second an arm may turn
const lead = act => act.do === 'press' ? .3 : .1;       // seconds a pose starts before its moment (a press has to jump first)

const DEG = 180 / Math.PI, clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v)), ease = u => { const k = clamp(u); return k * k * (3 - 2 * k); }, wave = (t, hz, shift = 0) => Math.sin((t * hz + shift) * Math.PI * 2);
/** Arm angles are degrees from hanging straight down, opening outwards: 90 level, 180 straight up. */
const wrap = a => { while (a > 180) a -= 360; while (a <= -180) a += 360; return a; };

/** Shoulder and elbow that put the palm at (x, y): x outwards from the body's middle, y down. bend 1: elbow below the hand; -1: elbow outside it. */
export function reach(x, y, bend = 1) {
  const dx = x - BUILD.shoulder[0], dy = y - BUILD.shoulder[1], a = BUILD.upper, b = BUILD.fore + BUILD.palm, d = clamp(Math.hypot(dx, dy), Math.abs(a - b) + 12, a + b - 1);
  let to = Math.atan2(dx, dy) * DEG; if (to < -100 && bend > 0) to += 360;      // a place above and inwards is reached over the top; with the elbow outside, across the chest
  const s = to - bend * Math.acos(clamp((a * a + d * d - b * b) / (2 * a * d), -1, 1)) * DEG;
  return {s, e: bend * (180 - Math.acos(clamp((a * a + b * b - d * d) / (2 * a * b), -1, 1)) * DEG)};
}
/** One arm of a pose with its palm at a place. "fingers": the direction they point, as an arm angle. */
const at = (x, y, {bend = 1, hand = 'open', fingers = null, front = true} = {}) => { const {s, e} = reach(x, y, bend); return {s, e, h: fingers == null ? 0 : wrap(fingers - s - e), hand, front}; };
const arm = (s, e, hand = 'mitt', h = 0, front = false) => ({s, e, h, hand, front});
const HIP = () => at(136, 486, {bend: -1, hand: 'fist', front: false});
/** A jump: up at `from` (seconds), `dur` long, `high`; crouches before it and squashes as it lands. */
function hop(u, from, dur, high) {
  const d = u - from;
  if (d < 0) return {y: 0, squash: d > -.11 ? .11 * ease(1 + d / .11) : 0};
  if (d < dur) { const k = d / dur; return {y: high * 4 * k * (1 - k), squash: -.09 * Math.abs(1 - 2 * k)}; }
  return {y: 0, squash: .13 * Math.max(0, 1 - (d - dur) / .17)};
}
const both = (make, extra) => ({L: make(-1), R: make(1), ...extra});
const one = (side, main, other, extra) => ({[side < 0 ? 'L' : 'R']: main, [side < 0 ? 'R' : 'L']: other, ...extra});

/**
 * The gestures. Each gets the seconds since its moment (negative while it winds up) and what is around it:
 * {t, beat: 0..1 on each spoken word, odd: which word, aim(): where its target is, act}, and returns a pose.
 */
export const ACTS = {
  /** Hands low in front, one lifting on each word. */
  talk: (u, c) => both(side => { const up = c.beat * (c.odd === side > 0); return arm(30 + 12 * up, 84 + 30 * up, 'open', 12, true); }, {lean: 2 * wave(c.t, .45), head: 4 * wave(c.t, .6), look: [.35 * wave(c.t, .31), 0]}),
  /** Hands folded on the belly, at ease. */
  idle: (u, c) => both(side => at(40 + 3 * wave(c.t, .5, side * .1), 480, {bend: -1, hand: 'mitt'}), {lean: 1.6 * wave(c.t, .4), head: 3 * wave(c.t, .33), look: [.4 * wave(c.t, .27), 0]}),
  /** A hand raised and waved from the elbow, the other on the hip. */
  wave: (u, c) => one(c.side ?? -1, arm(100, 42 + 27 * wave(u, 3), 'open', 16 * wave(u, 3, -.18), true), HIP(), {lean: 4 * wave(u, 1.5), head: 7 * wave(u, 1.5, .1), eyes: 'happy', ...hop(u, .04, .34, 46)}),
  /** Both arms thrown up, jumping. */
  cheer: (u, c) => both(side => arm(134 + 10 * wave(u, 2.4, side * .06), 22, 'open', 6 * side * wave(u, 4.8), true), {look: [0, -.8], eyes: 'happy', head: 5 * wave(u, 2.4), ...hop(u % .46, 0, .36, u < .46 ? 92 : 48)}),
  /** One arm aimed at "to", pushing out a little on each word; the other hand on the hip. */
  point: (u, c) => { const a = c.aim(), bend = 26 - 20 * Math.max(c.beat, u > 0 && u < .16 ? 1 : 0); return one(a.side, a.arm(bend, 'point'), HIP(), {lean: a.lean, head: a.lean * 1.2, look: a.look, eyes: u > 0 && u < .3 ? 'wide' : 'open'}); },
  /** A jump that touches "to" with a fingertip at the moment itself. */
  press: (u, c) => { const a = c.aim(); return one(a.side, a.arm(u > -.06 && u < .1 ? 2 : 46, 'point'), HIP(), {lean: a.lean, head: a.lean * 1.4, look: a.look, eyes: 'wide', ...hop(u, -.19, .38, a.gap)}); },
  /** Eyes and head on "to", hands on the hips. */
  look: (u, c) => { const a = c.aim(); return both(HIP, {lean: a.lean, head: a.lean * 1.6, look: a.look}); },
  /** A hand shading the eyes, turning left and right: searching. */
  search: (u, c) => one(c.side ?? 1, at(62, 286, {hand: 'mitt', fingers: -100}), HIP(), {lean: 6 * wave(u, 1.1), head: 8 * wave(u, 1.1, .08), look: [wave(u, 1.1, .12), -.25], eyes: u > 0 && u < .9 ? 'wide' : 'open'}),
  /** Palms up and out, head tilted: "just", "who knows". */
  shrug: (u, c) => { const up = u < .12 ? 1 : .6; return both(() => arm(40 + 10 * up, 48 + 12 * up, 'open', 26, true), {lean: 3, head: 11, look: [.6, -.3], squash: -.03 * up, y: 8 * up}); },
  /** "n" fingers held up beside the cap. */
  count: (u, c) => one(c.side ?? 1, arm(96 - 6 * c.beat, 80 + 4 * wave(u, 1.2), {1: 'point', 2: 'two'}[c.act.n ?? 1] ?? 'open', 5 * wave(u, 1.6), true), HIP(), {lean: -3 * (c.side ?? 1), head: 5 * (c.side ?? 1), look: [.5 * (c.side ?? 1), -.1], ...hop(u, 0, .24, 24)}),
  /** Both hands clutch the head, eyes shut tight, shaking. */
  ouch: (u, c) => { const k = Math.exp(-Math.max(0, u - .25) * 1.1), shake = u > 0 ? wave(u, 6.5) * k : 0; return both(() => at(150, 292, {hand: 'open', fingers: 205}), {lean: 5 * shake, head: 9 * shake, look: [0, .5], eyes: 'squeeze', ...hop(u, 0, .22, 30), squash: .05}); },
  /** Hands clapping in front. */
  clap: (u, c) => { const open = .5 - .5 * Math.cos(u * Math.PI * 2 * 3.6); return both(() => at(20 + 84 * open, 474, {bend: -1, hand: 'open', fingers: -158 - 12 * open}), {look: [0, -.5], eyes: 'happy', head: 5 * wave(u, 1.8), ...hop(u % .56, 0, .3, 34)}); },
  /** Hands behind the head, leaning back, eyes shut, a foot tapping: someone else is doing the work. */
  relax: (u, c) => both(() => at(150, 258, {hand: 'mitt', front: false}), {lean: -7 + 2 * wave(u, .8), head: -5 + 4 * wave(u, .8, .12), look: [-.2, -.4], eyes: 'happy', foot: [0, 13 * Math.max(0, wave(u, 2.2))]}),
  /** A phone in one hand, the other tapping it. */
  phone: (u, c) => ({L: at(64, 480, {bend: -1, hand: 'mitt'}), R: at(-14 + 8 * wave(u, 1.4), 446 + 18 * Math.abs(wave(u, 2.9)), {bend: -1, hand: 'point', fingers: -112}), prop: 'phone', lean: -2 + wave(u, .7), head: -7, look: [-.6, .9]}),
  /** Thumbs up with both hands. */
  thumbs: (u, c) => both(() => arm(34 - 8 * c.beat, 84 + 10 * c.beat, 'thumb', -20, true), {look: [0, -.1], eyes: 'happy', head: 4 * wave(u, 1.1), ...hop(u, 0, .3, 52)}),
  /** Both palms open towards the picture above. */
  present: (u, c) => both(side => arm(104 + 5 * wave(u, .9, side * .1), 34, 'open', 10, true), {look: [0, -1], head: 5 * wave(u, .6), lean: 2 * wave(u, .6)}),
  /** A finger straight at the viewer, and a wink. */
  you: (u, c) => one(c.side ?? -1, {...at(112, 452 - 10 * c.beat, {bend: -1, hand: 'you'}), h: 0}, HIP(), {lean: 4, head: -6, look: [0, 0], eyes: u > .12 && u < .62 ? 'wink' : 'open', ...hop(u, 0, .24, 22)}),
};

const SPRINGS = {Ls: [4.1, .6], Le: [3.7, .54], Lh: [3.6, .5], Rs: [4.1, .6], Re: [3.7, .54], Rh: [3.6, .5], lean: [2.7, .55], head: [3.1, .5], lookX: [5.5, .85], lookY: [5.5, .85]};

/**
 * The whole performance: {fps, frames, tracks: {name: Float32Array}, states: {name: [string per frame]}}.
 * Tracks: x, ground (where the feet stand, frame px), y (height of a jump), squash, lean, head, lookX, lookY, capTurn, capLift,
 * Ls Le Lh / Rs Re Rh (shoulder, elbow, hand), footL, footR, lids. States: handL, handR, frontL, frontR, eyes, prop.
 */
export function perform({acts = [], spots = [], x, bottom, scale, duration, words = [], frameHeight = 1920}) {
  const known = Object.keys(ACTS).join(', ');
  const cues = acts.map((act, i) => {
    if (!ACTS[act?.do]) throw Error(`presenter.acts[${i}]: there is no gesture "${act?.do}". It can: ${known}.`);
    if (!Number.isFinite(act.at)) throw Error(`presenter.acts[${i}] ("${act.do}") needs "at": the second of the video it lands on.`);
    if (['point', 'press', 'look'].includes(act.do) && !(Array.isArray(act.to) && act.to.length === 2 && act.to.every(Number.isFinite))) throw Error(`presenter.acts[${i}] ("${act.do}") needs "to": [x, y], the place in the frame it aims at.`);
    return act;
  }).sort((a, b) => a.at - b.at);
  const places = spots.filter(s => Number.isFinite(+s?.at) && Number.isFinite(+s?.x)).map(s => ({at: +s.at, x: +s.x, bottom: Number.isFinite(+s.bottom) ? +s.bottom : bottom, walk: Math.max(0, +s.walk || 0)})).sort((a, b) => a.at - b.at);

  /** Where it stands at t, and what moving there does to the body: a leap, or steps when the spot says "walk" (seconds). */
  const stand = t => {
    let i = -1; while (i + 1 < places.length && places[i + 1].at <= t + .1) i++;
    if (i < 0) return {n: i, x, bottom, y: 0, squash: 0, lean: 0, foot: [0, 0]};
    const to = places[i], from = places[i - 1] ?? {x, bottom}, d = t - to.at, far = to.x - from.x, way = Math.sign(far), long = to.walk || LEAP, u = clamp(d / long);
    const here = {n: i, x: from.x + far * (to.walk ? u + Math.sin(u * Math.PI * 2) * -.04 : ease(u)), bottom: from.bottom + (to.bottom - from.bottom) * ease(u)};
    if (!far && to.bottom === from.bottom) return {...here, y: 0, squash: 0, lean: 0, foot: [0, 0]};
    if (to.walk) {
      const on = d > 0 && d < to.walk, steps = Math.max(2, Math.round(Math.abs(far) / 105)), s = u * steps * Math.PI;
      return {...here, y: on ? 15 * Math.abs(Math.sin(s)) : 0, squash: on ? .035 * Math.cos(2 * s) : 0, lean: on ? way * 5 + 6 * Math.sin(s + .6) : 0, foot: on ? [46 * Math.max(0, Math.sin(s)), 46 * Math.max(0, -Math.sin(s))] : [0, 0], walking: on, stride: Math.sin(s), way};
    }
    const jump = hop(d, 0, LEAP, (55 + Math.abs(far) * .12) / scale);
    return {...here, ...jump, lean: d > -.1 && u < 1 ? way * (d < 0 ? -6 : 13 * Math.sin(Math.PI * Math.min(1, u * 1.15))) : 0, foot: u > 0 && u < 1 ? [10, 10] : [0, 0]};
  };

  const spoken = words.map(w => +w.start).filter(Number.isFinite).sort((a, b) => a - b);
  const poseAt = t => {
    const here = stand(t); let i = -1; while (i + 1 < cues.length && cues[i + 1].at - lead(cues[i + 1]) <= t) i++;
    const on = i >= 0 && t < cues[i].at + (cues[i].for ?? Infinity), act = on ? cues[i] : {at: 0, do: 'talk'};
    let w = -1; while (w + 1 < spoken.length && spoken[w + 1] <= t + .05) w++;
    const since = w < 0 ? 9 : t + .05 - spoken[w], c = {t, act, side: {left: -1, right: 1}[act.hand], beat: since < .07 ? ease(since / .07) : Math.max(0, 1 - (since - .07) / .24), odd: w % 2 === 1};
    c.aim = () => {
      const sweep = act.then ? ease((t - act.at) / (act.over ?? .6)) : 0, X = act.to[0] + ((act.then?.[0] ?? act.to[0]) - act.to[0]) * sweep, Y = act.to[1] + ((act.then?.[1] ?? act.to[1]) - act.to[1]) * sweep;
      const tx = (X - here.x) / scale, ty = BUILD.feet - (frameHeight - here.bottom - Y) / scale, side = c.side ?? (tx < 0 ? -1 : 1), lift = act.do === 'press' ? clamp(gapTo(tx * side, ty), 0, 330) : 0;
      let ax = tx * side, ay = ty + lift;
      const from = (px, py) => { const a = Math.atan2(ax - px, ay - py) * DEG; return a < -100 ? a + 360 : a; };
      // the body leans into it, so the target is turned back by that much to stay under the finger
      const lean = 7 * Math.sin(from(...BUILD.shoulder) / DEG) * (act.do === 'press' ? .7 : 1), k1 = Math.cos(lean / DEG), k2 = Math.sin(lean / DEG); [ax, ay] = [ax * k1 + (ay - 585) * k2, 585 + (ay - 585) * k1 - ax * k2];
      const way = from(...BUILD.shoulder);
      return {side, gap: lift, lean: side * lean, look: [clamp(tx / 260, -1, 1), clamp((ty - 330) / 420, -1, 1)],
        // the upper arm starts `bend` degrees low and the forearm makes up for it, so the finger is on the line to the target
        arm: (bend, hand) => { const s = way - bend; return {s, e: wrap(from(BUILD.shoulder[0] + BUILD.upper * Math.sin(s / DEG), BUILD.shoulder[1] + BUILD.upper * Math.cos(s / DEG)) - s), h: 0, hand, front: true}; }};
    };
    const pose = {lean: 0, head: 0, look: [0, 0], y: 0, squash: 0, eyes: 'open', prop: '', foot: [0, 0], ...ACTS[act.do](t - act.at, c)};
    // a moving body swings its arms, unless the hands are busy with something
    if (here.walking && ['talk', 'idle', 'look'].includes(act.do)) { pose.L = arm(38 + 12 * here.stride, 78 + 34 * here.stride, 'fist', 0, true); pose.R = arm(38 - 12 * here.stride, 78 - 34 * here.stride, 'fist', 0, true); pose.look = [here.way * .8, 0]; }
    return {...pose, part: `${on ? i : ''}/${here.n}/${!!here.walking}`, x: here.x, bottom: here.bottom, y: Math.max(pose.y, here.y), squash: pose.squash + here.squash, lean: pose.lean + here.lean, foot: pose.foot.map((f, n) => Math.max(f, here.foot[n]))};
  };

  const frames = Math.ceil(duration * FPS) + 2, make = () => new Float32Array(frames), tracks = Object.fromEntries(['x', 'ground', 'y', 'squash', 'lean', 'head', 'lookX', 'lookY', 'capTurn', 'capLift', 'Ls', 'Le', 'Lh', 'Rs', 'Re', 'Rh', 'footL', 'footR', 'lids'].map(n => [n, make()]));
  const states = {handL: [], handR: [], frontL: [], frontR: [], eyes: [], prop: []}, now = {}, dt = 1 / FPS / STEP;
  const goals = p => ({Ls: p.L.s, Le: p.L.e, Lh: p.L.h, Rs: p.R.s, Re: p.R.e, Rh: p.R.h, lean: p.lean, head: p.head, lookX: p.look[0], lookY: p.look[1]});
  const cap = {turn: 0, dTurn: 0, lift: 0, dLift: 0}; let last = null;
  // a gesture cut off in the middle of a jump or a step hands over from where the body really is: nothing ever jumps from one frame to the next
  const direct = ['x', 'bottom', 'y', 'squash', 'footL', 'footR'], over = {part: null, at: 0, left: {}}, shown = {};
  const handOver = (p, t) => {
    const v = {x: p.x, bottom: p.bottom, y: p.y, squash: p.squash, footL: p.foot[0], footR: p.foot[1]};
    if (over.part !== null && p.part !== over.part) { over.at = t; for (const k of direct) over.left[k] = shown[k] - v[k]; }
    over.part = p.part; const rest = 1 - ease((t - over.at) / HANDOVER);
    for (const k of direct) shown[k] = v[k] + (over.left[k] ?? 0) * rest;
    return {...p, ...shown};
  };
  for (let f = 0; f < frames; f++) for (let n = 0; n < STEP; n++) {
    const t = f / FPS + n * dt, p = handOver(poseAt(t), t), goal = goals(p);
    for (const [name, [hz, damp]] of Object.entries(SPRINGS)) {
      const s = now[name] ??= {v: goal[name], d: 0}, w = hz * Math.PI * 2;
      s.d += (w * w * (goal[name] - s.v) - 2 * damp * w * s.d) * dt; if (/^[LR]/.test(name)) s.d = clamp(s.d, -FASTEST, FASTEST); s.v += s.d * dt;
    }
    // the cap is loose: it lags behind the head when that turns or moves, and lifts and drops with a jump
    const tilt = now.lean.v + now.head.v, vx = last ? (p.x - last.x) / dt : 0, vy = last ? (p.y - last.y) / dt : 0, wt = 2.6 * Math.PI * 2, wl = 3.4 * Math.PI * 2;
    const pull = last ? -(tilt - last.tilt) / dt * 9 - (vx - last.vx) / dt * .012 : 0, push = last ? -(vy - last.vy) / dt * .11 : 0;
    cap.dTurn += (clamp(pull, -900, 900) - wt * wt * cap.turn - 2 * .32 * wt * cap.dTurn) * dt; cap.turn += cap.dTurn * dt;
    cap.dLift += (clamp(push, -2600, 2600) - wl * wl * cap.lift - 2 * .4 * wl * cap.dLift) * dt; cap.lift += cap.dLift * dt;
    last = {x: p.x, y: p.y, vx, vy, tilt};
    if (n) continue;
    for (const name of Object.keys(SPRINGS)) tracks[name][f] = now[name].v;
    tracks.x[f] = p.x; tracks.ground[f] = frameHeight - p.bottom; tracks.y[f] = p.y; tracks.squash[f] = p.squash; tracks.footL[f] = p.footL; tracks.footR[f] = p.footR;
    tracks.capTurn[f] = clamp(cap.turn, -11, 11); tracks.capLift[f] = clamp(cap.lift, -10, 22);
    const b = (t + .9) % 2.35, b2 = (t + .9) % 7.05 - .26; tracks.lids[f] = 1 - Math.max(...[b, b2].map(q => q >= 0 && q < .15 ? Math.sin(q / .15 * Math.PI) : 0));      // a blink every couple of seconds, now and then a double one
    states.handL.push(p.L.hand); states.handR.push(p.R.hand); states.frontL.push(p.L.front ? 'front' : 'back'); states.frontR.push(p.R.front ? 'front' : 'back'); states.eyes.push(p.eyes); states.prop.push(p.prop);
  }
  return {fps: FPS, frames, tracks, states};
}

/** How high it must jump for a straight arm to touch a place (x outwards from the middle, y down). */
function gapTo(x, y) {
  const long = BUILD.upper + BUILD.fore + 76, dx = Math.min(Math.abs(x - BUILD.shoulder[0]), long * .9);
  return BUILD.shoulder[1] - Math.sqrt(long * long - dx * dx) - y;
}
