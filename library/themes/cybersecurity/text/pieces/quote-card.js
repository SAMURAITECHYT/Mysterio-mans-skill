import {slide, h, set, span, ease, mix, MONO} from '../../kit.js';
export const meta = {duration: 3.2, live: true};
export const defaults = {quote: 'Defense fails when permissions are wider than the job.', by: 'Least-privilege principle', ground: 'dark'};
export function mount(el, props) {
  const p = {...defaults, ...props}, s = slide(el, p);
  h(s.root, {left: 84, top: s.mid - 240, fontSize: 160, fontWeight: 800, fontFamily: MONO, color: s.accent, opacity: .35}, '>');
  const q = h(s.root, {left: 90, top: s.mid - 110, width: s.w - 180, fontSize: 64, fontWeight: 700, lineHeight: 1.24, color: s.ink}, p.quote);
  const by = h(s.root, {left: 90, top: s.mid + 180, fontSize: 30, fontFamily: MONO, color: s.dim}, `// ${p.by}`);
  return {seek(t) {
    const a = ease(span(t, .08, .45));
    set(q, {opacity: a, transform: `translateY(${mix(16, 0, a)}px)`});
    by.style.opacity = String(ease(span(t, .5, .35)));
  }};
}
