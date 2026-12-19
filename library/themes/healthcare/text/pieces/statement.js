import {slide, h, set, span, ease, mix, fit, appendMarked} from '../../kit.js';
export const meta = {duration: 3.0, live: true};
export const defaults = {statement: 'Prevention starts long before symptoms appear.', tag: '', foot: '', ground: 'dark'};
export function mount(el, props) {
  const p = {...defaults, ...props}, s = slide(el, p);
  const body = p.statement ?? p.text ?? defaults.statement;
  const col = h(s.root, {left: 90, right: 90, top: s.mid, transform: 'translateY(-50%)', display: 'flex', flexDirection: 'column', gap: 28});
  const bar = h(col, {position: 'relative', width: 0, height: 10, borderRadius: 5, background: s.accent});
  const tag = p.tag ? h(col, {position: 'relative', fontSize: 28, fontWeight: 700, color: s.accent, letterSpacing: '.06em', textTransform: 'uppercase'}, p.tag) : null;
  const fSize = fit('x'.repeat(Math.min(28, Math.max(12, String(body).length / 2.2))), s.w - 180, 74, 48, 0.56);
  const tNode = h(col, {position: 'relative', fontSize: fSize, fontWeight: 700, lineHeight: 1.18, letterSpacing: '-.025em', color: s.ink, textWrap: 'balance', overflowWrap: 'break-word'});
  appendMarked(tNode, body, s.accent);
  const foot = p.foot ? h(col, {position: 'relative', fontSize: 30, color: s.dim}, p.foot) : null;
  return {seek(t) {
    bar.style.width = `${Math.round(120 * ease(span(t, 0, .4)))}px`;
    const q = ease(span(t, .15, .5));
    if (tag) tag.style.opacity = String(q);
    set(tNode, {opacity: q, transform: `translateY(${mix(22, 0, q)}px)`});
    if (foot) foot.style.opacity = String(ease(span(t, .45, .35)));
  }};
}
