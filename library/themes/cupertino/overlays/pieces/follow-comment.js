import {timed, mix, span, ease, io, h, set, ui, sheet, icon, spring, touch, esc, IOS} from '../../kit.js';
export const meta = {duration: 2.1, live: true};
export const defaults = {at: 0, y: 232, followAt: .4, typeAt: [.95, 1.35], text: 'GUIDE', sendAt: 1.6};
export function mount(el, p) {
  p = timed(defaults, p);
  const root = ui(el), W = 940, c = sheet(root, 70, p.y, W, 428);
  const av = (P, x, y, s) => { h(P, {left: x, top: y, width: s, height: s, borderRadius: s / 2, background: 'linear-gradient(45deg,#F9CE34,#EE2A7B,#6228D7)'}); h(P, {left: x + 5, top: y + 5, width: s - 10, height: s - 10, borderRadius: s / 2, background: IOS.skeleton, border: '4px solid #fff', boxSizing: 'border-box'}); };
  av(c, 34, 30, 96); h(c, {left: 152, top: 48, width: 250, height: 24, borderRadius: 12, background: IOS.skeleton}); h(c, {left: 152, top: 86, width: 170, height: 20, borderRadius: 10, background: '#EEEEF2'});
  const fb = h(c, {left: 622, top: 36, width: 284, height: 84, borderRadius: 22, textAlign: 'center', lineHeight: '82px', fontSize: 44, fontWeight: 650, color: '#fff', background: '#0074CC'}, 'Follow');
  const fg = h(c, {left: 622, top: 36, width: 284, height: 84, borderRadius: 22, textAlign: 'center', lineHeight: '82px', fontSize: 44, fontWeight: 650, color: '#111', background: '#E9E9ED', opacity: 0}, 'Following');
  h(c, {left: 0, top: 154, width: W, height: 2, background: 'rgba(60,60,67,.14)'});
  const em = h(c, {left: 34, top: 176, width: W - 68, display: 'flex', justifyContent: 'space-between', fontSize: 60, lineHeight: 1.2}, ['❤️', '🙌', '🔥', '👏', '😍', '😮', '😂'].map(e => `<span>${e}</span>`).join(''));
  const sent = h(c, {left: 0, top: 160, width: W, height: 110, opacity: 0, background: '#fff'});
  h(sent, {left: 34, top: 18, width: 76, height: 76, borderRadius: 38, background: IOS.skeleton}); h(sent, {left: 132, top: 20, width: 190, height: 20, borderRadius: 10, background: IOS.skeleton}); h(sent, {left: 132, top: 46, fontSize: 44, fontWeight: 600}, esc(p.text)); h(sent, {left: 846, top: 32}, icon.heart(48, {sw: 2, color: '#6C6C70'}));
  h(c, {left: 34, top: 300, width: 92, height: 92, borderRadius: 46, background: IOS.skeleton});
  const bar = h(c, {left: 146, top: 296, width: W - 180, height: 100, borderRadius: 50, border: '3px solid #D1D1D6', boxSizing: 'border-box', background: '#fff'});
  const ph = h(bar, {left: 36, top: 0, lineHeight: '92px', fontSize: 44, color: '#6C6C70', whiteSpace: 'nowrap'}, 'Add a comment…');
  const tx = h(bar, {left: 36, top: 0, lineHeight: '92px', fontSize: 50, fontWeight: 700, whiteSpace: 'nowrap', letterSpacing: '.01em'});
  const sb = h(bar, {left: W - 180 - 112, top: 9, width: 96, height: 76, borderRadius: 38, background: '#0074CC'}, `<div style="position:absolute;left:24px;top:14px">${icon.up(48, {color: '#fff', sw: 2.8})}</div>`);
  const dot = touch(root);
  return {seek(t) {
    const T = p.at + t, q = spring(T, p.at, 13, 8), out = ease(span(T, p.out, .1));
    set(c, {transform: `translateY(${mix(-60, 0, q)}px) scale(${mix(.95, 1, q)})`, opacity: span(T, p.at, .1) * (1 - out)});
    const f = T >= p.followAt + .03; fg.style.opacity = f ? 1 : 0; fg.style.transform = fb.style.transform = `scale(${1 - .06 * span(T, p.followAt - .03, .04) * (1 - span(T, p.followAt + .05, .12))})`;
    const [a, b] = p.typeAt, gone = T >= p.sendAt + .05, n = gone ? 0 : Math.round(span(T, a, b - a) * p.text.length);
    ph.style.opacity = n ? 0 : 1; tx.innerHTML = n ? esc(p.text.slice(0, n)) + '<span style="display:inline-block;width:5px;height:50px;margin-left:5px;vertical-align:-7px;background:#007AFF"></span>' : '';
    set(sb, {transform: `scale(${n || gone && T < p.sendAt + .2 ? mix(.5, 1, spring(T, a, 13, 12)) * (1 - .12 * span(T, p.sendAt - .03, .04) * (1 - span(T, p.sendAt + .04, .08))) : 0})`});
    set(sent, {opacity: span(T, p.sendAt + .06, .08), transform: `translateY(${mix(70, 0, ease(span(T, p.sendAt + .05, .18)))}px)`}); em.style.opacity = 1 - span(T, p.sendAt + .05, .06);
    const m = io(span(T, p.followAt + .12, p.sendAt - p.followAt - .22)), y0 = p.y;
    const i0 = ease(span(T, p.at + .05, p.followAt - p.at - .08));
    dot(mix(mix(700, 834, i0), 896, m), mix(mix(y0 + 260, y0 + 84, i0), y0 + 346, m), Math.max(span(T, p.followAt - .03, .05) * (1 - span(T, p.followAt + .05, .08)), span(T, p.sendAt - .03, .05) * (1 - span(T, p.sendAt + .05, .08))), span(T, p.at + .05, .1) * (1 - span(T, p.sendAt + .2, .1)));
  }};
}
