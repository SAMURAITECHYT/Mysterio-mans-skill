import {timed, ui, card, h, txt, pill, rawSvg, animateCard, toneColor, icon, C} from '../../kit.js';
export const meta = {duration: 3.2, live: true};
export const defaults = {at: 0, label: 'Clinical overview', title: 'Early screening matters', metric: '92% detection', tone: 'teal', sub: 'Example figure — illustrative only', y: 230};
export function mount(el, props) {
  const p = timed(defaults, props), root = ui(el), tone = toneColor(p.tone);
  const c = card(root, 64, p.y, 952, 240);
  h(c, {left: 0, top: 0, width: 952, height: 8, background: tone.fg});
  rawSvg(c, {left: 34, top: 34}, icon.cross(36, {color: tone.fg, sw: 2.6}));
  pill(c, 84, 34, p.label, {bg: tone.bg, color: tone.fg, size: 22});
  if (p.metric) pill(c, 650, 34, p.metric, {bg: C.tint, color: C.ink, size: 22});
  txt(c, 36, 98, p.title, 48, {fontWeight: 700, color: C.ink, letterSpacing: '-.02em', maxWidth: 880, overflow: 'hidden', textOverflow: 'ellipsis'});
  txt(c, 36, 174, p.sub, 28, {color: C.dim, maxWidth: 880, overflow: 'hidden', textOverflow: 'ellipsis'});
  return {seek(t0) { animateCard(c, p.at + t0, p); }};
}
