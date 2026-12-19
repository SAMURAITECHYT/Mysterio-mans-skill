import {slide, h, span, ease, io, MONO} from '../../kit.js';
export const meta = {duration: 3.0, live: true};
export const defaults = {value: '9.8', label: 'CVSS severity score', note: 'Example figure', ground: 'dark'};
export function mount(el, props) {
  const p = {...defaults, ...props}, s = slide(el, p);
  const m = /^(\D*)([\d,]*\.?\d+)(.*)$/.exec(String(p.value));
  const end = m ? Number(m[2].replace(/,/g, '')) : 0, places = m ? (m[2].split('.')[1] ?? '').length : 0;
  const num = h(s.root, {left: 60, top: s.mid - 210, width: s.w - 120, textAlign: 'center', fontSize: 224, fontWeight: 800, fontFamily: MONO, color: s.accent, fontVariantNumeric: 'tabular-nums'}, p.value);
  const lbl = h(s.root, {left: 90, top: s.mid + 64, width: s.w - 180, textAlign: 'center', fontSize: 52, fontWeight: 700, color: s.ink}, p.label);
  const note = h(s.root, {left: 90, top: s.mid + 168, width: s.w - 180, textAlign: 'center', fontSize: 28, fontFamily: MONO, color: s.dim}, p.note);
  return {seek(t) {
    const q = io(span(t, .08, 1.0));
    if (m) num.textContent = m[1] + (end * q).toLocaleString('en-US', {minimumFractionDigits: places, maximumFractionDigits: places, useGrouping: m[2].includes(',')}) + m[3];
    lbl.style.opacity = String(ease(span(t, .5, .35)));
    note.style.opacity = String(ease(span(t, .8, .3)));
  }};
}
