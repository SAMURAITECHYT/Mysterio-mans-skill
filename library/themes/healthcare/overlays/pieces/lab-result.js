import {timed, ui, card, h, set, txt, fitText, pill, animateCard, toneColor, C, MONO} from '../../kit.js';
export const meta = {duration: 3.2, live: true};
export const defaults = {at: 0, test: 'HbA1c', value: '5.4%', status: 'Normal', range: 'Ref: 4.0–5.6%', tone: 'normal', note: 'Illustrative sample', y: 230};
export function mount(el, props) {
  const p = timed(defaults, props), tone = toneColor(p.tone), root = ui(el);
  const c = card(root, 64, p.y, 952, 212);
  h(c, {left: 0, top: 0, width: 10, height: 212, background: tone.fg});
  const status = set(pill(c, 0, 30, p.status, {bg: tone.bg, color: tone.fg, size: 22}), {left: 'auto', right: 34});
  fitText(txt(c, 36, 30, p.test, 34, {fontWeight: 700, color: C.ink}), 858 - status.offsetWidth, 44, 20);
  txt(c, 36, 80, p.value, 64, {fontWeight: 700, color: tone.fg, fontFamily: MONO, fontVariantNumeric: 'tabular-nums'});
  fitText(txt(c, 36, 164, `${p.range}  ·  ${p.note}`, 24, {color: C.dim, fontFamily: MONO}), 880, 32, 18);
  return {seek(t0) { animateCard(c, p.at + t0, p); }};
}
