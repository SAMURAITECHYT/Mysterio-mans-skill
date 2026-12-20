import {timed, ui, card, h, txt, fitText, pill, rawSvg, animateCard, ease, span, toneColor, C, MONO} from '../../kit.js';
export const meta = {duration: 3.4, live: true};
export const defaults = {at: 0, label: 'Outcome', percent: 84, title: 'Followed the protocol', sub: 'Example figure', tone: 'teal', y: 230};
export function mount(el, props) {
  const p = timed(defaults, props), pct = Math.max(0, Math.min(100, Number(p.percent) || 0)), tone = toneColor(p.tone);
  const circ = 2 * Math.PI * 66;
  const root = ui(el), c = card(root, 64, p.y, 952, 224);
  const ring = rawSvg(c, {left: 36, top: 32, width: 160, height: 160},
    `<svg width="160" height="160" viewBox="0 0 160 160"><circle cx="80" cy="80" r="66" fill="none" stroke="${C.line}" stroke-width="14"/><circle id="arc" cx="80" cy="80" r="66" fill="none" stroke="${tone.fg}" stroke-width="14" stroke-linecap="round" stroke-dasharray="${circ.toFixed(1)}" stroke-dashoffset="${circ.toFixed(1)}" transform="rotate(-90 80 80)"/></svg>`);
  const arc = ring.querySelector('#arc');
  const num = txt(c, 36, 88, '0%', 38, {fontWeight: 700, fontFamily: MONO, color: C.ink, width: 160, textAlign: 'center'});
  pill(c, 232, 38, p.label, {bg: tone.bg, color: tone.fg, size: 22});
  const col = h(c, {left: 232, top: 90, width: 686, display: 'flex', flexDirection: 'column', gap: 8});
  fitText(h(col, {position: 'relative', fontSize: 42, fontWeight: 700, lineHeight: 1.15, color: C.ink}, p.title), 686, 76, 26);
  fitText(h(col, {position: 'relative', fontSize: 26, lineHeight: 1.2, color: C.dim}, p.sub), 686, 32, 20);
  return {seek(t0) {
    const T = p.at + t0;
    animateCard(c, T, p);
    const q = ease(span(T, p.at + .15, 1.0));
    arc.setAttribute('stroke-dashoffset', (circ * (1 - (pct / 100) * q)).toFixed(1));
    num.textContent = `${Math.round(pct * q)}%`;
  }};
}
