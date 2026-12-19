import {timed, mix, span, ease, h, set, ui, sheet, txt, spring, appIcon, appName, esc} from '../../kit.js';
export const meta = {duration: 3.5, live: true};
export const defaults = {at: 0, pops: [.2, .4, .6, .8, 1], badgesAt: 1.6, y: 244, apps: ['instagram', 'tiktok', 'youtube', 'x', 'linkedin']};
export async function mount(el, p) {
  p = timed(defaults, p);
  const root = ui(el), c = sheet(root, 44, p.y, 992, 268, {background: 'rgba(247,247,250,.97)', borderRadius: 64, overflow: 'visible'});
  const s = 148, gap = 40, n = p.apps.length, x0 = (992 - n * s - (n - 1) * gap) / 2, cells = [];
  for (let i = 0; i < n; i++) {
    const b = h(c, {left: x0 + i * (s + gap), top: 36, width: s, height: s});
    const a = typeof p.apps[i] === 'string' ? {src: p.apps[i]} : p.apps[i], im = await appIcon(a.src, s); im.style.boxShadow = '0 6px 18px rgba(0,0,0,.18)'; b.appendChild(im);
    h(b, {left: -30, top: s + 16, width: s + 60, textAlign: 'center', fontSize: 32, fontWeight: 500, color: '#111'}, esc(a.name ?? appName(a.src)));
    const bd = h(b, {left: s - 36, top: -22, width: 60, height: 60, borderRadius: 30, background: '#E8261C', color: '#fff', textAlign: 'center', lineHeight: '58px', fontSize: 38, fontWeight: 600, transform: 'scale(0)'}, '1');
    cells.push({b, bd});
  }
  return {seek(t) {
    const T = p.at + t, q = spring(T, p.at, 13, 8), out = ease(span(T, p.out, .12));
    set(c, {transform: `translateY(${mix(-80, 0, q)}px) scale(${mix(.94, 1, q)})`, opacity: span(T, p.at, .12) * (1 - out)});
    cells.forEach((k, i) => {
      set(k.b, {transform: `scale(${mix(.4, 1, spring(T, p.pops[i], 12, 12))})`, opacity: span(T, p.pops[i], .07)});
      k.bd.style.transform = `scale(${spring(T, p.badgesAt + i * .09, 12, 13)})`;
    });
  }};
}
