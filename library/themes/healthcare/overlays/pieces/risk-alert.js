import {timed, ui, card, h, fitText, pill, rawSvg, animateCard, icon, C} from '../../kit.js';
// A warning must be readable to its last word: the title and the detail wrap, and the card grows with them.
export const meta = {duration: 3.2, live: true};
export const defaults = {at: 0, severity: 'Warning sign', title: 'Seek care if symptoms worsen', detail: 'Example warning signs — use clinician-reviewed copy', y: 230};
export function mount(el, props) {
  const p = timed(defaults, props), root = ui(el);
  const c = card(root, 64, p.y, 952, 'auto', {background: C.coralSoft, border: `2px solid ${C.coral}`});
  h(c, {left: 0, top: 0, bottom: 0, width: 12, background: C.coral});
  rawSvg(c, {left: 38, top: 34}, icon.alert(42, {color: C.coral, sw: 2.5}));
  pill(c, 96, 36, p.severity, {bg: C.coral, color: '#FFFFFF', size: 22});
  const col = h(c, {position: 'relative', padding: '96px 38px 30px', display: 'flex', flexDirection: 'column', gap: 10});
  fitText(h(col, {position: 'relative', fontSize: 42, fontWeight: 700, lineHeight: 1.2, color: C.ink}, p.title), 872, 102, 28);
  fitText(h(col, {position: 'relative', fontSize: 28, lineHeight: 1.3, color: '#5C2229'}, p.detail), 872, 112, 22);
  return {seek(t0) { animateCard(c, p.at + t0, p); }};
}
