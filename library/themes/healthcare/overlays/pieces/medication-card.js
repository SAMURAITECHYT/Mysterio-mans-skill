import {timed, ui, card, h, txt, rawSvg, animateCard, icon, C, MONO} from '../../kit.js';
export const meta = {duration: 3.2, live: true};
export const defaults = {at: 0, name: 'Daily protocol', dose: 'Example dose · as prescribed', schedule: ['Morning', 'With food'], note: 'Never change a dose without your clinician', y: 230};
export function mount(el, props) {
  const p = timed(defaults, props), sched = Array.isArray(p.schedule) ? p.schedule.slice(0, 3) : [];
  const root = ui(el), c = card(root, 64, p.y, 952, 236);
  rawSvg(c, {left: 34, top: 32}, icon.pill(40, {color: C.teal, sw: 2.3}));
  txt(c, 88, 30, p.name, 40, {fontWeight: 700, color: C.ink, maxWidth: 820, overflow: 'hidden', textOverflow: 'ellipsis'});
  txt(c, 88, 84, p.dose, 28, {color: C.dim, maxWidth: 820, overflow: 'hidden', textOverflow: 'ellipsis'});
  const pills = h(c, {left: 88, right: 34, top: 132, display: 'flex', flexWrap: 'nowrap', gap: 12, alignItems: 'center', overflow: 'hidden'});
  sched.forEach(s => h(pills, {
    position: 'relative', flexShrink: 1, minWidth: 0, maxWidth: 270, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
    padding: '8px 16px', borderRadius: 999, background: C.tealSoft, color: C.teal,
    fontSize: 21, fontWeight: 700, letterSpacing: '.04em', textTransform: 'uppercase', lineHeight: 1, fontFamily: MONO,
  }, String(s)));
  txt(c, 88, 184, p.note, 23, {color: C.dim, maxWidth: 820, overflow: 'hidden', textOverflow: 'ellipsis'});
  return {seek(t0) { animateCard(c, p.at + t0, p); }};
}
