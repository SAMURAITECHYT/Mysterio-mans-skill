import {timed, mix, span, ease, h, set, ui, sheet, spring, appIcon, appName, esc} from '../../kit.js';
export const meta = {duration: 5, live: true};
export const defaults = {at: 0, pops: [.5, 1, 2, 2.5], pillAt: 3.7, pill: 'Pick any one', y: 236, apps: [{src: '/library/_shared/logos/claude.png', name: 'Claude'}, {src: '/library/_shared/logos/chatgpt.png', name: 'ChatGPT'}, {src: '/library/_shared/logos/muse.png', name: 'Muse'}, {src: '/library/_shared/logos/gemini.png', name: 'Gemini'}]};
export async function mount(el, p) {
  p = timed(defaults, p);
  const root = ui(el), n = p.apps.length, s = 156, gap = 68, W = n * s + (n - 1) * gap + 84, x0 = (1080 - W) / 2;
  const c = sheet(root, x0, p.y + 84, W, 222, {background: 'rgba(244,244,247,.97)', borderRadius: 60, overflow: 'visible'}), cells = [];
  for (let i = 0; i < n; i++) {
    const x = 42 + i * (s + gap);
    h(c, {left: x, top: 26, width: s, height: s, borderRadius: 38, background: 'rgba(60,60,67,.10)'});
    const b = h(c, {left: x, top: 26, width: s, height: s, borderRadius: 38, background: '#fff', boxShadow: '0 8px 22px rgba(0,0,0,.20)', overflow: 'hidden', transformOrigin: '50% 100%'});
    const a = typeof p.apps[i] === 'string' ? {src: p.apps[i]} : p.apps[i]; b.appendChild(await appIcon(a.src, s, {inset: a.full ? 1 : 2 / 3}));
    const dot = h(c, {left: x + s / 2 - 6, top: 196, width: 12, height: 12, borderRadius: 6, background: '#3A3A3C', opacity: 0});
    const tip = h(c, {left: x + s / 2 - 150, top: -84, width: 300, textAlign: 'center', zIndex: 5}, `<span style="display:inline-block;background:#fff;border-radius:16px;padding:8px 16px 10px;font-size:34px;font-weight:550;line-height:1.2;box-shadow:0 6px 20px rgba(0,0,0,.22)">${esc(a.name ?? appName(a.src))}</span>`);
    cells.push({b, dot, tip});
  }
  const pill = h(root, {left: 340, top: p.y + 328, width: 400, height: 88, borderRadius: 44, background: '#FFFFFF', color: '#111', textAlign: 'center', lineHeight: '86px', fontSize: 46, fontWeight: 600, boxShadow: '0 14px 40px rgba(0,0,0,.3)'}, esc(p.pill));
  return {seek(t) {
    const T = p.at + t, q = spring(T, p.at, 13, 8), out = ease(span(T, p.out, .12));
    set(c, {transform: `translateY(${mix(-70, 0, q)}px) scale(${mix(.92, 1, q)})`, opacity: span(T, p.at, .1) * (1 - out)});
    cells.forEach((k, i) => {
      const at = p.pops[i], z = T - at, hop = z > 0 && z < .42 ? Math.sin(z / .42 * Math.PI) * 34 : 0, wave = Math.max(0, 1 - Math.abs((T - p.pillAt) / .12 - i) / 1.3);
      set(k.b, {transform: `translateY(${-hop - 12 * wave}px) scale(${mix(.3, 1, spring(T, at, 13, 11)) * (1 + .13 * wave)})`, opacity: span(T, at, .06)});
      k.dot.style.opacity = span(T, at + .3, .1);
      set(k.tip, {transform: `translateY(${mix(16, 0, ease(span(T, at + .04, .16)))}px)`, opacity: span(T, at + .04, .1)});
    });
    set(pill, {transform: `scale(${mix(.7, 1, spring(T, p.pillAt, 12, 12))})`, opacity: span(T, p.pillAt, .08) * (1 - out)});
  }};
}
