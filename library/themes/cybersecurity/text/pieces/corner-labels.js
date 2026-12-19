import {timed, ui, h, animatePanel, C, MONO} from '../../kit.js';
export const meta = {duration: 3.0, live: true};
export const defaults = {at: 0, topLeft: 'SEC-ADVISORY', topRight: 'DEFENSE', bottomLeft: '', bottomRight: '', inset: 64, top: 232, bottom: 1440};
export function mount(el, props) {
  const p = timed(defaults, props), root = ui(el);
  const tl = p.topLeft ?? p.left ?? '';
  const tr = p.topRight ?? p.right ?? '';
  const mk = (text, css, bg, color, border = null) => h(root, {
    ...css, padding: '8px 18px', borderRadius: 8, background: bg, color,
    border: border ? `1.5px solid ${border}` : 'none',
    fontSize: 24, fontWeight: 700, letterSpacing: '.05em', textTransform: 'uppercase',
    fontFamily: MONO, whiteSpace: 'nowrap', maxWidth: 420, overflow: 'hidden', textOverflow: 'ellipsis',
  }, text);
  const nodes = [];
  if (tl) nodes.push(mk(tl, {left: p.inset, top: p.top}, C.panel, C.crimson, C.crimson));
  if (tr) nodes.push(mk(tr, {right: p.inset, top: p.top}, C.signal, '#080C12'));
  if (p.bottomLeft) nodes.push(mk(p.bottomLeft, {left: p.inset, top: p.bottom}, C.panel, C.ink, C.line));
  if (p.bottomRight) nodes.push(mk(p.bottomRight, {right: p.inset, top: p.bottom}, C.panel, C.dim, C.line));
  return {seek(t0) {
    const T = p.at + t0;
    for (const n of nodes) animatePanel(n, T, p);
  }};
}
