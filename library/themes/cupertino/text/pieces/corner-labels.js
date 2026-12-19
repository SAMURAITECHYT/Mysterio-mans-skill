import {timed, span, ease, h, set, ui, esc} from '../../kit.js';
// A phone's status line over the picture: the time on the left, a battery (or a word) on the right, and two small labels near the foot if given.
export const meta = {duration: 3, live: true};
export const defaults = {at: 0, topLeft: '9:41', topRight: '', battery: .8, bottomLeft: '', bottomRight: '', inset: 70, top: 228, bottom: 1440};
export function mount(el, p) {
  p = timed(defaults, p);
  const root = ui(el), css = {fontSize: 40, fontWeight: 650, lineHeight: 1.2, color: '#fff', whiteSpace: 'pre-line', textShadow: '0 1px 3px rgba(0,0,0,.6),0 3px 14px rgba(0,0,0,.45)'}, nodes = [];
  const put = (text, at) => { if (text) nodes.push(h(root, {...css, ...at}, esc(text))); };
  put(p.topLeft, {left: p.inset, top: p.top}); put(p.topRight, {right: p.inset, top: p.top, textAlign: 'right'});
  put(p.bottomLeft, {left: p.inset, bottom: 1920 - p.bottom}); put(p.bottomRight, {right: 1080 - 945, bottom: 1920 - p.bottom, textAlign: 'right'});
  if (!p.topRight && p.battery != null) nodes.push(h(root, {right: p.inset, top: p.top + 8, width: 66, height: 32}, `<svg width="66" height="32" viewBox="0 0 66 32" style="display:block;filter:drop-shadow(0 2px 5px rgba(0,0,0,.5))"><rect x="1.500" y="1.500" width="56" height="29" rx="9" fill="none" stroke="#fff" stroke-opacity=".7" stroke-width="3"/><rect x="5.500" y="5.500" width="${(48 * Math.max(.06, Math.min(1, p.battery))).toFixed(1)}" height="21" rx="5.500" fill="#fff"/><path d="M61 11v10c3-1 4.500-3 4.500-5S64 12 61 11z" fill="#fff" fill-opacity=".7"/></svg>`));
  return {seek(t) { const T = p.at + t, a = ease(span(T, p.at, .3)) * (1 - ease(span(T, p.out, .16))); for (const n of nodes) n.style.opacity = a; }};
}
