import {timed, ui, panel, h, txt, badge, animatePanel, ease, span, C, MONO} from '../../kit.js';
export const meta = {duration: 3.8, live: true};
export const defaults = {at: 0, label: 'Attack path', stages: ['Recon', 'Access', 'Escalate', 'Exfil'], active: 2, y: 230};
export function mount(el, props) {
  const p = timed(defaults, props), stages = Array.isArray(p.stages) && p.stages.length ? p.stages.slice(0, 5) : ['Stage 1'];
  const root = ui(el), c = panel(root, 64, p.y, 952, 224);
  badge(c, 34, 24, p.label, {bg: C.crimsonSoft, color: C.crimson, size: 20});
  h(c, {left: 84, top: 118, width: 784, height: 6, borderRadius: 3, background: C.line});
  const fill = h(c, {left: 84, top: 118, width: 0, height: 6, borderRadius: 3, background: C.crimson});
  const n = stages.length, gap = n > 1 ? 784 / (n - 1) : 0;
  stages.forEach((s, i) => {
    const cx = 84 + i * gap, hit = i <= (p.active ?? 0);
    h(c, {left: cx - 20, top: 101, width: 40, height: 40, borderRadius: 10, background: hit ? C.crimson : C.panelAlt, border: `3px solid ${hit ? C.crimson : C.line}`, boxSizing: 'border-box'});
    txt(c, cx - 10, 108, String(i + 1), 20, {color: hit ? '#080C12' : C.dim, fontFamily: MONO, fontWeight: 700, width: 20, textAlign: 'center'});
    txt(c, cx - 80, 156, String(s), 25, {color: hit ? C.ink : C.dim, fontWeight: hit ? 700 : 500, width: 160, textAlign: 'center', overflow: 'hidden', textOverflow: 'ellipsis'});
  });
  const ratio = n > 1 ? Math.max(0, Math.min(1, (p.active ?? 0) / (n - 1))) : 1;
  return {seek(t0) {
    const T = p.at + t0;
    animatePanel(c, T, p);
    fill.style.width = `${Math.round(784 * ratio * ease(span(T, p.at + .15, .85)))}px`;
  }};
}
