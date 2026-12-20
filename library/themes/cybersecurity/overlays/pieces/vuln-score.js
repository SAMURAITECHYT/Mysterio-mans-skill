import {timed, ui, panel, h, txt, fitText, badge, rawSvg, animatePanel, ease, span, C, MONO} from '../../kit.js';
export const meta = {duration: 3.4, live: true};
export const defaults = {at: 0, label: 'CVSS v3.1', score: 9.1, rating: 'CRITICAL', title: 'Remote code exposure', note: 'Illustrative score', y: 230};
export function mount(el, props) {
  const p = timed(defaults, props), score = Math.max(0, Math.min(10, Number(p.score) || 0));
  const color = score >= 9 ? C.crimson : score >= 7 ? '#F97316' : score >= 4 ? C.amber : C.signal;
  const circ = 2 * Math.PI * 66;
  const root = ui(el), c = panel(root, 64, p.y, 952, 224);
  const svg = rawSvg(c, {left: 36, top: 32, width: 160, height: 160},
    `<svg width="160" height="160" viewBox="0 0 160 160"><circle cx="80" cy="80" r="66" fill="none" stroke="${C.line}" stroke-width="14"/><circle id="arc" cx="80" cy="80" r="66" fill="none" stroke="${color}" stroke-width="14" stroke-linecap="round" stroke-dasharray="${circ.toFixed(1)}" stroke-dashoffset="${circ.toFixed(1)}" transform="rotate(-90 80 80)"/></svg>`);
  const arc = svg.querySelector('#arc');
  const num = txt(c, 36, 86, '0.0', 40, {color, fontFamily: MONO, fontWeight: 700, width: 160, textAlign: 'center'});
  badge(c, 232, 36, `${p.label} · ${p.rating}`, {bg: C.panelAlt, color, border: color, size: 22});
  const col = h(c, {left: 232, top: 90, width: 686, display: 'flex', flexDirection: 'column', gap: 8});
  fitText(h(col, {position: 'relative', fontSize: 40, fontWeight: 700, lineHeight: 1.15, color: C.ink}, p.title), 686, 76, 26);
  fitText(h(col, {position: 'relative', fontSize: 24, lineHeight: 1.2, color: C.dim, fontFamily: MONO}, p.note), 686, 30, 18);
  return {seek(t0) {
    const T = p.at + t0;
    animatePanel(c, T, p);
    const q = ease(span(T, p.at + .12, .95));
    arc.setAttribute('stroke-dashoffset', (circ * (1 - (score / 10) * q)).toFixed(1));
    num.textContent = (score * q).toFixed(1);
  }};
}
