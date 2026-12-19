import {timed, ui, badge, animatePanel, C} from '../../kit.js';
export const meta = {duration: 3.0, live: true};
export const defaults = {at: 0, left: 'SEC-ADVISORY', right: 'DEFENSE', y: 232};
export function mount(el, props) {
  const p = timed(defaults, props), root = ui(el);
  const L = badge(root, 64, p.y, p.left, {bg: C.panel, color: C.crimson, border: C.crimson, size: 20});
  const R = badge(root, 800, p.y, p.right, {bg: C.signal, color: '#080C12', size: 20});
  return {seek(t0) {
    const T = p.at + t0;
    animatePanel(L, T, p);
    animatePanel(R, T, p);
  }};
}
