import {timed, arrive, mix, span, ease, h, set, ui, sheet, txt, touch, esc, IOS} from '../../kit.js';
export const meta = {duration: 3.4, live: true};
/** rows: [{text, color, on: how it starts, at: when it flips}]. */
export const defaults = {at: 0, y: 230, title: 'Settings', rows: [{text: 'Notifications', color: '#FF3B30', on: true, at: 1}, {text: 'Deep work', color: '#AF52DE', on: false, at: 1.7}, {text: 'Post every day', color: '#007AFF', on: false, at: 2.4}]};
export function mount(el, p) {
  p = timed(defaults, p);
  const root = ui(el), W = 920, R = 110, TOP = 108, c = sheet(root, 80, p.y, W, TOP + p.rows.length * R + 26, {background: IOS.bg});
  h(c, {left: 0, top: 32, width: W, textAlign: 'center', fontSize: 44, fontWeight: 650}, esc(p.title));
  h(c, {left: 28, top: TOP, width: W - 56, height: p.rows.length * R, borderRadius: 30, background: '#fff'});
  const rows = p.rows.map((r, i) => {
    const y = TOP + i * R; if (i) h(c, {left: 132, top: y, width: W - 160, height: 2, background: 'rgba(60,60,67,.13)'});
    h(c, {left: 52, top: y + 25, width: 60, height: 60, borderRadius: 15, background: r.color ?? IOS.blue}); h(c, {left: 72, top: y + 45, width: 20, height: 20, borderRadius: 10, background: '#fff'});
    txt(c, 134, y + 27, r.text, 46);
    const track = h(c, {left: W - 28 - 24 - 118, top: y + 20, width: 118, height: 70, borderRadius: 35, overflow: 'hidden', background: '#E3E3E8'}), fill = h(track, {left: 0, top: 0, width: 118, height: 70, background: IOS.green}), knob = h(track, {left: 5, top: 5, width: 60, height: 60, borderRadius: 30, background: '#fff', boxShadow: '0 3px 9px rgba(0,0,0,.24)'});
    return {r, fill, knob, x: 80 + W - 28 - 24 - 59, y: p.y + y + 55};
  });
  const dot = touch(root), taps = rows.filter(r => r.r.at != null);
  return {seek(t) {
    const T = p.at + t; arrive(c, T, p);
    for (const {r, fill, knob} of rows) { const q = r.at == null ? 0 : ease(span(T, r.at, .24)), on = r.on ? 1 - q : q; fill.style.opacity = on; knob.style.transform = `translateX(${48 * on}px)`; }
    if (!taps.length) return;
    const a0 = taps[0].r.at, k0 = ease(span(T, a0 - .35, .3)); let x = taps[0].x - 40, y = mix(taps[0].y + 200, taps[0].y, k0), press = 0; x = mix(x, taps[0].x, k0);
    for (let i = 1; i < taps.length; i++) { const a = taps[i - 1].r.at, d = taps[i].r.at - a; y = mix(y, taps[i].y, ease(span(T, a + d * .35, d * .5))); }
    for (const r of taps) press = Math.max(press, span(T, r.r.at - .04, .04) * (1 - span(T, r.r.at + .05, .08)));
    dot(x, y, press, span(T, a0 - .35, .1) * (1 - span(T, taps[taps.length - 1].r.at + .25, .14)) * (1 - span(T, p.out, .1)));
  }};
}
