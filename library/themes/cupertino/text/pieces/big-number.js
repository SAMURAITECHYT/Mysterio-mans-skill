import {slide, h, set, mix, span, ease, io, esc} from '../../kit.js';
// One figure counting up, as a launch slide shows it. Say in `note` where the figure is from.
export const meta = {duration: 3, live: true};
export const defaults = {value: '365', kicker: '', label: 'days of posts from one afternoon a week', note: 'Example figure', ground: 'dark'};
export function mount(el, p) {
  p = {...defaults, ...p};
  const s = slide(el, p), m = /^(\D*)([\d,]*\.?\d+)(.*)$/.exec(String(p.value)), end = m ? Number(m[2].replace(/,/g, '')) : 0, places = m ? (m[2].split('.')[1] ?? '').length : 0, grad = s.light ? 'linear-gradient(100deg,#007AFF,#AF52DE)' : 'linear-gradient(100deg,#2997FF,#BF7BFF)';
  const n = h(s.root, {left: 0, top: 0, fontSize: 400, lineHeight: 1.1, fontWeight: 750, letterSpacing: '-.045em', whiteSpace: 'nowrap', padding: '0 .06em', fontVariantNumeric: 'tabular-nums', backgroundImage: grad, backgroundClip: 'text', webkitBackgroundClip: 'text', color: 'transparent'}, esc(p.value));
  const size = Math.min(s.tall ? 400 : 320, 400 * (s.w - 120) / Math.max(1, n.offsetWidth)); set(n, {fontSize: size, width: s.w, left: 0, padding: 0, textAlign: 'center', top: s.mid - size * .8});
  const k = p.kicker ? h(s.root, {left: 80, top: s.mid - size * .8 - 70, width: s.w - 160, fontSize: 46, fontWeight: 600, color: s.dim}, esc(p.kicker)) : null;
  const l = h(s.root, {left: 110, top: s.mid + size * .34, width: s.w - 220, fontSize: 62, fontWeight: 600, lineHeight: 1.18, textWrap: 'balance'}, esc(p.label)), x = p.note ? h(s.root, {left: 110, top: s.mid + size * .34 + l.offsetHeight + 28, width: s.w - 220, fontSize: 36, fontWeight: 500, color: s.dim}, esc(p.note)) : null;
  return {seek(t) {
    const q = io(span(t, .1, 1.3)), v = end * q; if (m) n.textContent = m[1] + v.toLocaleString('en-US', {minimumFractionDigits: places, maximumFractionDigits: places, useGrouping: m[2].includes(',')}) + m[3];
    set(n, {opacity: ease(span(t, .05, .3)), transform: `scale(${mix(.9, 1, ease(span(t, .05, 1.3)))})`}); if (k) k.style.opacity = ease(span(t, 0, .3));
    const a = ease(span(t, .8, .5)); set(l, {opacity: a, transform: `translateY(${(1 - a) * 20}px)`}); if (x) x.style.opacity = ease(span(t, 1.3, .4));
  }};
}
