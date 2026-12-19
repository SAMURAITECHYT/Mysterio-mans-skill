import {slide, h, set, span, ease, mix, C} from '../../kit.js';
export const meta = {duration: 3.0, live: true};
export const defaults = {kicker: 'Health Brief', headline: 'Why sleep drives recovery', note: 'Clear, evidence-based explainers', ground: 'dark'};
export function mount(el, props) {
  const p = {...defaults, ...props}, s = slide(el, p);
  const k = h(s.root, {left: 80, top: s.mid - 220, fontSize: 32, fontWeight: 700, color: s.accent, letterSpacing: '.06em', textTransform: 'uppercase'}, p.kicker);
  const head = h(s.root, {left: 80, top: s.mid - 160, width: s.w - 160, fontSize: 104, fontWeight: 800, lineHeight: 1.05, letterSpacing: '-.03em', color: s.ink, textWrap: 'balance'}, p.headline);
  const note = h(s.root, {left: 80, top: s.mid + 120, width: s.w - 160, fontSize: 40, lineHeight: 1.3, color: s.dim}, p.note);
  return {seek(t) {
    const q1 = ease(span(t, .05, .35)), q2 = ease(span(t, .18, .45)), q3 = ease(span(t, .45, .4));
    k.style.opacity = String(q1);
    set(head, {opacity: q2, transform: `translateY(${mix(28, 0, q2)}px)`});
    set(note, {opacity: q3, transform: `translateY(${mix(16, 0, q3)}px)`});
  }};
}
