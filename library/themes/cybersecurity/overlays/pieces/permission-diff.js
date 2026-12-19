import {timed, ui, panel, h, txt, badge, animatePanel, ease, span, C, MONO} from '../../kit.js';
export const meta = {duration: 3.6, live: true};
export const defaults = {at: 0, badTitle: 'Over-privileged', badItem: '* wildcard admin access', goodTitle: 'Least privilege', goodItem: 'read:reports scoped token', y: 230};
export function mount(el, props) {
  const p = timed(defaults, props), root = ui(el), c = panel(root, 64, p.y, 952, 232);
  const L = h(c, {left: 24, top: 24, width: 440, height: 184, borderRadius: 14, background: C.crimsonSoft, border: `1.5px solid ${C.crimson}`});
  badge(L, 20, 20, p.badTitle, {bg: C.crimson, color: '#080C12', size: 19});
  txt(L, 20, 78, p.badItem, 27, {color: C.ink, fontFamily: MONO, whiteSpace: 'normal', width: 400, lineHeight: 1.25});
  const R = h(c, {left: 488, top: 24, width: 440, height: 184, borderRadius: 14, background: C.signalSoft, border: `1.5px solid ${C.signal}`});
  badge(R, 20, 20, p.goodTitle, {bg: C.signal, color: '#080C12', size: 19});
  txt(R, 20, 78, p.goodItem, 27, {color: C.ink, fontFamily: MONO, whiteSpace: 'normal', width: 400, lineHeight: 1.25});
  return {seek(t0) {
    const T = p.at + t0;
    animatePanel(c, T, p);
    R.style.opacity = String(ease(span(T, p.at + .4, .3)));
  }};
}
