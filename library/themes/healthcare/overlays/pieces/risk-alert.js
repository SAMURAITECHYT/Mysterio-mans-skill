import {timed, ui, card, h, txt, pill, rawSvg, animateCard, icon, C} from '../../kit.js';
export const meta = {duration: 3.2, live: true};
export const defaults = {at: 0, severity: 'Warning sign', title: 'Seek care if symptoms worsen', detail: 'Fever above 39°C, shortness of breath, or sudden pain', y: 230};
export function mount(el, props) {
  const p = timed(defaults, props), root = ui(el);
  const c = card(root, 64, p.y, 952, 224, {background: C.coralSoft, border: `2px solid ${C.coral}`});
  h(c, {left: 0, top: 0, width: 12, height: 224, background: C.coral});
  rawSvg(c, {left: 38, top: 34}, icon.alert(42, {color: C.coral, sw: 2.5}));
  pill(c, 96, 36, p.severity, {bg: C.coral, color: '#FFFFFF', size: 22});
  txt(c, 38, 96, p.title, 42, {fontWeight: 700, color: C.ink, maxWidth: 874, overflow: 'hidden', textOverflow: 'ellipsis'});
  txt(c, 38, 158, p.detail, 28, {color: '#5C2229', maxWidth: 874, overflow: 'hidden', textOverflow: 'ellipsis'});
  return {seek(t0) { animateCard(c, p.at + t0, p); }};
}
