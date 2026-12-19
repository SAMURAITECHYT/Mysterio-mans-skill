import {timed, ui, panel, h, txt, badge, animatePanel, C, MONO} from '../../kit.js';
export const meta = {duration: 3.4, live: true};
export const defaults = {at: 0, kind: 'DOMAIN', value: 'suspicious.example.invalid', note: 'Placeholder IOC — illustrative only', y: 230};
export function mount(el, props) {
  const p = timed(defaults, props), root = ui(el), c = panel(root, 64, p.y, 952, 208);
  h(c, {left: 0, top: 0, width: 952, height: 6, background: C.cyan});
  badge(c, 34, 28, `IOC · ${p.kind}`, {bg: C.cyanSoft, color: C.cyan, size: 20});
  txt(c, 34, 86, p.value, 36, {color: C.ink, fontFamily: MONO, fontWeight: 700, maxWidth: 884, overflow: 'hidden', textOverflow: 'ellipsis'});
  txt(c, 34, 148, p.note, 24, {color: C.dim, fontFamily: MONO});
  return {seek(t0) { animatePanel(c, p.at + t0, p); }};
}
