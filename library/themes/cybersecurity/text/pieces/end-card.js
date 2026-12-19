import {slide, h, span, ease, fit, appendMarked, C, MONO} from '../../kit.js';
export const meta = {duration: 3.0, live: true};
export const defaults = {lines: ['Verify', '*everything.*'], action: 'Follow for AppSec, SOC, and privacy breakdowns.', handle: '', tag: 'Defense first', ground: 'dark'};
export function mount(el, props) {
  const p = {...defaults, ...props}, s = slide(el, p);
  const rawLines = Array.isArray(p.lines) && p.lines.length ? p.lines : (p.title ? String(p.title).split('\n') : defaults.lines);
  const action = p.action ?? p.sub ?? defaults.action;
  const maxLine = rawLines.reduce((m, ln) => Math.max(m, String(ln).replace(/\*/g, '').length), 1);
  const titleSize = fit('x'.repeat(maxLine), s.w - 180, 92, 52, 0.56);
  const badgeBg = s.light ? '#D1FAE5' : C.signalSoft;
  const col = h(s.root, {left: 90, right: 90, top: s.mid, transform: 'translateY(-50%)', display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 26});
  const tg = h(col, {position: 'relative', padding: '10px 20px', borderRadius: 8, background: badgeBg, color: s.accent, fontSize: 24, fontWeight: 700, letterSpacing: '.06em', textTransform: 'uppercase', fontFamily: MONO, maxWidth: s.w - 180, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap'}, p.tag || 'Defense first');
  if (!p.tag) tg.style.display = 'none';
  const tNode = h(col, {position: 'relative', fontSize: titleSize, fontWeight: 800, lineHeight: 1.06, color: s.ink, overflowWrap: 'break-word', maxWidth: s.w - 180});
  rawLines.forEach((ln, i) => {
    if (i > 0) tNode.appendChild(document.createElement('br'));
    appendMarked(tNode, ln, s.accent);
  });
  const sub = h(col, {position: 'relative', fontSize: 36, color: s.dim, lineHeight: 1.3, maxWidth: s.w - 180}, action);
  const handle = p.handle ? h(col, {position: 'relative', fontSize: 28, fontWeight: 700, color: s.accent, fontFamily: MONO}, p.handle) : null;
  return {seek(t) {
    tg.style.opacity = String(ease(span(t, 0, .28)));
    tNode.style.opacity = String(ease(span(t, .14, .38)));
    sub.style.opacity = String(ease(span(t, .38, .38)));
    if (handle) handle.style.opacity = String(ease(span(t, .52, .35)));
  }};
}
