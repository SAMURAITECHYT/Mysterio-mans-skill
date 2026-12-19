import {slide, h, set, span, ease, mix} from '../../kit.js';
export const meta = {duration: 3.2, live: true};
export const defaults = {quote: 'Good medicine explains clearly before it prescribes.', by: 'Clinical principle', ground: 'light'};
export function mount(el, props) {
  const p = {...defaults, ...props}, s = slide(el, p);
  h(s.root, {left: 84, top: s.mid - 250, fontSize: 180, fontWeight: 800, color: s.accent, lineHeight: 1, opacity: .35}, '\u201C');
  const q = h(s.root, {left: 90, top: s.mid - 140, width: s.w - 180, fontSize: 66, fontWeight: 650, lineHeight: 1.24, color: s.ink}, p.quote);
  const by = h(s.root, {left: 90, top: s.mid + 170, fontSize: 34, fontWeight: 600, color: s.dim}, `— ${p.by}`);
  return {seek(t) {
    const a = ease(span(t, .1, .5));
    set(q, {opacity: a, transform: `translateY(${mix(18, 0, a)}px)`});
    by.style.opacity = String(ease(span(t, .55, .35)));
  }};
}
