import {timed, ui, panel, h, txt, badge, rawSvg, animatePanel, ease, span, icon, C} from '../../kit.js';
export const meta = {duration: 4.0, live: true};
export const defaults = {at: 0, label: 'Mitigations', items: ['Rotate exposed keys immediately', 'Enforce least-privilege scopes', 'Enable audit alerts'], y: 226};
export function mount(el, props) {
  const p = timed(defaults, props), list = Array.isArray(p.items) ? p.items.slice(0, 4) : [];
  const hh = Math.max(180, 108 + list.length * 66);
  const root = ui(el), c = panel(root, 64, p.y, 952, hh);
  badge(c, 34, 26, p.label, {bg: C.signalSoft, color: C.signal, size: 20});
  const rows = list.map((item, i) => {
    const row = h(c, {left: 34, top: 86 + i * 64, width: 884, height: 50, borderRadius: 12, background: C.panelAlt, border: `1px solid ${C.line}`});
    const ic = rawSvg(row, {left: 16, top: 11}, icon.shield(28, {color: C.signal, sw: 2.3}));
    txt(row, 58, 10, String(item), 27, {color: C.ink, fontWeight: 600, maxWidth: 806, overflow: 'hidden', textOverflow: 'ellipsis'});
    return {row, ic, cue: p.at + .3 + i * .42};
  });
  return {seek(t0) {
    const T = p.at + t0;
    animatePanel(c, T, p);
    for (const r of rows) {
      const q = ease(span(T, r.cue, .28));
      r.row.style.opacity = String(q);
      r.ic.style.transform = `scale(${.7 + .3 * q})`;
    }
  }};
}
