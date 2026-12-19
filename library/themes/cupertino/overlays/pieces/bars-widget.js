import {timed, arrive, span, ease, h, ui, sheet, txt, esc, IOS} from '../../kit.js';
export const meta = {duration: 3, live: true};
/** A week of bars, as a phone shows screen time. bars: [{label, value}]; hot: which bars take the colour (default the last). */
export const defaults = {at: 0, y: 232, title: 'Posts', value: '17 this week', note: 'Example data', growAt: .35, hot: null, color: '', bars: [{label: 'M', value: 1}, {label: 'T', value: 2}, {label: 'W', value: 1}, {label: 'T', value: 3}, {label: 'F', value: 2}, {label: 'S', value: 3}, {label: 'S', value: 5}]};
export function mount(el, p) {
  p = timed(defaults, p);
  const tint = p.color || IOS.blue, root = ui(el), W = 900, HH = 470, c = sheet(root, 90, p.y, W, HH, {borderRadius: 60}), n = p.bars.length, hot = [].concat(p.hot ?? n - 1);
  txt(c, 50, 36, p.title, 40, {color: IOS.grey, fontWeight: 600}); txt(c, 50, 84, p.value, 66, {fontWeight: 720, letterSpacing: '-.03em'});
  if (p.note) h(c, {right: 50, top: 42, fontSize: 30, color: IOS.grey}, esc(p.note));
  const base = 398, tall = 206, gap = 24, w = (W - 100 - gap * (n - 1)) / n, max = Math.max(...p.bars.map(b => b.value), 1e-6);
  for (const k of [0, .5, 1]) h(c, {left: 50, top: base - tall * k, width: W - 100, height: 2, background: 'rgba(60,60,67,.12)'});
  const bars = p.bars.map((b, i) => { const x = 50 + i * (w + gap), hh = Math.max(8, tall * b.value / max); h(c, {left: x - 10, top: base + 10, width: w + 20, textAlign: 'center', fontSize: 34, color: IOS.grey, fontWeight: 500}, esc(b.label)); return h(c, {left: x, top: base - hh, width: w, height: hh, borderRadius: '12px 12px 0 0', background: hot.includes(i) ? tint : '#C7C7CC', transformOrigin: '50% 100%'}); });
  return {seek(t) { const T = p.at + t; arrive(c, T, p); bars.forEach((b, i) => { b.style.transform = `scaleY(${ease(span(T, p.at + p.growAt + i * .07, .5))})`; }); }};
}
