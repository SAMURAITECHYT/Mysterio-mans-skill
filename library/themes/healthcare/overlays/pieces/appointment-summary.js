import {timed, ui, card, h, txt, pill, rawSvg, animateCard, icon, C, MONO} from '../../kit.js';
export const meta = {duration: 3.2, live: true};
export const defaults = {at: 0, label: 'Visit summary', specialty: 'Primary care follow-up', date: 'Example date', nextStep: 'Bring your updated question list', y: 230};
export function mount(el, props) {
  const p = timed(defaults, props), root = ui(el);
  const c = card(root, 64, p.y, 952, 236);
  h(c, {left: 0, top: 0, width: 952, height: 8, background: C.blue});
  rawSvg(c, {left: 34, top: 34}, icon.doc(38, {color: C.blue, sw: 2.3}));
  pill(c, 84, 34, p.label, {bg: C.blueSoft, color: C.blue, size: 22});
  txt(c, 520, 38, p.date, 24, {color: C.dim, fontFamily: MONO, fontWeight: 700, width: 398, textAlign: 'right', overflow: 'hidden', textOverflow: 'ellipsis'});
  txt(c, 36, 98, p.specialty, 44, {fontWeight: 700, color: C.ink, maxWidth: 880, overflow: 'hidden', textOverflow: 'ellipsis'});
  txt(c, 36, 168, p.nextStep, 28, {color: C.dim, maxWidth: 880, overflow: 'hidden', textOverflow: 'ellipsis'});
  return {seek(t0) { animateCard(c, p.at + t0, p); }};
}
