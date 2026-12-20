import {timed, ui, panel, h, txt, fitText, animatePanel, span, C, MONO} from '../../kit.js';
export const meta = {duration: 3.8, live: true};
export const defaults = {at: 0, title: 'audit.sh (example)', command: '$ verify-policy --strict', output: 'PASS: 0 exposed secrets · 0 open ports', ok: true, y: 230};
export function mount(el, props) {
  const p = timed(defaults, props), root = ui(el), c = panel(root, 64, p.y, 952, 'auto', {background: '#060A0F', minHeight: 232});
  const bar = h(c, {left: 0, top: 0, width: 952, height: 48, background: C.panelAlt, borderBottom: `1.5px solid ${C.line}`});
  [C.crimson, C.amber, C.signal].forEach((col, i) => h(bar, {left: 24 + i * 26, top: 17, width: 14, height: 14, borderRadius: 7, background: col}));
  txt(bar, 114, 11, p.title, 22, {color: C.dim, fontFamily: MONO});
  const full = String(p.command ?? '').replace(/-/g, '-\u2060'); // a flag such as --line-number never breaks at its hyphens
  const col = h(c, {position: 'relative', padding: '76px 32px 30px', display: 'flex', flexDirection: 'column', gap: 18});
  const cmdNode = fitText(h(col, {position: 'relative', fontSize: 31, lineHeight: 1.3, fontWeight: 600, color: C.cyan, fontFamily: MONO}, full), 884, 84, 22);
  cmdNode.style.minHeight = `${cmdNode.offsetHeight}px`; // its full height from the start, so the answer below never moves
  const outNode = fitText(h(col, {position: 'relative', fontSize: 27, lineHeight: 1.3, color: p.ok ? C.signal : C.crimson, fontFamily: MONO}, p.output), 884, 72, 20);
  return {seek(t0) {
    const T = p.at + t0;
    animatePanel(c, T, p);
    const chars = Math.round(full.length * span(T, p.at + .15, 1.0));
    cmdNode.textContent = full.slice(0, chars) + (chars < full.length ? '▌' : '');
    outNode.style.opacity = String(span(T, p.at + 1.25, .25));
  }};
}
