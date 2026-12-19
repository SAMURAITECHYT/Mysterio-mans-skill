import {slide, h, pill, span, ease} from '../../kit.js';
export const meta = {duration: 3.0, live: true};
export const defaults = {title: 'Stay informed.', sub: 'Follow for clear, science-first health explainers.', tag: 'Educational content', ground: 'dark'};
export function mount(el, props) {
  const p = {...defaults, ...props}, s = slide(el, p);
  const tg = pill(s.root, 90, s.mid - 150, p.tag, {bg: '#133034', color: s.accent, size: 24});
  const tNode = h(s.root, {left: 90, top: s.mid - 70, width: s.w - 180, fontSize: 96, fontWeight: 800, color: s.ink}, p.title);
  const sub = h(s.root, {left: 90, top: s.mid + 70, width: s.w - 180, fontSize: 40, color: s.dim, lineHeight: 1.3}, p.sub);
  return {seek(t) {
    tg.style.opacity = String(ease(span(t, 0, .3)));
    tNode.style.opacity = String(ease(span(t, .15, .4)));
    sub.style.opacity = String(ease(span(t, .4, .4)));
  }};
}
