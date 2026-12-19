import {timed, ui, card, h, txt, pill, animateCard, ease, span, C, MONO} from '../../kit.js';
export const meta = {duration: 3.2, live: true};
export const defaults = {at: 0, label: 'Daily goal', title: 'Hydration log', current: 6, target: 8, unit: 'cups', note: 'Example tracker — adjust to your needs', y: 230};
export function mount(el, props) {
  const p = timed(defaults, props);
  const target = Math.max(1, Math.min(12, Math.round(Number(p.target) || 8)));
  const current = Math.max(0, Math.min(target, Math.round(Number(p.current) || 0)));
  const root = ui(el), c = card(root, 64, p.y, 952, 232);
  pill(c, 34, 26, p.label, {bg: C.blueSoft, color: C.blue, size: 22});
  txt(c, 34, 72, p.title, 40, {fontWeight: 700, color: C.ink, maxWidth: 600, overflow: 'hidden', textOverflow: 'ellipsis'});
  txt(c, 650, 74, `${current} / ${target} ${p.unit}`, 32, {fontWeight: 700, color: C.teal, fontFamily: MONO, width: 268, textAlign: 'right'});
  const row = h(c, {left: 34, top: 138, width: 884, height: 34, display: 'flex', gap: 10});
  const segs = Array.from({length: target}, (_, i) => h(row, {
    position: 'relative', flex: 1, height: 34, borderRadius: 10,
    background: i < current ? C.teal : C.tint, border: `2px solid ${i < current ? C.teal : C.line}`, boxSizing: 'border-box',
  }));
  txt(c, 34, 186, p.note, 23, {color: C.dim, maxWidth: 884, overflow: 'hidden', textOverflow: 'ellipsis'});
  return {seek(t0) {
    const T = p.at + t0;
    animateCard(c, T, p);
    segs.forEach((seg, i) => {
      if (i < current) seg.style.opacity = String(0.25 + 0.75 * ease(span(T, p.at + .12 + i * .08, .25)));
    });
  }};
}
