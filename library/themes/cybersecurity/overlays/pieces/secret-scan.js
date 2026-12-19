import {timed, ui, panel, h, txt, badge, rawSvg, animatePanel, icon, C, MONO} from '../../kit.js';
export const meta = {duration: 3.2, live: true};
export const defaults = {at: 0, label: 'Secret scan', file: 'config/example.env', finding: 'API_KEY=[REDACTED]', status: 'BLOCKED', y: 230};
export function mount(el, props) {
  const p = timed(defaults, props), root = ui(el), c = panel(root, 64, p.y, 952, 232);
  h(c, {left: 0, top: 0, width: 952, height: 6, background: C.crimson});
  rawSvg(c, {left: 34, top: 32}, icon.lock(36, {color: C.crimson, sw: 2.4}));
  badge(c, 84, 30, p.label, {bg: C.crimsonSoft, color: C.crimson, size: 24});
  h(c, {right: 34, top: 30, padding: '7px 16px', borderRadius: 8, background: C.signalSoft, color: C.signal, fontSize: 24, fontWeight: 700, fontFamily: MONO, letterSpacing: '.05em', textTransform: 'uppercase'}, p.status);
  txt(c, 34, 96, p.file, 30, {color: C.dim, fontFamily: MONO, maxWidth: 884, overflow: 'hidden', textOverflow: 'ellipsis'});
  h(c, {left: 34, right: 34, top: 146, padding: '12px 18px', borderRadius: 10, background: '#0A1019', border: `1.5px solid ${C.line}`, color: C.ink, fontSize: 28, fontFamily: MONO, fontWeight: 700, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap'}, p.finding);
  return {seek(t0) { animatePanel(c, p.at + t0, p); }};
}
