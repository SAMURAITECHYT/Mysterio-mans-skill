import {timed, ui, panel, h, txt, fitText, sameSize, badge, animatePanel, ease, span, C, MONO} from '../../kit.js';
export const meta = {duration: 3.8, live: true};
export const defaults = {at: 0, label: 'Attack path', stages: ['Recon', 'Access', 'Escalate', 'Exfil'], active: 2, y: 230};
export function mount(el, props) {
  const p = timed(defaults, props), stages = Array.isArray(p.stages) && p.stages.length ? p.stages.slice(0, 5) : ['Stage 1'];
  const X0 = 112, SPAN = 728; // far enough in that the first and last label stay centred under their stage
  const root = ui(el), c = panel(root, 64, p.y, 952, 244);
  badge(c, 34, 24, p.label, {bg: C.crimsonSoft, color: C.crimson, size: 22});
  h(c, {left: X0, top: 118, width: SPAN, height: 6, borderRadius: 3, background: C.line});
  const fill = h(c, {left: X0, top: 118, width: 0, height: 6, borderRadius: 3, background: C.crimson});
  const n = stages.length, gap = n > 1 ? SPAN / (n - 1) : 0, colW = n > 1 ? Math.min(196, Math.floor(gap - 12)) : 196;
  sameSize(stages.map((s, i) => {
    const cx = X0 + i * gap, hit = i <= (p.active ?? 0);
    h(c, {left: cx - 20, top: 101, width: 40, height: 40, borderRadius: 10, background: hit ? C.crimson : C.panelAlt, border: `3px solid ${hit ? C.crimson : C.line}`, boxSizing: 'border-box'});
    txt(c, cx - 10, 108, String(i + 1), 20, {color: hit ? '#080C12' : C.dim, fontFamily: MONO, fontWeight: 700, width: 20, textAlign: 'center'});
    return fitText(txt(c, cx - colW / 2, 156, String(s), 25, {color: hit ? C.ink : C.dim, fontWeight: hit ? 700 : 500, textAlign: 'center'}), colW, 62, 18);
  }));
  const ratio = n > 1 ? Math.max(0, Math.min(1, (p.active ?? 0) / (n - 1))) : 1;
  return {seek(t0) {
    const T = p.at + t0;
    animatePanel(c, T, p);
    fill.style.width = `${Math.round(SPAN * ratio * ease(span(T, p.at + .15, .85)))}px`;
  }};
}
