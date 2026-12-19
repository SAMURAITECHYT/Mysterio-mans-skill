import {timed, ui, card, h, txt, pill, animateCard, ease, span, C, MONO} from '../../kit.js';
export const meta = {duration: 3.8, live: true};
export const defaults = {at: 0, label: 'Care pathway', steps: ['Screen', 'Diagnose', 'Treat', 'Follow up'], active: 2, y: 230};
export function mount(el, props) {
  const p = timed(defaults, props), steps = Array.isArray(p.steps) && p.steps.length ? p.steps.slice(0, 5) : ['Step 1'];
  const root = ui(el), c = card(root, 64, p.y, 952, 248);
  pill(c, 34, 26, p.label, {bg: C.tealSoft, color: C.teal, size: 22});
  h(c, {left: 84, top: 118, width: 784, height: 8, borderRadius: 4, background: C.line});
  const fill = h(c, {left: 84, top: 118, width: 0, height: 8, borderRadius: 4, background: C.teal});
  const n = steps.length, gap = n > 1 ? 784 / (n - 1) : 0;
  const colW = n > 1 ? Math.min(200, Math.floor(gap - 12)) : 320;
  steps.forEach((s, i) => {
    const cx = 84 + i * gap, done = i <= (p.active ?? 0);
    h(c, {left: cx - 22, top: 100, width: 44, height: 44, borderRadius: 22, background: done ? C.teal : C.white, border: `4px solid ${done ? C.teal : C.line}`, boxSizing: 'border-box'});
    txt(c, cx - 10, 108, String(i + 1), 22, {color: done ? '#FFFFFF' : C.dim, fontFamily: MONO, fontWeight: 700, width: 20, textAlign: 'center'});
    h(c, {left: Math.max(20, Math.min(932 - colW, cx - colW / 2)), top: 156, width: colW, fontSize: n >= 5 ? 22 : 24, lineHeight: 1.18, color: done ? C.ink : C.dim, fontWeight: done ? 700 : 500, textAlign: 'center', whiteSpace: 'normal', overflowWrap: 'break-word'}, String(s));
  });
  const ratio = n > 1 ? Math.max(0, Math.min(1, (p.active ?? 0) / (n - 1))) : 1;
  return {seek(t0) {
    const T = p.at + t0;
    animateCard(c, T, p);
    fill.style.width = `${Math.round(784 * ratio * ease(span(T, p.at + .15, .9)))}px`;
  }};
}
