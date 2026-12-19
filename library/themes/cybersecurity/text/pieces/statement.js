import {slide, h, set, span, ease, mix} from '../../kit.js';
export const meta = {duration: 3.0, live: true};
export const defaults = {text: 'Assume every external input is untrusted.', ground: 'dark'};
export function mount(el, props) {
  const p = {...defaults, ...props}, s = slide(el, p);
  const bar = h(s.root, {left: 90, top: s.mid - 208, width: 0, height: 8, background: s.accent});
  const tNode = h(s.root, {left: 90, top: s.mid - 156, width: s.w - 180, fontSize: 78, fontWeight: 800, lineHeight: 1.16, letterSpacing: '-.025em', color: s.ink, textWrap: 'balance'}, p.text);
  return {seek(t) {
    bar.style.width = `${Math.round(130 * ease(span(t, 0, .35)))}px`;
    const q = ease(span(t, .12, .45));
    set(tNode, {opacity: q, transform: `translateY(${mix(18, 0, q)}px)`});
  }};
}
