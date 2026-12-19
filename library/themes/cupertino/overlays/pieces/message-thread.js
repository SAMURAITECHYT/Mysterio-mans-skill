import {timed, arrive, mix, span, ease, h, set, ui, sheet, txt, spring, esc, IOS} from '../../kit.js';
export const meta = {duration: 4.6, live: true};
/** messages: {text, me: true for the sender's own (blue), at, typing: seconds of dots before a reply}. The thread moves up when it runs out of room. */
export const defaults = {at: 0, y: 225, height: 460, name: 'Alex', status: 'Delivered', messages: [{text: 'how did you post every day?', at: .5, typing: .5}, {text: 'I batch one afternoon a week', me: true, at: 1.7}, {text: 'wait, that is it?', at: 2.9, typing: .6}, {text: 'that is it', me: true, at: 3.6}]};
export function mount(el, p) {
  p = timed(defaults, p);
  const root = ui(el), W = 940, HEAD = 112, c = sheet(root, 70, p.y, W, p.height);
  const body = h(c, {left: 0, top: HEAD, width: W, height: p.height - HEAD, overflow: 'hidden'}), list = h(body, {left: 0, top: 0, width: W});
  h(c, {left: 0, top: 0, width: W, height: HEAD, background: '#F9F9FB', borderBottom: `2px solid ${IOS.line}`, boxSizing: 'border-box'});
  h(c, {left: 36, top: 20, width: 72, height: 72, borderRadius: 36, background: 'linear-gradient(#A9B0BF,#858C9B)', color: '#fff', textAlign: 'center', lineHeight: '70px', fontSize: 36, fontWeight: 600}, esc(String(p.name).slice(0, 1).toUpperCase()));
  txt(c, 128, 32, p.name, 42, {fontWeight: 650});
  let y = 26;
  const rows = p.messages.map((m, i) => {
    const b = h(list, {top: y, maxWidth: 700, padding: '15px 30px 18px', borderRadius: 42, fontSize: 44, lineHeight: 1.18, background: m.me ? IOS.blue : '#E9E9EB', color: m.me ? '#fff' : '#111', transformOrigin: m.me ? '100% 100%' : '0 100%', boxSizing: 'border-box', width: 'max-content'}, esc(m.text));
    if (m.me) b.style.right = '34px'; else b.style.left = '34px';
    const H = b.offsetHeight, top = y;
    const dots = m.typing ? h(list, {left: 34, top: y, width: 124, height: 76, borderRadius: 38, background: '#E9E9EB', transformOrigin: '0 100%'}, [0, 1, 2].map(k => `<i style="position:absolute;left:${27 + k * 27}px;top:29px;width:18px;height:18px;border-radius:9px;background:#8E8E93"></i>`).join('')) : null;
    const next = p.messages[i + 1]; y += H + (next && !!next.me === !!m.me ? 8 : 20);
    return {m, b, dots, top, H, end: top + H};
  });
  const last = rows.filter(r => r.m.me).pop(), note = last && last === rows[rows.length - 1] && p.status ? h(list, {right: 44, top: last.end + 6, fontSize: 28, color: IOS.grey, fontWeight: 500}, esc(p.status)) : null;
  const room = p.height - HEAD - 26;
  return {seek(t) {
    const T = p.at + t; arrive(c, T, p);
    let lift = 0;
    rows.forEach(({m, b, dots, top, H, end}) => {
      const from = m.at - (m.typing ?? 0), q = spring(T, m.at, 14, 11), over = Math.max(0, end + (note && m === last.m ? 44 : 0) - room);
      lift = mix(lift, Math.max(lift, over), ease(span(T, from, .25)));
      set(b, {transform: `scale(${mix(.6, 1, q)})`, opacity: span(T, m.at, .06)});
      if (dots) { set(dots, {opacity: span(T, from, .08) * (T < m.at ? 1 : 0), transform: `scale(${mix(.6, 1, spring(T, from, 14, 11))})`}); [...dots.children].forEach((d, k) => { d.style.opacity = .45 + .55 * Math.max(0, Math.sin(T * 9 - k * .9)); }); }
    });
    list.style.transform = `translateY(${-lift}px)`;
    if (note) note.style.opacity = span(T, last.m.at + .35, .15);
  }};
}
