import {timed, clamp, mix, span, ease, h, set, ui, sheet, txt, icon, spring, esc, IOS} from '../../kit.js';
export const meta = {duration: 2.3, live: true};
export const defaults = {at: 0, title: 'My 3-step plan', sub: 'Edited just now', mark: '3-step', markAt: 1, y: 228};
export function mount(el, p) {
  p = timed(defaults, p);
  const root = ui(el), c = sheet(root, 60, p.y, 960, 262, {transformOrigin: '50% 0'});
  h(c, {left: 30, top: 28}, icon.chevron(46, {color: IOS.yellow, sw: 2.6}));
  txt(c, 76, 29, 'Notes', 38, {color: IOS.yellow});
  h(c, {left: 816, top: 25}, icon.share(46, {color: IOS.yellow, sw: 2}));
  h(c, {left: 884, top: 26, color: IOS.yellow}, icon.more(46, {color: IOS.yellow, sw: 2}));
  const cut = p.mark ? p.title.indexOf(p.mark) : -1, a = esc(cut < 0 ? p.title : p.title.slice(0, cut)), b = cut < 0 ? '' : esc(p.title.slice(cut + p.mark.length)), mark = cut < 0 ? '' : esc(p.mark);
  const t = h(c, {left: 44, top: 98, fontSize: 62, fontWeight: 700, lineHeight: 1.15, whiteSpace: 'nowrap', letterSpacing: '-.022em'}, `${a}<span style="position:relative;display:inline-block;margin-right:8px"><i style="position:absolute;left:-8px;right:-8px;top:6px;bottom:4px;background:#FFE066;border-radius:10px;transform-origin:0 50%;transform:scaleX(0)"></i><span style="position:relative">${mark}</span></span>${b}`);
  const hl = t.querySelector('i');
  h(c, {left: 44, top: 185}, icon.trash(40, {color: IOS.red, sw: 2}));
  txt(c, 94, 184, p.sub, 36, {color: IOS.grey});
  return {seek(t0) {
    const T = p.at + t0, q = Math.min(1, .62 + spring(T, p.at - .05, 12, 9) * .38), o = ease(span(T, p.out, .1));
    set(c, {transform: `translateY(${mix(0, -70, o)}px) scale(${mix(.9, 1, q)})`, opacity: 1 - o});
    hl.style.transform = `scaleX(${ease(span(T, p.markAt, .3))})`;
  }};
}
