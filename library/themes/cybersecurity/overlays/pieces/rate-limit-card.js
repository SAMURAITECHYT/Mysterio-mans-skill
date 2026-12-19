import {timed, ui, panel, h, txt, badge, animatePanel, ease, span, C, MONO} from '../../kit.js';
export const meta = {duration: 3.4, live: true};
export const defaults = {at: 0, label: 'Rate limit', endpoint: 'POST /api/login', used: 88, limit: 100, note: 'Example window — 60s sliding bucket', y: 230};
export function mount(el, props) {
  const p = timed(defaults, props);
  const limit = Math.max(1, Number(p.limit) || 100);
  const used = Math.max(0, Math.min(limit, Number(p.used) || 0));
  const ratio = used / limit;
  const barColor = ratio >= 0.85 ? C.crimson : ratio >= 0.65 ? C.amber : C.signal;
  const root = ui(el), c = panel(root, 64, p.y, 952, 232);
  badge(c, 34, 26, p.label, {bg: C.cyanSoft, color: C.cyan, size: 24});
  txt(c, 34, 78, p.endpoint, 36, {color: C.ink, fontFamily: MONO, fontWeight: 700, maxWidth: 620, overflow: 'hidden', textOverflow: 'ellipsis'});
  txt(c, 670, 80, `${used} / ${limit}`, 34, {color: barColor, fontFamily: MONO, fontWeight: 700, width: 248, textAlign: 'right'});
  h(c, {left: 34, top: 142, width: 884, height: 22, borderRadius: 11, background: '#0A1019', border: `1.5px solid ${C.line}`, boxSizing: 'border-box'});
  const fill = h(c, {left: 34, top: 142, width: 0, height: 22, borderRadius: 11, background: barColor});
  txt(c, 34, 180, p.note, 25, {color: C.dim, fontFamily: MONO, maxWidth: 884, overflow: 'hidden', textOverflow: 'ellipsis'});
  return {seek(t0) {
    const T = p.at + t0;
    animatePanel(c, T, p);
    fill.style.width = `${Math.round(884 * ratio * ease(span(T, p.at + .15, .85)))}px`;
  }};
}
