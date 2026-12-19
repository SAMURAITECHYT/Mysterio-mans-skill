import {timed, ui, card, h, txt, rawSvg, animateCard, icon, C} from '../../kit.js';
export const meta = {duration: 3.2, live: true};
export const defaults = {at: 0, title: 'Save this guide', sub: 'For educational purposes — talk to your clinician', y: 230};
export function mount(el, props) {
  const p = timed(defaults, props), root = ui(el);
  const c = card(root, 64, p.y, 952, 180, {background: C.teal, border: 'none'});
  rawSvg(c, {left: 42, top: 56}, icon.shield(58, {color: '#FFFFFF', sw: 2.3}));
  txt(c, 124, 46, p.title, 48, {fontWeight: 700, color: '#FFFFFF', maxWidth: 790, overflow: 'hidden', textOverflow: 'ellipsis'});
  txt(c, 124, 110, p.sub, 27, {color: '#D7F3F2', maxWidth: 790, overflow: 'hidden', textOverflow: 'ellipsis'});
  return {seek(t0) { animateCard(c, p.at + t0, p); }};
}
