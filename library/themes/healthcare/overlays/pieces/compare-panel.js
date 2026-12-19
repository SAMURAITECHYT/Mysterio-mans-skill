import {timed, ui, card, h, txt, pill, animateCard, ease, span, C} from '../../kit.js';
export const meta = {duration: 3.6, live: true};
export const defaults = {at: 0, leftTitle: 'Myth', leftText: 'Antibiotics cure viral colds', rightTitle: 'Fact', rightText: 'They only treat bacterial infections', y: 230};
export function mount(el, props) {
  const p = timed(defaults, props), root = ui(el), c = card(root, 64, p.y, 952, 236);
  const L = h(c, {left: 24, top: 24, width: 440, height: 188, borderRadius: 20, background: C.coralSoft});
  pill(L, 22, 22, p.leftTitle, {bg: C.coral, color: '#FFFFFF', size: 20});
  txt(L, 22, 76, p.leftText, 30, {color: C.ink, fontWeight: 600, whiteSpace: 'normal', width: 396, lineHeight: 1.25});
  const R = h(c, {left: 488, top: 24, width: 440, height: 188, borderRadius: 20, background: C.emeraldSoft});
  pill(R, 22, 22, p.rightTitle, {bg: C.emerald, color: '#FFFFFF', size: 20});
  txt(R, 22, 76, p.rightText, 30, {color: C.ink, fontWeight: 600, whiteSpace: 'normal', width: 396, lineHeight: 1.25});
  return {seek(t0) {
    const T = p.at + t0;
    animateCard(c, T, p);
    R.style.opacity = String(ease(span(T, p.at + .45, .35)));
  }};
}
