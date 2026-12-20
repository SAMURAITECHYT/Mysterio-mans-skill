import {timed, ui, h, set, span, ease, mix, C, MONO} from '../../kit.js';
export const meta = {duration: 1.6, live: true};
export const defaults = {at: 0, word: 'EXPOSED', y: 310};
export function mount(el, props) {
  const p = timed(defaults, props), root = ui(el);
  const tag = h(root, {left: 90, top: p.y, padding: '18px 40px', borderRadius: 14, background: C.crimson, color: '#080C12', fontSize: 74, whiteSpace: 'nowrap', fontWeight: 800, fontFamily: MONO, letterSpacing: '.04em', boxShadow: '0 16px 40px rgba(255,59,92,.38)'}, p.word);
  tag.style.fontSize = `${Math.min(74, 74 * 900 / Math.max(1, tag.offsetWidth))}px`; // one line, inside the safe zone
  return {seek(t0) {
    const T = p.at + t0, inn = ease(span(T, p.at, .2)), out = ease(span(T, p.out, .16));
    set(tag, {opacity: inn * (1 - out), transform: `scale(${mix(.88, 1, inn)}) translateY(${mix(14, 0, inn) - mix(0, 10, out)}px)`});
  }};
}
