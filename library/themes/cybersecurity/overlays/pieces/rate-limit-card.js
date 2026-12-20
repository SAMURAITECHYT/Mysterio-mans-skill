import {timed, ui, panel, h, txt, fitText, badge, animatePanel, ease, span, C, MONO} from '../../kit.js';
export const meta = {duration: 3.4, live: true};
export const defaults = {at: 0, label: 'Rate limit', endpoint: 'POST /api/login', used: 88, limit: 100, note: 'Example window — 60s sliding bucket', y: 230};
export function mount(el, props) {
  const p = timed(defaults, props);
  const limit = Math.max(1, Number(p.limit) || 100);
  const used = Math.max(0, Number(p.used) || 0);
  const ratio = Math.min(1, used / limit); // the bar stops when it is full; the figures stay as given, 140 of 100 included
  const barColor = ratio >= 0.85 ? C.crimson : ratio >= 0.65 ? C.amber : C.signal;
  const root = ui(el), c = panel(root, 64, p.y, 952, 232);
  badge(c, 34, 26, p.label, {bg: C.cyanSoft, color: C.cyan, size: 24});
  fitText(txt(c, 34, 78, p.endpoint, 36, {color: C.ink, fontFamily: MONO, fontWeight: 700}), 570, 48, 20);
  fitText(txt(c, 620, 80, `${used.toLocaleString('en-US')} / ${limit.toLocaleString('en-US')}`, 34, {color: barColor, fontFamily: MONO, fontWeight: 700, textAlign: 'right'}), 298, 44, 18);
  h(c, {left: 34, top: 142, width: 884, height: 22, borderRadius: 11, background: '#0A1019', border: `1.5px solid ${C.line}`, boxSizing: 'border-box'});
  const fill = h(c, {left: 34, top: 142, width: 0, height: 22, borderRadius: 11, background: barColor});
  fitText(txt(c, 34, 180, p.note, 25, {color: C.dim, fontFamily: MONO}), 884, 34, 18);
  return {seek(t0) {
    const T = p.at + t0;
    animatePanel(c, T, p);
    fill.style.width = `${Math.round(884 * ratio * ease(span(T, p.at + .15, .85)))}px`;
  }};
}
