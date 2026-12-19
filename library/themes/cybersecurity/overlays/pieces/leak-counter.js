import {timed, ui, panel, txt, badge, animatePanel, io, span, C, MONO} from '../../kit.js';
export const meta = {duration: 3.2, live: true};
export const defaults = {at: 0, label: 'Exposure scale', count: 42000, unit: 'records exposed', note: 'Example figure — illustrative only', y: 230};
export function mount(el, props) {
  const p = timed(defaults, props), end = Math.max(0, Number(p.count) || 0), root = ui(el);
  const c = panel(root, 64, p.y, 952, 224);
  badge(c, 34, 26, p.label, {bg: C.crimsonSoft, color: C.crimson, size: 20});
  const num = txt(c, 34, 72, '0', 74, {color: C.crimson, fontFamily: MONO, fontWeight: 800, fontVariantNumeric: 'tabular-nums'});
  txt(c, 34, 158, `${p.unit}  ·  ${p.note}`, 24, {color: C.dim, fontFamily: MONO, maxWidth: 880, overflow: 'hidden', textOverflow: 'ellipsis'});
  return {seek(t0) {
    const T = p.at + t0;
    animatePanel(c, T, p);
    num.textContent = Math.round(end * io(span(T, p.at + .12, 1.15))).toLocaleString('en-US');
  }};
}
