import {timed, ui, panel, h, txt, badge, rawSvg, animatePanel, severityColor, icon, C, MONO} from '../../kit.js';
export const meta = {duration: 3.4, live: true};
export const defaults = {at: 0, severity: 'CRITICAL', id: 'CVE-2026-0000', title: 'Privilege escalation flaw', detail: 'Example alert — patch immediately before exposure', y: 230};
export function mount(el, props) {
  const p = timed(defaults, props), sev = severityColor(p.severity), root = ui(el);
  const c = panel(root, 64, p.y, 952, 232, {background: sev.bg, border: `2px solid ${sev.fg}`});
  h(c, {left: 0, top: 0, width: 10, height: 232, background: sev.fg});
  rawSvg(c, {left: 34, top: 30}, icon.alert(38, {color: sev.fg, sw: 2.4}));
  badge(c, 86, 32, p.severity, {bg: sev.fg, color: '#080C12', size: 21});
  txt(c, 580, 34, p.id, 24, {color: C.ink, fontFamily: MONO, fontWeight: 700, width: 336, textAlign: 'right'});
  txt(c, 34, 96, p.title, 44, {fontWeight: 700, color: C.ink, maxWidth: 882, overflow: 'hidden', textOverflow: 'ellipsis'});
  txt(c, 34, 162, p.detail, 26, {color: '#CBD5E1', maxWidth: 882, overflow: 'hidden', textOverflow: 'ellipsis'});
  return {seek(t0) { animatePanel(c, p.at + t0, p); }};
}
