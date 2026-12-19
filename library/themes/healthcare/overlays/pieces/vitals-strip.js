import {timed, ui, card, h, txt, pill, rawSvg, animateCard, ease, span, C, MONO} from '../../kit.js';
export const meta = {duration: 3.6, live: true};
export const defaults = {at: 0, title: 'Vitals snapshot', hr: '72', spo2: '98%', bp: '118/76', note: 'Illustrative normal range', y: 230};
export function mount(el, props) {
  const p = timed(defaults, props), root = ui(el);
  const c = card(root, 64, p.y, 952, 260, {background: C.night, border: `2px solid #1E3346`});
  pill(c, 34, 24, p.title, {bg: '#133034', color: '#3DD6CE', size: 21});
  txt(c, 590, 28, p.note, 22, {color: '#8DA4B8', width: 326, textAlign: 'right', overflow: 'hidden', textOverflow: 'ellipsis'});
  const ecg = rawSvg(c, {left: 34, top: 72, width: 884, height: 86},
    `<svg width="884" height="86" viewBox="0 0 884 86" fill="none"><path id="p" d="M0 48 L120 48 L145 48 L160 32 L175 62 L195 10 L215 76 L232 48 L290 48 L410 48 L435 48 L450 34 L465 60 L485 12 L505 74 L522 48 L600 48 L700 48 L725 48 L740 32 L755 62 L775 10 L795 76 L812 48 L884 48" stroke="#3DD6CE" stroke-width="5" stroke-linecap="round" stroke-linejoin="round" stroke-dasharray="1400" stroke-dashoffset="1400"/></svg>`);
  const path = ecg.querySelector('#p');
  const cols = [['HR (bpm)', p.hr, '#3DD6CE'], ['SpO2', p.spo2, '#4ADE80'], ['BP (mmHg)', p.bp, '#60A5FA']];
  cols.forEach(([k, v, col], i) => {
    const x = 34 + i * 298;
    txt(c, x, 174, k, 22, {color: '#8DA4B8', fontFamily: MONO});
    txt(c, x, 202, v, 38, {color: col, fontWeight: 700, fontFamily: MONO, fontVariantNumeric: 'tabular-nums'});
  });
  return {seek(t0) {
    const T = p.at + t0;
    animateCard(c, T, p);
    const draw = ease(span(T, p.at + .15, 1.4));
    path.setAttribute('stroke-dashoffset', String(Math.round(1400 * (1 - draw))));
  }};
}
