import {timed, arrive, span, io, h, set, ui, sheet, txt, icon, mix, spring, esc, IOS} from '../../kit.js';
export const meta = {duration: 3, live: true};
/** A figure that counts up. value: the figure as it ends ("12,400", "$8,000", "3.2x"); from: where it starts; note: say where the figure is from. */
export const defaults = {at: 0, y: 236, label: 'Followers', value: '12,400', from: 0, countAt: .3, count: 1.3, change: '+38%', down: false, note: 'Example data', line: [3, 4, 3.6, 5, 5.4, 6.8, 7.4, 9, 12], color: ''};
export function mount(el, p) {
  p = timed(defaults, p);
  const tint = p.color || (p.down ? IOS.red : IOS.green), W = 860, HH = 400, root = ui(el), c = sheet(root, 110, p.y, W, HH, {borderRadius: 60});
  const m = /^(\D*)([\d,]*\.?\d+)(.*)$/.exec(String(p.value)) ?? [, '', '', String(p.value)], end = Number(m[2].replace(/,/g, '')), places = (m[2].split('.')[1] ?? '').length;
  txt(c, 50, 40, p.label, 42, {color: IOS.grey, fontWeight: 600});
  const big = h(c, {left: 46, top: 92, fontSize: 148, fontWeight: 700, lineHeight: 1.05, letterSpacing: '-.045em', whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums'});
  big.textContent = String(p.value); const size = Math.min(148, 148 * (W - 96) / Math.max(1, big.offsetWidth)); big.style.fontSize = `${size}px`;
  const chip = p.change ? h(c, {right: 46, top: 34, height: 58, borderRadius: 29, padding: '0 24px', background: p.down ? '#FFE9E7' : '#E4F8E9', color: p.down ? '#C4261C' : '#157A33', fontSize: 38, fontWeight: 650, lineHeight: '56px', transformOrigin: '100% 50%'}, esc(p.change)) : null;
  if (p.note) txt(c, 50, HH - 62, p.note, 30, {color: IOS.grey});
  const L = p.line ?? [], top = Math.max(...L, 1), low = Math.min(...L, top), X = i => 50 + i * (W - 100) / Math.max(1, L.length - 1), Y = v => 318 - 62 * (v - low) / Math.max(1e-6, top - low);
  const path = L.map((v, i) => `${i ? 'L' : 'M'}${X(i).toFixed(1)} ${Y(v).toFixed(1)}`).join('');
  const svg = L.length > 1 ? h(c, {left: 0, top: 0, width: W, height: HH}, `<svg width="${W}" height="${HH}"><path d="${path}" fill="none" stroke="${tint}" stroke-width="9" stroke-linecap="round" stroke-linejoin="round" pathLength="1" stroke-dasharray="1 1"/></svg>`).querySelector('path') : null;
  return {seek(t) {
    const T = p.at + t; arrive(c, T, p);
    const q = io(span(T, p.at + p.countAt, p.count)), v = mix(Number(p.from) || 0, end, q);
    big.textContent = m[2] ? m[1] + v.toLocaleString('en-US', {minimumFractionDigits: places, maximumFractionDigits: places, useGrouping: m[2].includes(',') || end < 1000}) + m[3] : m[3];
    if (svg) { svg.style.strokeDashoffset = 1 - q; svg.style.opacity = q > 0 ? 1 : 0; }
    if (chip) set(chip, {transform: `scale(${mix(.5, 1, spring(T, p.at + p.countAt + p.count, 12, 12))})`, opacity: span(T, p.at + p.countAt + p.count, .07)});
  }};
}
