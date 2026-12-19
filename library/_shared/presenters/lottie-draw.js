// The drawing words the presenter characters are written in: small functions that return Lottie shape items.
// generate.mjs (the files made once) and <name>/puppet.js (the performance made for each video) share them.

export const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255).concat(1);
export const still = k => ({a: 0, k});
export const arr = v => Array.isArray(v) ? v : [v];
export const EASE = {i: {x: [.42], y: [1]}, o: {x: [.58], y: [0]}};
export const keys = frames => ({a: 1, k: frames.map(([t, s], i) => i < frames.length - 1 ? {t, s: arr(s), ...EASE} : {t, s: arr(s)})});
export const prop = v => Array.isArray(v) && Array.isArray(v[0]) ? keys(v) : still(v);
export const fill = (color, o = 100) => ({ty: 'fl', c: still(rgb(color)), o: prop(o), r: 1});
export const stroke = (color, w, o = 100) => ({ty: 'st', c: still(rgb(color)), o: prop(o), w: still(w), lc: 2, lj: 2});
/** Linear gradient fill, stops [[position 0..1, colour], ...], from/to in canvas px. */
export const gradient = (stops, from, to) => ({ty: 'gf', o: still(100), r: 1, t: 1, s: still(from), e: still(to),
  g: {p: stops.length, k: still([...stops.flatMap(([p, c]) => [p, ...rgb(c).slice(0, 3)]), ...stops.flatMap(([p]) => [p, 1])])}});
export const ellipse = (size, at = [0, 0]) => ({ty: 'el', p: prop(at), s: prop(size)});
export const path = (v, i, o, c = true) => ({ty: 'sh', ks: still({v, i, o, c})});
export const line = (a, b) => path([a, b], [[0, 0], [0, 0]], [[0, 0], [0, 0]], false);
export const group = (items, tr = {}) => ({ty: 'gr', it: [...items, {ty: 'tr', p: prop(tr.p ?? [0, 0]), a: prop(tr.a ?? [0, 0]), s: prop(tr.s ?? [100, 100]), r: prop(tr.r ?? 0), o: prop(tr.o ?? 100)}]});

/** The mushroom's colours, and the width of the dark line round every part. */
export const MUSHROOM = {capTop: '#f08a68', capRim: '#c8452e', spot: '#fbf0d9', spotShade: '#ecd6b0', gill: '#c49470', gillLine: '#8f5f44',
  skin: '#f6e6c8', skinShade: '#e7cda4', line: '#4a2c22', eye: '#24150f', cheek: '#f2897c', foot: '#9b6448', mouth: '#5b1d17', tongue: '#ee7a70'};
export const OUT = 5;
