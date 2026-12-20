import {slide, h, span, ease, io, fit, MONO} from '../../kit.js';
export const meta = {duration: 3.0, live: true};
export const defaults = {value: '99.9%', label: 'of automated probes fail when MFA is enforced', note: 'Example figure — illustrative only', ground: 'dark'};
export function mount(el, props) {
  const p = {...defaults, ...props}, s = slide(el, p);
  const raw = String(p.value ?? '');
  const m = /^(\D*)([\d,]*\.?\d+)(.*)$/.exec(raw);
  const end = m ? Number(m[2].replace(/,/g, '')) : 0, places = m ? (m[2].split('.')[1] ?? '').length : 0;
  const fSize = fit(raw, s.w - 120, 210, 84, 0.62);
  const col = h(s.root, {left: 60, right: 60, top: s.mid, transform: 'translateY(-50%)', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 28});
  const num = h(col, {position: 'relative', textAlign: 'center', fontSize: fSize, fontWeight: 800, fontFamily: MONO, color: s.accent, fontVariantNumeric: 'tabular-nums', lineHeight: 1.02, whiteSpace: 'nowrap'}, raw);
  const lbl = h(col, {position: 'relative', maxWidth: s.w - 180, textAlign: 'center', fontSize: 50, fontWeight: 650, color: s.ink, lineHeight: 1.2}, p.label);
  const note = h(col, {position: 'relative', maxWidth: s.w - 180, textAlign: 'center', fontSize: 28, fontFamily: MONO, color: s.dim}, p.note);
  return {seek(t) {
    const q = io(span(t, .1, 1.05));
    if (m) num.textContent = m[1] + (end * q).toLocaleString('en-US', {minimumFractionDigits: places, maximumFractionDigits: places, useGrouping: m[2].includes(',')}) + m[3];
    lbl.style.opacity = String(ease(span(t, .5, .4)));
    note.style.opacity = String(ease(span(t, .8, .35)));
  }};
}
