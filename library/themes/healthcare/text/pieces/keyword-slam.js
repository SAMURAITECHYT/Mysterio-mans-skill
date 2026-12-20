import {timed, ui, h, set, span, ease, mix, C} from '../../kit.js';
export const meta = {duration: 1.6, live: true};
export const defaults = {at: 0, word: 'RECOVERY', y: 310};
export function mount(el, props) {
  const p = timed(defaults, props), root = ui(el);
  const tag = h(root, {left: 90, top: p.y, padding: '20px 44px', borderRadius: 22, background: C.teal, color: '#FFFFFF', fontSize: 78, whiteSpace: 'nowrap', fontWeight: 800, letterSpacing: '.02em', boxShadow: '0 16px 40px rgba(14,124,123,.35)'}, p.word);
  tag.style.fontSize = `${Math.min(78, 78 * 900 / Math.max(1, tag.offsetWidth))}px`; // one line, inside the safe zone
  return {seek(t0) {
    const T = p.at + t0, inn = ease(span(T, p.at, .25)), out = ease(span(T, p.out, .18));
    set(tag, {opacity: inn * (1 - out), transform: `scale(${mix(.86, 1, inn)}) translateY(${mix(16, 0, inn) - mix(0, 12, out)}px)`});
  }};
}
