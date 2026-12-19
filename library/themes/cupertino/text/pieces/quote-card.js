import {slide, words, tokens, h, set, span, ease, mix, spring, esc, SHADOW} from '../../kit.js';
// Something said, on a white card: the words come one after another, then who said it.
export const meta = {duration: 3.4, live: true};
export const defaults = {quote: 'I stopped waiting for the *perfect* idea', by: 'A note to self', role: '', emphasis: [], ground: 'dark'};
export function mount(el, p) {
  p = {...defaults, ...p};
  const s = slide(el, p), W = s.w - 140, card = h(s.root, {left: 70, top: 0, width: W, background: '#fff', color: '#1D1D1F', borderRadius: 64, boxShadow: SHADOW, textAlign: 'left'});
  h(card, {left: 64, top: 44, fontSize: 190, lineHeight: 1, fontWeight: 700, color: '#007AFF', height: 110, overflow: 'hidden'}, '“');
  const body = words(card, [tokens(p.quote, p.emphasis)], {x: 64, y: 168, w: W - 128, max: s.h * (s.tall ? .42 : .46), size: s.tall ? 92 : 80, lineHeight: 1.14, accent: '#007AFF', anchor: 'top', align: 'left'});
  const by = h(card, {left: 64, top: 168 + body.height + 52, width: W - 128, fontSize: 42, fontWeight: 600, lineHeight: 1.3}, `${esc(p.by)}${p.role ? `<span style="color:#6C6C70;font-weight:500"> · ${esc(p.role)}</span>` : ''}`), H = 168 + body.height + 52 + by.offsetHeight + 60;
  set(card, {height: H, top: s.mid - H / 2});
  return {seek(t) { const q = spring(t, 0, 13, 8); set(card, {opacity: span(t, 0, .12), transform: `translateY(${mix(70, 0, q)}px) scale(${mix(.94, 1, q)})`}); body.seek(t, .25, Math.min(.12, 1.4 / Math.max(1, body.count))); by.style.opacity = ease(span(t, 1.7, .4)); }};
}
