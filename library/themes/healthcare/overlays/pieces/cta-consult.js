import {timed, ui, card, txt, fitText, rawSvg, animateCard, icon, C} from '../../kit.js';
export const meta = {duration: 3.2, live: true};
export const defaults = {at: 0, title: 'Save this guide', sub: 'For educational purposes — talk to your clinician', y: 230};
export function mount(el, props) {
  const p = timed(defaults, props), root = ui(el);
  const c = card(root, 64, p.y, 952, 180, {background: C.teal, border: 'none'});
  rawSvg(c, {left: 42, top: 56}, icon.shield(58, {color: '#FFFFFF', sw: 2.3}));
  fitText(txt(c, 124, 40, p.title, 48, {fontWeight: 700, color: '#FFFFFF'}), 790, 60, 30);
  fitText(txt(c, 124, 104, p.sub, 27, {color: '#D7F3F2'}), 790, 58, 20);
  return {seek(t0) { animateCard(c, p.at + t0, p); }};
}
