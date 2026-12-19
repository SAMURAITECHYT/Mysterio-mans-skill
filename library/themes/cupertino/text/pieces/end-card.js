import {slide, words, tokens, h, set, span, ease, mix, spring, touch, esc} from '../../kit.js';
// The last words, then one blue button that gets pressed. action: what the button says; handle: whose it is.
export const meta = {duration: 3.4, live: true};
export const defaults = {lines: ['That is', '*the whole plan.*'], action: 'Follow for part two', handle: '', emphasis: [], pressAt: 2, ground: 'dark'};
export function mount(el, p) {
  p = {...defaults, ...p};
  const s = slide(el, p), L = [].concat(p.lines ?? []).filter(Boolean).map(l => tokens(l, p.emphasis)), head = words(s.root, L, {x: 70, y: s.mid - 90, w: s.w - 140, max: s.h * .36, size: s.tall ? 124 : 112, accent: s.accent}), y = s.mid - 90 + head.height / 2 + 84;
  const b = h(s.root, {left: 0, top: y, height: 128, borderRadius: 64, background: '#0071E3', color: '#fff', fontSize: 52, fontWeight: 600, lineHeight: '124px', padding: '0 68px', whiteSpace: 'nowrap', letterSpacing: '-.015em'}, esc(p.action)), w = b.offsetWidth, fit = Math.min(1, (s.w - 140) / w); b.style.left = `${(s.w - w) / 2}px`;
  const n = p.handle ? h(s.root, {left: 70, top: y + 166, width: s.w - 140, fontSize: 44, fontWeight: 500, color: s.dim}, esc(p.handle)) : null, dot = touch(s.root);
  return {seek(t) {
    head.seek(t, .1, .09); const q = spring(t, .9, 12, 10), press = span(t, p.pressAt - .05, .06) * (1 - span(t, p.pressAt + .06, .14));
    set(b, {opacity: span(t, .9, .1), transform: `scale(${mix(.7, 1, q) * fit * (1 - .05 * press)})`, filter: `brightness(${1 - .14 * press})`}); if (n) n.style.opacity = ease(span(t, 1.2, .4));
    const m = ease(span(t, p.pressAt - .55, .45)); dot(mix(s.w * .78, s.w / 2 + w * fit * .24, m), mix(y + 360, y + 70, m), press, span(t, p.pressAt - .55, .12) * (1 - span(t, p.pressAt + .3, .2)));
  }};
}
