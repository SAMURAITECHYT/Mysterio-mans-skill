import {slide, h, set, span, ease, mix, fit, appendMarked} from '../../kit.js';
export const meta = {duration: 3.0, live: true};
export const defaults = {kicker: 'Health Brief', lines: ['Clear steps for', '*better sleep.*'], note: 'Example explainer — general information only', foot: '', ground: 'dark'};
export function mount(el, props) {
  const p = {...defaults, ...props}, s = slide(el, p);
  const rawLines = Array.isArray(p.lines) && p.lines.length ? p.lines : (p.headline ? String(p.headline).split('\n') : defaults.lines);
  const joinedLen = rawLines.reduce((m, ln) => Math.max(m, String(ln).replace(/\*/g, '').length), 1);
  const headSize = fit('x'.repeat(joinedLen), s.w - 160, rawLines.length >= 3 ? 84 : 100, 56, 0.56);
  const col = h(s.root, {left: 80, right: 80, top: s.mid, transform: 'translateY(-50%)', display: 'flex', flexDirection: 'column', gap: 28});
  const k = h(col, {position: 'relative', fontSize: 30, fontWeight: 700, color: s.accent, letterSpacing: '.06em', textTransform: 'uppercase'}, p.kicker || '');
  if (!p.kicker) k.style.display = 'none';
  const head = h(col, {position: 'relative', fontSize: headSize, fontWeight: 800, lineHeight: 1.06, letterSpacing: '-.03em', color: s.ink, textWrap: 'balance', overflowWrap: 'break-word'});
  rawLines.forEach((ln, i) => {
    if (i > 0) head.appendChild(document.createElement('br'));
    appendMarked(head, ln, s.accent);
  });
  const note = h(col, {position: 'relative', fontSize: 38, lineHeight: 1.3, color: s.dim, maxWidth: s.w - 160}, p.note || '');
  if (!p.note) note.style.display = 'none';
  const foot = p.foot ? h(col, {position: 'relative', fontSize: 28, color: s.dim, opacity: .8}, p.foot) : null;
  return {seek(t) {
    const q1 = ease(span(t, .05, .35)), q2 = ease(span(t, .18, .45)), q3 = ease(span(t, .45, .4));
    k.style.opacity = String(q1);
    set(head, {opacity: q2, transform: `translateY(${mix(28, 0, q2)}px)`});
    set(note, {opacity: q3, transform: `translateY(${mix(16, 0, q3)}px)`});
    if (foot) foot.style.opacity = String(q3);
  }};
}
