import {timed, ui, panel, h, txt, badge, animatePanel, C, MONO} from '../../kit.js';
export const meta = {duration: 3.4, live: true};
export const defaults = {at: 0, kind: 'DOMAIN', value: 'suspicious.example.invalid', note: 'Placeholder IOC — illustrative only', y: 230};
export function mount(el, props) {
  const p = timed(defaults, props), root = ui(el);
  const val = String(p.value ?? '');
  const isLong = val.length > 34;
  const c = panel(root, 64, p.y, 952, isLong ? 268 : 216);
  h(c, {left: 0, top: 0, width: 952, height: 6, background: C.cyan});
  badge(c, 34, 28, `IOC · ${p.kind}`, {bg: C.cyanSoft, color: C.cyan, size: 24});
  h(c, {left: 34, right: 34, top: 84, fontSize: isLong ? 28 : 36, lineHeight: 1.28, color: C.ink, fontFamily: MONO, fontWeight: 700, wordBreak: 'break-all', whiteSpace: 'normal'}, val);
  txt(c, 34, isLong ? 204 : 152, p.note, 26, {color: C.dim, fontFamily: MONO, maxWidth: 884, overflow: 'hidden', textOverflow: 'ellipsis'});
  return {seek(t0) { animatePanel(c, p.at + t0, p); }};
}
