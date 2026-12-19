import {timed, ui, h, animateCard, C, MONO} from '../../kit.js';
export const meta = {duration: 3.0, live: true};
export const defaults = {at: 0, topLeft: 'Health', topRight: 'Example', bottomLeft: '', bottomRight: '', inset: 64, top: 232, bottom: 1440};
export function mount(el, props) {
  const p = timed(defaults, props), root = ui(el);
  const tl = p.topLeft ?? p.left ?? '';
  const tr = p.topRight ?? p.right ?? '';
  const mk = (text, css, bg, color) => h(root, {
    ...css, padding: '8px 18px', borderRadius: 999, background: bg, color,
    fontSize: 22, fontWeight: 700, letterSpacing: '.04em', textTransform: 'uppercase',
    fontFamily: MONO, whiteSpace: 'nowrap', maxWidth: 420, overflow: 'hidden', textOverflow: 'ellipsis',
  }, text);
  const nodes = [];
  if (tl) nodes.push(mk(tl, {left: p.inset, top: p.top}, C.white, C.teal));
  if (tr) nodes.push(mk(tr, {right: p.inset, top: p.top}, C.teal, '#FFFFFF'));
  if (p.bottomLeft) nodes.push(mk(p.bottomLeft, {left: p.inset, top: p.bottom}, C.white, C.ink));
  if (p.bottomRight) nodes.push(mk(p.bottomRight, {right: p.inset, top: p.bottom}, C.white, C.dim));
  return {seek(t0) {
    const T = p.at + t0;
    for (const n of nodes) animateCard(n, T, p);
  }};
}
