import {timed, ui, card, h, txt, fitText, sameSize, pill, animateCard, ease, span, C, MONO} from '../../kit.js';
export const meta = {duration: 3.8, live: true};
export const defaults = {at: 0, label: 'Care pathway', steps: ['Screen', 'Diagnose', 'Treat', 'Follow up'], active: 2, y: 230};
export function mount(el, props) {
  const p = timed(defaults, props), steps = Array.isArray(p.steps) && p.steps.length ? p.steps.slice(0, 5) : ['Step 1'];
  const X0 = 112, SPAN = 728; // far enough in that the first and last label stay centred under their dot
  const root = ui(el), c = card(root, 64, p.y, 952, 248);
  pill(c, 34, 26, p.label, {bg: C.tealSoft, color: C.teal, size: 22});
  h(c, {left: X0, top: 118, width: SPAN, height: 8, borderRadius: 4, background: C.line});
  const fill = h(c, {left: X0, top: 118, width: 0, height: 8, borderRadius: 4, background: C.teal});
  const n = steps.length, gap = n > 1 ? SPAN / (n - 1) : 0, colW = n > 1 ? Math.min(196, Math.floor(gap - 12)) : 196;
  sameSize(steps.map((s, i) => {
    const cx = X0 + i * gap, done = i <= (p.active ?? 0);
    h(c, {left: cx - 22, top: 100, width: 44, height: 44, borderRadius: 22, background: done ? C.teal : C.white, border: `4px solid ${done ? C.teal : C.line}`, boxSizing: 'border-box'});
    txt(c, cx - 10, 108, String(i + 1), 22, {color: done ? '#FFFFFF' : C.dim, fontFamily: MONO, fontWeight: 700, width: 20, textAlign: 'center'});
    return fitText(txt(c, cx - colW / 2, 156, String(s), 25, {color: done ? C.ink : C.dim, fontWeight: done ? 700 : 500, textAlign: 'center'}), colW, 62, 18);
  }));
  const ratio = n > 1 ? Math.max(0, Math.min(1, (p.active ?? 0) / (n - 1))) : 1;
  return {seek(t0) {
    const T = p.at + t0;
    animateCard(c, T, p);
    fill.style.width = `${Math.round(SPAN * ratio * ease(span(T, p.at + .15, .9)))}px`;
  }};
}
