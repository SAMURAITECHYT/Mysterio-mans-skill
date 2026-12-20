import {timed, ui, card, h, txt, fitText, pill, animateCard, ease, span, C, MONO} from '../../kit.js';
export const meta = {duration: 3.4, live: true};
export const defaults = {at: 0, label: 'Reference range', metric: 'Vitamin D (25-OH)', value: '42 ng/mL', position: 0.62, note: 'Example — consult a clinician', y: 230};
export function mount(el, props) {
  const p = timed(defaults, props), at = Number(p.position), pos = Math.max(.04, Math.min(.96, Number.isFinite(at) ? at : .5));
  const LOW = 230, HIGH = 654, reading = pos * 884 < LOW ? C.amber : pos * 884 > HIGH ? C.coral : C.emerald; // the reading takes its zone's colour
  const root = ui(el), c = card(root, 64, p.y, 952, 240);
  pill(c, 34, 26, p.label, {bg: C.blueSoft, color: C.blue, size: 22});
  fitText(txt(c, 34, 72, p.metric, 38, {fontWeight: 700, color: C.ink}), 596, 48, 22);
  fitText(txt(c, 650, 74, p.value, 36, {fontWeight: 700, color: reading, fontFamily: MONO, textAlign: 'right'}), 268, 46, 22);
  const bar = h(c, {left: 34, top: 142, width: 884, height: 28, borderRadius: 14, overflow: 'hidden', display: 'flex'});
  h(bar, {position: 'relative', flexShrink: 0, width: LOW, height: 28, background: C.amber});
  h(bar, {position: 'relative', flexShrink: 0, width: HIGH - LOW, height: 28, background: C.emerald});
  h(bar, {position: 'relative', flexShrink: 0, width: 884 - HIGH, height: 28, background: C.coral});
  const marker = h(c, {left: 34, top: 132, width: 14, height: 48, borderRadius: 7, background: C.ink, border: '3px solid #FFFFFF', boxSizing: 'border-box'});
  txt(c, 34, 186, 'LOW', 22, {color: C.amber, fontFamily: MONO, fontWeight: 700});
  txt(c, 412, 186, 'OPTIMAL', 22, {color: C.emerald, fontFamily: MONO, fontWeight: 700});
  txt(c, 850, 186, 'HIGH', 22, {color: C.coral, fontFamily: MONO, fontWeight: 700});
  fitText(txt(c, 520, 26, p.note, 22, {color: C.dim, textAlign: 'right'}), 398, 46, 18);
  return {seek(t0) {
    const T = p.at + t0;
    animateCard(c, T, p);
    const q = ease(span(T, p.at + .2, .9));
    marker.style.left = `${34 + (884 * pos - 7) * q}px`;
  }};
}
