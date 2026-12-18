import {timed, mix, span, ease, h, set, ui, spring, appIcon, appName, esc} from '../../kit.js';
export const meta = {duration: 3.6, live: true};
/** items: {app (a kit icon or a picture's path), title, body, when, at}. Each new one lands on top and pushes the others down. */
export const defaults = {at: 0, y: 232, items: [{app: 'mail', title: 'New lead', body: 'Can we start on Monday?', when: 'now', at: .2}, {app: 'calendar', title: 'Call booked', body: 'Tomorrow at 10:00', when: 'now', at: 1}, {app: 'instagram', title: 'New comment', body: 'Where do I get the guide?', when: 'now', at: 1.8}]};
export async function mount(el, p) {
  p = timed(defaults, p);
  const root = ui(el), W = 980, HH = 158, cards = [];
  for (const it of p.items) {
    const c = h(root, {left: 50, top: p.y, width: W, height: HH, borderRadius: 46, background: 'rgba(250,250,252,.97)', boxShadow: '0 12px 30px rgba(0,0,0,.20), 0 2px 6px rgba(0,0,0,.10)', overflow: 'hidden', transformOrigin: '50% 0'});
    const i = await appIcon(it.app, 98); set(i, {left: 30, top: 30}); c.appendChild(i);
    h(c, {left: 154, top: 30, width: 640, fontSize: 44, fontWeight: 650, lineHeight: 1.1, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis'}, esc(it.title ?? appName(it.app)));
    h(c, {left: 154, top: 84, width: 780, fontSize: 40, lineHeight: 1.15, color: '#3A3A3C', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis'}, esc(it.body));
    h(c, {right: 34, top: 36, fontSize: 32, color: '#6C6C70'}, esc(it.when ?? 'now'));
    cards.push({c, it});
  }
  return {seek(t) {
    const T = p.at + t, o = ease(span(T, p.out, .16));
    cards.forEach(({c, it}, i) => {
      const q = spring(T, it.at, 13, 9); let y = mix(-260, 0, q);
      for (let k = i + 1; k < cards.length; k++) y += (HH + 14) * Math.min(1.03, spring(T, cards[k].it.at - .04, 13, 8));
      set(c, {transform: `translateY(${y - 60 * o}px) scale(${mix(.92, 1, q)})`, opacity: span(T, it.at, .08) * (1 - o)});
    });
  }};
}
