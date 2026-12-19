import {timed, ui, card, h, txt, pill, rawSvg, animateCard, ease, span, icon, C} from '../../kit.js';
export const meta = {duration: 4.0, live: true};
export const defaults = {at: 0, label: 'Protocol checklist', items: ['Check resting pulse', 'Review recent symptoms', 'Verify medication list'], y: 226};
export function mount(el, props) {
  const p = timed(defaults, props), list = Array.isArray(p.items) ? p.items.slice(0, 4) : [];
  const hh = Math.max(180, 108 + list.length * 68);
  const root = ui(el), c = card(root, 64, p.y, 952, hh);
  pill(c, 34, 28, p.label, {bg: C.tealSoft, color: C.teal, size: 22});
  const rows = list.map((item, i) => {
    const ry = 88 + i * 66;
    const row = h(c, {left: 34, top: ry, width: 884, height: 52, borderRadius: 14, background: C.tint});
    const dot = h(row, {left: 16, top: 10, width: 32, height: 32, borderRadius: 16, background: C.emerald});
    rawSvg(dot, {left: 5, top: 5}, icon.check(22, {color: '#FFFFFF', sw: 3}));
    txt(row, 64, 10, String(item), 29, {color: C.ink, fontWeight: 600, maxWidth: 800, overflow: 'hidden', textOverflow: 'ellipsis'});
    return {row, dot, cue: p.at + .35 + i * .45};
  });
  return {seek(t0) {
    const T = p.at + t0;
    animateCard(c, T, p);
    for (const r of rows) {
      const q = ease(span(T, r.cue, .3));
      r.row.style.opacity = String(q);
      r.dot.style.transform = `scale(${0.6 + 0.4 * q})`;
    }
  }};
}
