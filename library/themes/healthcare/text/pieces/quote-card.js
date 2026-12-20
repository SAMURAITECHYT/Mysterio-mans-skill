import {slide, h, set, span, ease, mix, fit, appendMarked} from '../../kit.js';
export const meta = {duration: 3.2, live: true};
export const defaults = {quote: 'Clear explanations help people ask better questions.', by: 'Example note', role: '', emphasis: [], ground: 'dark'};
export function mount(el, props) {
  const p = {...defaults, ...props}, s = slide(el, p);
  const col = h(s.root, {left: 90, right: 90, top: s.mid, transform: 'translateY(-50%)', display: 'flex', flexDirection: 'column', gap: 20});
  h(col, {position: 'relative', fontSize: 150, fontWeight: 800, color: s.accent, lineHeight: .75, opacity: .45}, '\u201C');
  const qSize = fit('x'.repeat(Math.min(30, Math.max(14, String(p.quote).length / 2.6))), s.w - 180, 62, 42, 0.56);
  const q = h(col, {position: 'relative', fontSize: qSize, fontWeight: 650, lineHeight: 1.24, color: s.ink, overflowWrap: 'break-word'});
  appendMarked(q, p.quote, s.accent, p.emphasis);
  const by = h(col, {position: 'relative', fontSize: 34, fontWeight: 600, color: s.dim}, `— ${p.by}${p.role ? ` · ${p.role}` : ''}`);
  return {seek(t) {
    const a = ease(span(t, .1, .5));
    set(q, {opacity: a, transform: `translateY(${mix(18, 0, a)}px)`});
    by.style.opacity = String(ease(span(t, .55, .35)));
  }};
}
