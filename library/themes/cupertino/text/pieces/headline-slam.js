import {slide, words, tokens, h, set, span, ease, esc} from '../../kit.js';
// A keynote opener: a small line, the headline rising word by word out of a soft blur, a quiet note under it.
export const meta = {duration: 3.2, live: true};
export const defaults = {lines: ['One idea.', '*Every day.*'], kicker: 'New', note: 'A short series about posting without burning out', foot: '', emphasis: [], ground: 'dark'};
export function mount(el, p) {
  p = {...defaults, ...p};
  const s = slide(el, p), L = [].concat(p.lines ?? []).filter(Boolean).map(l => tokens(l, p.emphasis));
  const head = words(s.root, L, {x: 70, y: s.mid, w: s.w - 140, max: s.h * (s.tall ? .4 : .5), size: s.tall ? 168 : 140, accent: s.accent}), top = s.mid - head.height / 2;
  const k = p.kicker ? h(s.root, {left: 70, top: top - 104, width: s.w - 140, fontSize: 46, fontWeight: 600, color: s.accent, letterSpacing: '-.01em'}, esc(p.kicker)) : null;
  const n = p.note ? h(s.root, {left: 140, top: top + head.height + 46, width: s.w - 280, fontSize: 48, lineHeight: 1.25, fontWeight: 500, color: s.dim, letterSpacing: '-.012em', textWrap: 'balance'}, esc(p.note)) : null;
  const f = p.foot ? h(s.root, {left: 70, top: s.tall ? 1380 : s.h - 80, width: s.w - 140, fontSize: 38, fontWeight: 500, color: s.dim}, esc(p.foot)) : null;
  return {seek(t) { if (k) k.style.opacity = ease(span(t, .1, .35)); head.seek(t, .2, .09); const a = .35 + head.count * .09; if (n) { const q = ease(span(t, a, .5)); set(n, {opacity: q, transform: `translateY(${(1 - q) * 18}px)`}); } if (f) f.style.opacity = ease(span(t, a + .3, .4)); }};
}
