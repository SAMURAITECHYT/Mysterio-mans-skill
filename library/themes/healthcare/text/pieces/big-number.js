import {slide, h, set, span, ease, io, MONO} from '../../kit.js';
export const meta = {duration: 3.0, live: true};
export const defaults = {value: '80%', label: 'of routine checks are preventable', note: 'Example figure', ground: 'dark'};
export function mount(el, props) {
  const p = {...defaults, ...props}, s = slide(el, p);
  const m = /^(\D*)([\d,]*\.?\d+)(.*)$/.exec(String(p.value));
  const end = m ? Number(m[2].replace(/,/g, '')) : 0, places = m ? (m[2].split('.')[1] ?? '').length : 0;
  const num = h(s.root, {left: 60, top: s.mid - 210, width: s.w - 120, textAlign: 'center', fontSize: 220, fontWeight: 800, fontFamily: MONO, color: s.accent, fontVariantNumeric: 'tabular-nums'}, p.value);
  const lbl = h(s.root, {left: 90, top: s.mid + 60, width: s.w - 180, textAlign: 'center', fontSize: 54, fontWeight: 600, color: s.ink, lineHeight: 1.2}, p.label);
  const note = h(s.root, {left: 90, top: s.mid + 210, width: s.w - 180, textAlign: 'center', fontSize: 30, color: s.dim}, p.note);
  return {seek(t) {
    const q = io(span(t, .1, 1.1));
    if (m) num.textContent = m[1] + (end * q).toLocaleString('en-US', {minimumFractionDigits: places, maximumFractionDigits: places, useGrouping: m[2].includes(',')}) + m[3];
    lbl.style.opacity = String(ease(span(t, .55, .4)));
    note.style.opacity = String(ease(span(t, .85, .35)));
  }};
}
