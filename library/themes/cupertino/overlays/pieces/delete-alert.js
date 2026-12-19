import {timed, mix, span, ease, h, set, ui, sheet, txt, spring, esc, IOS} from '../../kit.js';
export const meta = {duration: 1.1, live: true};
export const defaults = {at: 0, title: 'Delete Video?', body: 'This video will be deleted from all your devices.', cancel: 'Cancel', confirm: 'Delete', instant: false, pressAt: 99, y: 244};
export function mount(el, p) {
  p = timed(defaults, p);
  const root = ui(el), W = 800, x = 140, c = sheet(root, x, p.y, W, 396, {borderRadius: 46, background: '#F9F9FB', textAlign: 'center'});
  h(c, {left: 40, top: 46, width: W - 80, fontSize: 56, fontWeight: 650, lineHeight: 1.15}, esc(p.title));
  h(c, {left: 70, top: 122, width: W - 140, fontSize: 38, lineHeight: 1.25, color: '#1C1C1E', textWrap: 'balance'}, esc(p.body));
  h(c, {left: 0, top: 264, width: W, height: 2, background: IOS.line});
  h(c, {left: W / 2 - 1, top: 264, width: 2, height: 132, background: IOS.line});
  const press = h(c, {left: W / 2 + 1, top: 266, width: W / 2, height: 130, background: 'rgba(60,60,67,.16)', opacity: 0});
  h(c, {left: 0, top: 266, width: W / 2, lineHeight: '128px', fontSize: 50, color: IOS.blue}, esc(p.cancel));
  h(c, {left: W / 2, top: 266, width: W / 2, lineHeight: '128px', fontSize: 50, fontWeight: 650, color: '#E8261C'}, esc(p.confirm));
  return {seek(t) {
    const T = p.at + t, q = p.instant ? 1 : ease(span(T, p.at, .2)), o = ease(span(T, p.out, .12));
    set(c, {transform: `scale(${mix(1.16, 1, q) * mix(1, .94, o)})`, opacity: (p.instant ? 1 : span(T, p.at, .1)) * (1 - o)});
    press.style.opacity = span(T, p.pressAt, .06) * (1 - span(T, p.pressAt + .22, .12));
  }};
}
