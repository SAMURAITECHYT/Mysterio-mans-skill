import {timed, mix, span, ease, h, set, ui, sheet, txt, icon, spring, pic, esc, IOS} from '../../kit.js';
export const meta = {duration: 3, live: true};
/** Who is speaking: a small contact card under the chin. src: their picture, or none for their initials. */
export const defaults = {at: 0, x: 90, y: 1256, name: 'Alex Morgan', role: 'Makes one video a day', src: '', check: false};
export async function mount(el, p) {
  p = timed(defaults, p);
  const root = ui(el), c = sheet(root, p.x, p.y, 200, 168, {borderRadius: 84});
  const face = h(c, {left: 18, top: 18, width: 132, height: 132, borderRadius: 66, overflow: 'hidden', background: 'linear-gradient(#A9B0BF,#858C9B)', color: '#fff', textAlign: 'center', lineHeight: '128px', fontSize: 58, fontWeight: 600}, esc(String(p.name).split(/\s+/).slice(0, 2).map(w => w[0] ?? '').join('').toUpperCase()));
  if (p.src) { const i = await pic(p.src); set(i, {position: 'absolute', left: 0, top: 0, width: 132, height: 132, objectFit: 'cover'}); face.appendChild(i); }
  const a = txt(c, 176, 32, p.name, 52, {fontWeight: 680, letterSpacing: '-.025em'}), b = txt(c, 176, 94, p.role, 38, {color: IOS.grey});
  const w = Math.min(945 - p.x, 176 + Math.max(a.offsetWidth + (p.check ? 60 : 0), b.offsetWidth) + 62);
  if (p.check) h(c, {left: 176 + a.offsetWidth + 14, top: 41, width: 44, height: 44, borderRadius: 22, background: IOS.igBlue}, `<div style="position:absolute;left:7px;top:7px">${icon.check(30, {color: '#fff', sw: 3.6})}</div>`);
  return {seek(t) {
    const T = p.at + t, q = spring(T, p.at, 13, 9), open = Math.min(1.02, spring(T, p.at + .16, 12, 8)), o = ease(span(T, p.out, .16)), g = open * (1 - o);
    set(c, {width: mix(168, w, g), transform: `scale(${mix(.5, 1, q) * mix(1, .8, span(T, p.out + .06, .1))})`, transformOrigin: '84px 50%', opacity: span(T, p.at, .08) * (1 - span(T, p.out + .06, .1))});
  }};
}
