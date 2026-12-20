import {timed, ui, card, h, txt, fitText, pill, animateCard, ease, span, C, MONO} from '../../kit.js';
// Progress toward a daily goal. The figures are shown as given; the bar is in up to 12 parts (8 cups: 8, 10,000 steps: 10).
export const meta = {duration: 3.2, live: true};
export const defaults = {at: 0, label: 'Daily goal', title: 'Hydration log', current: 6, target: 8, unit: 'cups', note: 'Example tracker — adjust to your needs', y: 230};
export function mount(el, props) {
  const p = timed(defaults, props), target = Math.max(1, Number(p.target) || 1), current = Math.max(0, Number(p.current) || 0);
  const parts = Number.isInteger(target) && target <= 12 ? target : 10, filled = Math.min(1, current / target) * parts;
  const root = ui(el), c = card(root, 64, p.y, 952, 236);
  pill(c, 34, 26, p.label, {bg: C.blueSoft, color: C.blue, size: 22});
  fitText(txt(c, 34, 72, p.title, 40, {fontWeight: 700, color: C.ink}), 500, 50, 24);
  fitText(txt(c, 550, 76, `${current.toLocaleString('en-US')} / ${target.toLocaleString('en-US')} ${p.unit}`, 34, {fontWeight: 700, color: C.teal, fontFamily: MONO, textAlign: 'right'}), 368, 44, 18);
  const row = h(c, {left: 34, top: 138, width: 884, height: 34, display: 'flex', gap: 10});
  const fills = Array.from({length: parts}, (_, i) => {
    const part = h(row, {position: 'relative', flex: 1, borderRadius: 10, background: C.tint, border: `2px solid ${C.line}`, boxSizing: 'border-box', overflow: 'hidden'});
    return h(part, {left: 0, top: 0, bottom: 0, width: `${100 * Math.max(0, Math.min(1, filled - i))}%`, background: C.teal});
  });
  fitText(txt(c, 34, 188, p.note, 23, {color: C.dim}), 884, 30, 18);
  return {seek(t0) {
    const T = p.at + t0;
    animateCard(c, T, p);
    fills.forEach((fill, i) => { fill.style.opacity = String(ease(span(T, p.at + .12 + i * .08, .25))); });
  }};
}
