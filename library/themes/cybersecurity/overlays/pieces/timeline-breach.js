import {timed, ui, panel, h, txt, badge, animatePanel, ease, span, C, MONO} from '../../kit.js';
export const meta = {duration: 3.8, live: true};
export const defaults = {at: 0, label: 'Incident timeline', events: [{at: 'T+0m', text: 'Anomalous token detected'}, {at: 'T+6m', text: 'Session revoked & rotated'}, {at: 'T+18m', text: 'Patch verified in prod'}], y: 226};
export function mount(el, props) {
  const p = timed(defaults, props), events = Array.isArray(p.events) ? p.events.slice(0, 4) : [];
  const hh = Math.max(188, 114 + events.length * 64);
  const root = ui(el), c = panel(root, 64, p.y, 952, hh);
  badge(c, 34, 26, p.label, {bg: C.amberSoft, color: C.amber, size: 24});
  const rows = events.map((ev, i) => {
    const y = 90 + i * 62;
    const row = h(c, {left: 34, top: y, width: 884, height: 50});
    txt(row, 0, 8, String(ev.at ?? ''), 25, {color: C.amber, fontFamily: MONO, fontWeight: 700, width: 164, overflow: 'hidden', textOverflow: 'ellipsis'});
    h(row, {left: 184, top: 17, width: 14, height: 14, borderRadius: 7, background: i === events.length - 1 ? C.signal : C.amber});
    txt(row, 218, 6, String(ev.text ?? ''), 28, {color: C.ink, fontWeight: 600, maxWidth: 666, overflow: 'hidden', textOverflow: 'ellipsis'});
    return {row, cue: p.at + .25 + i * .45};
  });
  return {seek(t0) {
    const T = p.at + t0;
    animatePanel(c, T, p);
    for (const r of rows) r.row.style.opacity = String(ease(span(T, r.cue, .28)));
  }};
}
