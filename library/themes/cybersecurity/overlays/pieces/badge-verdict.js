import {timed, ui, panel, txt, rawSvg, animatePanel, severityColor, icon, C, MONO} from '../../kit.js';
export const meta = {duration: 2.8, live: true};
export const defaults = {at: 0, verdict: 'BLOCKED', sub: 'Enforced before reaching the model', tone: 'ok', y: 240};
export function mount(el, props) {
  const p = timed(defaults, props), sev = severityColor(p.tone), root = ui(el);
  const c = panel(root, 140, p.y, 800, 176, {background: sev.bg, border: `3px solid ${sev.fg}`});
  rawSvg(c, {left: 42, top: 52}, icon.shield(70, {color: sev.fg, sw: 2.4}));
  txt(c, 136, 36, p.verdict, 64, {color: sev.fg, fontFamily: MONO, fontWeight: 800, letterSpacing: '.06em'});
  txt(c, 136, 114, p.sub, 26, {color: C.ink, maxWidth: 630, overflow: 'hidden', textOverflow: 'ellipsis'});
  return {seek(t0) { animatePanel(c, p.at + t0, p); }};
}
