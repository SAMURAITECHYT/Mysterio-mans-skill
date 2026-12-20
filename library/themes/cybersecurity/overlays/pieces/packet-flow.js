import {timed, ui, panel, h, fitText, sameSize, badge, animatePanel, span, C, MONO} from '../../kit.js';
export const meta = {duration: 3.6, live: true};
export const defaults = {at: 0, label: 'Trust boundary', nodes: ['Agent', 'Policy Gate', 'API'], y: 230};
export function mount(el, props) {
  const p = timed(defaults, props), nodes = Array.isArray(p.nodes) && p.nodes.length ? p.nodes.slice(0, 4) : ['Node'];
  const X0 = 122, SPAN = 708, BOX = 184;
  const root = ui(el), c = panel(root, 64, p.y, 952, 214);
  badge(c, 34, 24, p.label, {bg: C.cyanSoft, color: C.cyan, size: 22});
  h(c, {left: X0, top: 130, width: SPAN, height: 4, background: C.line});
  const dot = h(c, {left: X0, top: 123, width: 18, height: 18, borderRadius: 9, background: C.signal, boxShadow: `0 0 16px ${C.signal}`});
  const n = nodes.length, gap = n > 1 ? SPAN / (n - 1) : 0;
  sameSize(nodes.map((label, i) => {
    const cx = X0 + i * gap;
    const box = h(c, {left: cx - BOX / 2, top: 92, width: BOX, height: 80, display: 'flex', alignItems: 'center', justifyContent: 'center', borderRadius: 12, background: C.panelAlt, border: `2px solid ${i === 1 ? C.signal : C.cyan}`, boxSizing: 'border-box'});
    return fitText(h(box, {position: 'relative', color: C.ink, fontFamily: MONO, fontSize: 24, fontWeight: 700, lineHeight: 1.2, textAlign: 'center'}, String(label)), BOX - 16, 60, 16);
  }));
  return {seek(t0) {
    const T = p.at + t0;
    animatePanel(c, T, p);
    const loop = ((T - p.at) * 0.65) % 1;
    dot.style.left = `${X0 - 9 + SPAN * span(loop, 0, 1)}px`;
  }};
}
