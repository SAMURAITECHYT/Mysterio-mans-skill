import {timed, ui, pill, animateCard, C} from '../../kit.js';
export const meta = {duration: 3.0, live: true};
export const defaults = {at: 0, left: 'Topic', right: 'Health', y: 232};
export function mount(el, props) {
  const p = timed(defaults, props), root = ui(el);
  const L = pill(root, 64, p.y, p.left, {bg: C.white, color: C.teal, size: 22});
  const R = pill(root, 800, p.y, p.right, {bg: C.teal, color: '#FFFFFF', size: 22});
  return {seek(t0) {
    const T = p.at + t0;
    animateCard(L, T, p);
    animateCard(R, T, p);
  }};
}
