import {timed, ui, card, txt, pill, rawSvg, animateCard, icon, C} from '../../kit.js';
export const meta = {duration: 3.2, live: true};
export const defaults = {at: 0, name: 'Daily protocol', dose: 'Example dose · as prescribed', schedule: ['Morning', 'With food'], note: 'Never change a dose without your clinician', y: 230};
export function mount(el, props) {
  const p = timed(defaults, props), sched = Array.isArray(p.schedule) ? p.schedule.slice(0, 3) : [];
  const root = ui(el), c = card(root, 64, p.y, 952, 232);
  rawSvg(c, {left: 34, top: 32}, icon.pill(40, {color: C.teal, sw: 2.3}));
  txt(c, 88, 30, p.name, 40, {fontWeight: 700, color: C.ink, maxWidth: 820, overflow: 'hidden', textOverflow: 'ellipsis'});
  txt(c, 88, 84, p.dose, 28, {color: C.dim});
  sched.forEach((s, i) => pill(c, 88 + i * 196, 134, String(s), {bg: C.tealSoft, color: C.teal, size: 21}));
  txt(c, 88, 184, p.note, 22, {color: C.dim});
  return {seek(t0) { animateCard(c, p.at + t0, p); }};
}
