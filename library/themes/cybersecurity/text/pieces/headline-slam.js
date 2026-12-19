import {slide, h, set, span, ease, mix, MONO} from '../../kit.js';
export const meta = {duration: 3.0, live: true};
export const defaults = {kicker: 'SECURITY BRIEF', headline: 'How prompt injection leaks data', note: 'Defensive architecture & mitigations', ground: 'dark'};
export function mount(el, props) {
  const p = {...defaults, ...props}, s = slide(el, p);
  const k = h(s.root, {left: 80, top: s.mid - 224, fontSize: 28, fontWeight: 700, fontFamily: MONO, color: s.accent, letterSpacing: '.08em'}, p.kicker);
  const head = h(s.root, {left: 80, top: s.mid - 160, width: s.w - 160, fontSize: 98, fontWeight: 800, lineHeight: 1.05, letterSpacing: '-.03em', color: s.ink, textWrap: 'balance'}, p.headline);
  const note = h(s.root, {left: 80, top: s.mid + 125, width: s.w - 160, fontSize: 38, lineHeight: 1.3, color: s.dim}, p.note);
  return {seek(t) {
    k.style.opacity = String(ease(span(t, .04, .28)));
    const q2 = ease(span(t, .14, .4)), q3 = ease(span(t, .4, .35));
    set(head, {opacity: q2, transform: `translateY(${mix(24, 0, q2)}px)`});
    set(note, {opacity: q3, transform: `translateY(${mix(14, 0, q3)}px)`});
  }};
}
