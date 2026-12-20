import {timed, ui, panel, h, set, txt, fitText, rawSvg, animatePanel, icon, C, MONO} from '../../kit.js';
export const meta = {duration: 3.2, live: true};
export const defaults = {at: 0, label: 'Secret scan', file: 'config/example.env', finding: 'API_KEY=[REDACTED]', status: 'BLOCKED', y: 230};
export function mount(el, props) {
  const p = timed(defaults, props), root = ui(el), c = panel(root, 64, p.y, 952, 240);
  h(c, {left: 0, top: 0, width: 952, height: 6, background: C.crimson});
  rawSvg(c, {left: 34, top: 32}, icon.lock(36, {color: C.crimson, sw: 2.4}));
  // What was scanned on the left, the outcome on the right; both shrink together rather than meet in the middle.
  const head = h(c, {left: 84, top: 30, width: 834, display: 'flex', justifyContent: 'space-between', gap: 16, fontSize: 24});
  const tag = (text, background, color) => h(head, {position: 'relative', flexShrink: 0, padding: '.3em .7em', borderRadius: 8, background, color, fontWeight: 700, fontFamily: MONO, letterSpacing: '.05em', lineHeight: 1.15, textTransform: 'uppercase', whiteSpace: 'nowrap'}, text);
  tag(p.label, C.crimsonSoft, C.crimson);
  tag(p.status, C.signalSoft, C.signal);
  set(head, {fontSize: Math.max(16, Math.min(24, 24 * 834 / Math.max(1, head.scrollWidth)))});
  fitText(txt(c, 34, 94, p.file, 30, {color: C.dim, fontFamily: MONO}), 884, 40, 18);
  const box = h(c, {left: 34, top: 146, width: 884, height: 64, boxSizing: 'border-box', padding: '0 18px', display: 'flex', alignItems: 'center', borderRadius: 10, background: '#0A1019', border: `1.5px solid ${C.line}`});
  fitText(h(box, {position: 'relative', color: C.ink, fontSize: 28, lineHeight: 1.2, fontFamily: MONO, fontWeight: 700}, p.finding), 844, 52, 18);
  return {seek(t0) { animatePanel(c, p.at + t0, p); }};
}
