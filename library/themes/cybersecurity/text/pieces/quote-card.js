import {slide, h, set, span, ease, mix, fit, appendMarked, MONO} from '../../kit.js';
export const meta = {duration: 3.2, live: true};
export const defaults = {quote: 'Defense fails when permissions are wider than the job.', by: 'Least-privilege principle', role: '', emphasis: [], ground: 'dark'};
export function mount(el, props) {
  const p = {...defaults, ...props}, s = slide(el, p);
  const col = h(s.root, {left: 90, right: 90, top: s.mid, transform: 'translateY(-50%)', display: 'flex', flexDirection: 'column', gap: 22});
  h(col, {position: 'relative', fontSize: 88, fontWeight: 800, fontFamily: MONO, color: s.accent, lineHeight: .9, opacity: .65}, '>');
  const qSize = fit('x'.repeat(Math.min(30, Math.max(14, String(p.quote).length / 2.6))), s.w - 180, 62, 40, 0.56);
  const q = h(col, {position: 'relative', fontSize: qSize, fontWeight: 700, lineHeight: 1.24, color: s.ink, overflowWrap: 'break-word'});
  appendMarked(q, p.quote, s.accent, p.emphasis);
  const by = h(col, {position: 'relative', fontSize: 30, fontFamily: MONO, color: s.dim}, `// ${p.by}${p.role ? ` · ${p.role}` : ''}`);
  return {seek(t) {
    const a = ease(span(t, .08, .45));
    set(q, {opacity: a, transform: `translateY(${mix(16, 0, a)}px)`});
    by.style.opacity = String(ease(span(t, .5, .35)));
  }};
}
