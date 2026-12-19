import {slide, h, badge, span, ease, C} from '../../kit.js';
export const meta = {duration: 3.0, live: true};
export const defaults = {title: 'Stay patched.', sub: 'Follow for security breakdowns, AppSec & privacy guides.', tag: 'DEFENSIVE SECURITY', ground: 'dark'};
export function mount(el, props) {
  const p = {...defaults, ...props}, s = slide(el, p);
  const tg = badge(s.root, 90, s.mid - 150, p.tag, {bg: C.signalSoft, color: C.signal, border: C.signal, size: 22});
  const tNode = h(s.root, {left: 90, top: s.mid - 70, width: s.w - 180, fontSize: 94, fontWeight: 800, color: s.ink}, p.title);
  const sub = h(s.root, {left: 90, top: s.mid + 70, width: s.w - 180, fontSize: 38, color: s.dim, lineHeight: 1.3}, p.sub);
  return {seek(t) {
    tg.style.opacity = String(ease(span(t, 0, .28)));
    tNode.style.opacity = String(ease(span(t, .14, .36)));
    sub.style.opacity = String(ease(span(t, .36, .36)));
  }};
}
