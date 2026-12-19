import {timed, ui, panel, h, txt, badge, animatePanel, span, C, MONO} from '../../kit.js';
export const meta = {duration: 3.6, live: true};
export const defaults = {at: 0, label: 'Trust boundary', nodes: ['Agent', 'Policy Gate', 'API'], y: 230};
export function mount(el, props) {
  const p = timed(defaults, props), nodes = Array.isArray(p.nodes) && p.nodes.length ? p.nodes.slice(0, 4) : ['Node'];
  const root = ui(el), c = panel(root, 64, p.y, 952, 214);
  badge(c, 34, 24, p.label, {bg: C.cyanSoft, color: C.cyan, size: 20});
  h(c, {left: 100, top: 126, width: 752, height: 4, background: C.line});
  const dot = h(c, {left: 100, top: 119, width: 18, height: 18, borderRadius: 9, background: C.signal, boxShadow: `0 0 16px ${C.signal}`});
  const n = nodes.length, gap = n > 1 ? 752 / (n - 1) : 0;
  nodes.forEach((label, i) => {
    const cx = 100 + i * gap;
    const box = h(c, {left: cx - 88, top: 96, width: 176, height: 64, borderRadius: 12, background: C.panelAlt, border: `2px solid ${i === 1 ? C.signal : C.cyan}`, boxSizing: 'border-box'});
    txt(box, 0, 17, String(label), 24, {color: C.ink, fontFamily: MONO, fontWeight: 700, width: 172, textAlign: 'center', overflow: 'hidden', textOverflow: 'ellipsis'});
  });
  return {seek(t0) {
    const T = p.at + t0;
    animatePanel(c, T, p);
    const loop = ((T - p.at) * 0.65) % 1;
    dot.style.left = `${91 + 752 * span(loop, 0, 1)}px`;
  }};
}
