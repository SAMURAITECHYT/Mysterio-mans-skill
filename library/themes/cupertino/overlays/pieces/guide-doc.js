import {timed, mix, span, ease, h, set, ui, sheet, spring, hash, esc} from '../../kit.js';
export const meta = {duration: 2.4, live: true};
export const defaults = {at: 0, y: 228, title: 'Step-by-step guide', steps: [.8, 1.1, 1.4], height: 446};
export function mount(el, p) {
  p = timed(defaults, p);
  const root = ui(el), W = 920, c = sheet(root, 80, p.y, W, p.height, {borderRadius: 34});
  h(c, {left: 44, top: 30, fontSize: 62, lineHeight: 1.1}, '📘');
  h(c, {left: 134, top: 34, fontSize: 56, fontWeight: 750, lineHeight: 1.15, letterSpacing: '-.025em', whiteSpace: 'nowrap'}, esc(p.title));
  h(c, {left: 46, top: 122, width: W - 92, height: 2, background: 'rgba(60,60,67,.14)'});
  const rows = p.steps.map((at, i) => {
    const b = h(c, {left: 46, top: 142 + i * 102, width: W - 92, height: 96});
    h(b, {left: 0, top: 6, fontSize: 42, fontWeight: 650, whiteSpace: 'nowrap'}, `<span style="color:#8E8E93;font-size:32px;margin-right:14px">▶</span>Step ${i + 1}`);
    const bl = h(b, {left: 200, top: 10, width: W - 310, height: 80, filter: 'blur(9px)'});
    let x = 0; for (let k = 0; k < 7 && x < 560; k++) { const w = 46 + hash(k, i + 3) * 92; h(bl, {left: x, top: 4, width: w, height: 28, borderRadius: 6, background: k % 5 === 1 ? '#3B6FD8' : '#55555C'}); x += w + 18; }
    x = 0; for (let k = 0; k < 5 && x < 430; k++) { const w = 40 + hash(k, i + 13) * 90; h(bl, {left: x, top: 50, width: w, height: 24, borderRadius: 6, background: '#9A9AA2'}); x += w + 16; }
    return {b, at};
  });
  return {seek(t) {
    const T = p.at + t, q = spring(T, p.at, 12, 7), out = ease(span(T, p.out, .14));
    set(c, {transform: `translateX(${mix(1000, 0, Math.min(1.01, q)) - 1060 * out}px)`});
    rows.forEach(({b, at}) => set(b, {transform: `translateY(${mix(22, 0, ease(span(T, at, .18)))}px)`, opacity: mix(.12, 1, span(T, at, .1))}));
  }};
}
