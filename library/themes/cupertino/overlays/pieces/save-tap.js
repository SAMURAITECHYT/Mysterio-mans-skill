import {timed, mix, span, ease, io, h, set, ui, sheet, txt, icon, spring, touch, pic, IOS} from '../../kit.js';
export const meta = {duration: 1, live: true};
export const defaults = {at: 0, tap: .5, y: 250, thumb: '/library/ui/instagram/assets/reels/01.jpg'};
export async function mount(el, p) {
  p = timed(defaults, p);
  const root = ui(el), c = sheet(root, 100, p.y, 880, 372);
  h(c, {left: 34, top: 28, width: 76, height: 76, borderRadius: 38, background: 'linear-gradient(45deg,#F9CE34,#EE2A7B,#6228D7)'});
  h(c, {left: 39, top: 33, width: 66, height: 66, borderRadius: 33, background: IOS.skeleton, border: '4px solid #fff', boxSizing: 'border-box'});
  h(c, {left: 130, top: 40, width: 250, height: 22, borderRadius: 11, background: IOS.skeleton});
  h(c, {left: 130, top: 74, width: 160, height: 18, borderRadius: 9, background: '#EEEEF2'});
  h(c, {left: 780, top: 40}, icon.more(52));
  const o = {sw: 1.9};
  h(c, {left: 34, top: 136}, icon.heart(78, o));
  h(c, {left: 148, top: 136}, icon.comment(76, o));
  h(c, {left: 262, top: 136}, icon.repost(78, o));
  h(c, {left: 376, top: 138}, icon.send(74, o));
  const bm = h(c, {left: 766, top: 136, width: 78, height: 78}, icon.bookmark(78, o)), solid = h(c, {left: 766, top: 136, width: 78, height: 78, opacity: 0}, icon.bookmark(78, {sw: 1.9, fill: '#000'}));
  const bar = h(c, {left: 0, top: 248, width: 880, height: 124, background: '#fff', borderTop: `2px solid ${IOS.line}`, boxSizing: 'border-box'});
  if (p.thumb) { const i = await pic(p.thumb); set(i, {position: 'absolute', left: 34, top: 18, width: 84, height: 84, objectFit: 'cover', borderRadius: 14}); bar.appendChild(i); }
  txt(bar, 140, 34, 'Saved', 42, {fontWeight: 600});
  txt(bar, 516, 38, 'Save to collection', 38, {color: '#0074CC', fontWeight: 600});
  const dot = touch(root);
  return {seek(t) {
    const T = p.at + t, q = spring(T, p.at), out = ease(span(T, p.out, .12));
    set(c, {transform: `translateY(${mix(-60, 0, q)}px) scale(${mix(.94, 1, q)})`, opacity: span(T, p.at, .1) * (1 - out)});
    const s = spring(T, p.tap + .03, 11, 14), on = T >= p.tap + .03;
    solid.style.opacity = on ? 1 : 0; solid.style.transform = `scale(${on ? mix(.55, 1, s) : 1})`; bm.style.opacity = on ? 0 : 1;
    bar.style.transform = `translateY(${mix(126, 0, ease(span(T, p.tap + .07, .2)))}px)`;
    const m = io(span(T, p.at + .06, p.tap - p.at - .08));
    dot(mix(640, 905, m), mix(p.y + 330, p.y + 178, m), span(T, p.tap - .03, .05) * (1 - span(T, p.tap + .1, .1)), span(T, p.at + .06, .1) * (1 - span(T, p.tap + .18, .12)));
  }};
}
