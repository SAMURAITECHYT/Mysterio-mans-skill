import {timed, ui, card, h, txt, pill, rawSvg, animateCard, icon, C, MONO} from '../../kit.js';
export const meta = {duration: 3.6, live: true};
export const defaults = {at: 0, journal: 'Journal Example · 2026', sample: 'n = 1,200 (illustrative)', finding: 'Consistent sleep improved recovery markers over 8 weeks', y: 230};
export function mount(el, props) {
  const p = timed(defaults, props), root = ui(el);
  const c = card(root, 64, p.y, 952, 240);
  rawSvg(c, {left: 34, top: 28}, icon.doc(34, {color: C.blue, sw: 2.3}));
  pill(c, 80, 28, p.journal, {bg: C.blueSoft, color: C.blue, size: 20});
  txt(c, 580, 34, p.sample, 22, {color: C.dim, fontFamily: MONO, width: 338, textAlign: 'right'});
  txt(c, 34, 88, p.finding, 38, {fontWeight: 650, color: C.ink, whiteSpace: 'normal', width: 884, lineHeight: 1.24});
  return {seek(t0) { animateCard(c, p.at + t0, p); }};
}
