import {timed, arrive, mix, span, io, h, set, ui, sheet, pic, esc} from '../../kit.js';
export const meta = {duration: 3, live: true};
/** The video's own picture (a screenshot, an article, a chart) in a desktop window. focus: [x, y, zoom] slowly pushes to that point (shares of the picture). mark: [x, y, w, h] draws a red marker ring round a part, at markAt. full: true for a cutaway that fills the width, with a taller picture. */
export const defaults = {at: 0, y: 228, src: '/library/_shared/sample/presenter-4.jpg', title: 'Screenshot', height: 460, focus: null, focusAt: .6, mark: null, markAt: 1.2, full: false};
export async function mount(el, p) {
  p = timed(defaults, p);
  const root = ui(el), W = 1000, BAR = 66, HH = p.full ? 1100 : p.height, c = sheet(root, 40, p.full ? 300 : p.y, W, HH, {borderRadius: 30, background: '#1C1C1E'});
  if (p.full) root.insertBefore(h(root, {left: 0, top: 0, width: 1080, height: 1920, background: 'linear-gradient(165deg,#3C4048,#15161A 70%)'}), c);
  const im = await pic(p.src), VH = HH - BAR, k = Math.max(W / im.width, VH / im.height), w = im.width * k, hh = im.height * k, view = h(c, {left: 0, top: BAR, width: W, height: VH, overflow: 'hidden'}), pane = h(view, {left: (W - w) / 2, top: Math.min(0, Math.max(VH - hh, (VH - hh) * .2)), width: w, height: hh, transformOrigin: '0 0'});
  set(im, {position: 'absolute', left: 0, top: 0, width: w, height: hh}); pane.appendChild(im);
  h(c, {left: 0, top: 0, width: W, height: BAR, background: '#F1F1F3', borderBottom: '2px solid rgba(60,60,67,.16)', boxSizing: 'border-box'});
  ['#FF5F57', '#FEBC2E', '#28C840'].forEach((b, i) => h(c, {left: 26 + i * 40, top: 21, width: 24, height: 24, borderRadius: 12, background: b}));
  h(c, {left: 160, top: 0, width: W - 320, textAlign: 'center', lineHeight: `${BAR - 2}px`, fontSize: 32, fontWeight: 600, color: '#3A3A3C', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis'}, esc(p.title));
  const ring = p.mark ? h(pane, {left: p.mark[0] * w - 12, top: p.mark[1] * hh - 12, width: p.mark[2] * w + 24, height: p.mark[3] * hh + 24}, '<svg width="100%" height="100%" viewBox="0 0 100 100" preserveAspectRatio="none" style="overflow:visible;position:absolute;left:0;top:0"><path d="M52 2C80 0 99 16 98 50S76 99 48 98 1 82 2 48 22 3 58 4" pathLength="1" fill="none" stroke="#FF3B30" stroke-width="8" stroke-linecap="round" stroke-dasharray="1 1" vector-effect="non-scaling-stroke"/></svg>').querySelector('path') : null;
  if (ring) { const box = ring.getTotalLength ? 1 : 1; ring.removeAttribute('vector-effect'); ring.setAttribute('stroke-width', String(800 / Math.max(1, Math.min(p.mark[2] * w, p.mark[3] * hh) + 24) * box)); }
  return {seek(t) {
    const T = p.at + t; arrive(c, T, p);
    if (p.focus) { const [fx, fy, z] = p.focus, q = io(span(T, p.at + p.focusAt, 1.1)), s = mix(1, z ?? 1.5, q), left = (W - w) / 2, top = parseFloat(pane.style.top), tx = Math.min(-left, Math.max(W - left - w * s, W / 2 - left - fx * w * s)), ty = Math.min(-top, Math.max(VH - top - hh * s, VH / 2 - top - fy * hh * s)); pane.style.transform = `translate(${mix(0, tx, q)}px,${mix(0, ty, q)}px) scale(${s})`; }
    if (ring) { const q = io(span(T, p.at + p.markAt, .45)); ring.style.strokeDashoffset = 1 - q; ring.style.opacity = q > 0 ? 1 : 0; }
  }};
}
