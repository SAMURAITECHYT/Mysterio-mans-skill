import {timed, mix, span, ease, h, set, ui, spring, esc, marked, SHADOW} from '../../kit.js';
// The word that matters, on one white pill that lands on a spring. word: *marked* part in blue.
export const meta = {duration: 2, live: true};
export const defaults = {at: 0, word: 'Every *day*', kicker: '', x: 540, y: 250, width: 900, maxSize: 112};
export function mount(el, p) {
  p = timed(defaults, p);
  const root = ui(el), pill = h(root, {left: 0, top: p.y, padding: '.14em .46em .2em', borderRadius: 999, background: '#fff', boxShadow: SHADOW, fontSize: p.maxSize, fontWeight: 720, lineHeight: 1.12, letterSpacing: '-.035em', whiteSpace: 'nowrap', textAlign: 'center'}, `${p.kicker ? `<div style="font-size:.36em;font-weight:600;letter-spacing:-.01em;color:#6C6C70;margin:.2em 0 -.1em">${esc(p.kicker)}</div>` : ''}${marked(p.word, '<span style="color:#007AFF">')}`);
  const size = Math.min(p.maxSize, p.maxSize * p.width / Math.max(1, pill.offsetWidth)); set(pill, {fontSize: size, borderRadius: p.kicker ? size * .5 : 999}); pill.style.left = `${p.x - pill.offsetWidth / 2}px`;
  return {seek(t) { const T = p.at + t, q = spring(T, p.at, 13, 11), o = ease(span(T, p.out, .14)); set(pill, {transform: `translateY(${-40 * o}px) scale(${mix(.6, 1, q) * mix(1, .94, o)})`, opacity: span(T, p.at, .07) * (1 - o)}); }};
}
