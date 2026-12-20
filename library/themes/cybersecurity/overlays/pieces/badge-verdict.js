import {timed, ui, panel, txt, fitText, rawSvg, animatePanel, severityColor, icon, C, MONO} from '../../kit.js';
export const meta = {duration: 2.8, live: true};
export const defaults = {at: 0, verdict: 'BLOCKED', sub: 'Enforced before reaching the model', tone: 'ok', y: 240};
export function mount(el, props) {
  const p = timed(defaults, props), sev = severityColor(p.tone), root = ui(el);
  const c = panel(root, 140, p.y, 800, 176, {background: sev.bg, border: `3px solid ${sev.fg}`});
  rawSvg(c, {left: 42, top: 52}, icon.shield(70, {color: sev.fg, sw: 2.4}));
  fitText(txt(c, 136, 26, p.verdict, 64, {color: sev.fg, fontFamily: MONO, fontWeight: 800, letterSpacing: '.06em'}), 630, 78, 32);
  fitText(txt(c, 136, 102, p.sub, 26, {color: C.ink}), 630, 58, 20);
  return {seek(t0) { animatePanel(c, p.at + t0, p); }};
}
