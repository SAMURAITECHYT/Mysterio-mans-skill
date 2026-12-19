import {timed, ui, panel, h, txt, animatePanel, span, C, MONO} from '../../kit.js';
export const meta = {duration: 3.8, live: true};
export const defaults = {at: 0, title: 'audit.sh (example)', command: '$ verify-policy --strict', output: 'PASS: 0 exposed secrets · 0 open ports', ok: true, y: 230};
export function mount(el, props) {
  const p = timed(defaults, props), root = ui(el), c = panel(root, 64, p.y, 952, 232, {background: '#060A0F'});
  const bar = h(c, {left: 0, top: 0, width: 952, height: 48, background: C.panelAlt, borderBottom: `1.5px solid ${C.line}`});
  [C.crimson, C.amber, C.signal].forEach((col, i) => h(bar, {left: 24 + i * 26, top: 17, width: 14, height: 14, borderRadius: 7, background: col}));
  txt(bar, 114, 13, p.title, 20, {color: C.dim, fontFamily: MONO});
  const cmdNode = txt(c, 32, 78, '', 31, {color: C.cyan, fontFamily: MONO, fontWeight: 600, maxWidth: 888, overflow: 'hidden', textOverflow: 'ellipsis'});
  const outNode = txt(c, 32, 144, p.output, 27, {color: p.ok ? C.signal : C.crimson, fontFamily: MONO, maxWidth: 888, overflow: 'hidden', textOverflow: 'ellipsis'});
  const full = String(p.command ?? '');
  return {seek(t0) {
    const T = p.at + t0;
    animatePanel(c, T, p);
    const chars = Math.round(full.length * span(T, p.at + .15, 1.0));
    cmdNode.textContent = full.slice(0, chars) + (chars < full.length ? '▌' : '');
    outNode.style.opacity = String(span(T, p.at + 1.25, .25));
  }};
}
