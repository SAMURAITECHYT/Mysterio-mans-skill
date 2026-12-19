import {slide, h, set, span, ease, mix} from '../../kit.js';
export const meta = {duration: 3.0, live: true};
export const defaults = {text: 'Prevention starts long before symptoms appear.', ground: 'light'};
export function mount(el, props) {
  const p = {...defaults, ...props}, s = slide(el, p);
  const tNode = h(s.root, {left: 90, top: s.mid - 160, width: s.w - 180, fontSize: 78, fontWeight: 700, lineHeight: 1.18, letterSpacing: '-.025em', color: s.ink, textWrap: 'balance'}, p.text);
  const bar = h(s.root, {left: 90, top: s.mid - 208, width: 0, height: 10, borderRadius: 5, background: s.accent});
  return {seek(t) {
    bar.style.width = `${Math.round(120 * ease(span(t, 0, .4)))}px`;
    const q = ease(span(t, .15, .5));
    set(tNode, {opacity: q, transform: `translateY(${mix(22, 0, q)}px)`});
  }};
}
