import {timed, mix, span, ease, h, set, ui, sheet, spring, esc, IOS} from '../../kit.js';
export const meta = {duration: 3.4, live: true};
/** A desktop search: the question is typed, the answers drop out under it, one is chosen. results: [{title, sub}]; pick: which one lights up (null for none). */
export const defaults = {at: 0, y: 228, query: 'how to post every day', type: [.35, 1.5], resultsAt: 1.7, pickAt: 2.4, pick: 0, results: [{title: 'Batch one afternoon a week', sub: 'Guide'}, {title: 'One idea, five posts', sub: 'Note'}, {title: 'Let a tool schedule it', sub: 'Shortcut'}]};
export function mount(el, p) {
  p = timed(defaults, p);
  const root = ui(el), W = 980, HEAD = 132, R = 104, FULL = HEAD + p.results.length * R + (p.results.length ? 22 : 0), c = sheet(root, 50, p.y, W, HEAD, {borderRadius: 44, background: 'rgba(250,250,252,.98)'});
  h(c, {left: 38, top: 38}, '<svg width="56" height="56" viewBox="0 0 56 56" fill="none" stroke="#6C6C70" stroke-width="5.500" stroke-linecap="round"><circle cx="24" cy="24" r="17"/><path d="M37 37 50 50"/></svg>');
  const line = h(c, {left: 118, top: 0, lineHeight: `${HEAD - 4}px`, fontSize: 56, fontWeight: 500, whiteSpace: 'pre', letterSpacing: '-.02em'});
  line.textContent = p.query; const size = Math.min(56, 56 * (W - 170) / Math.max(1, line.offsetWidth)); line.style.fontSize = `${size}px`;
  h(c, {left: 0, top: HEAD - 2, width: W, height: 2, background: 'rgba(60,60,67,.14)'});
  const rows = p.results.map((r, i) => {
    const b = h(c, {left: 18, top: HEAD + 10 + i * R, width: W - 36, height: R - 8, borderRadius: 26}), bg = h(b, {left: 0, top: 0, width: W - 36, height: R - 8, borderRadius: 26, background: IOS.blue, opacity: 0});
    const a = h(b, {left: 30, top: 21, width: 690, fontSize: 45, lineHeight: 1.2, fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis'}, esc(r.title)), s = h(b, {right: 30, top: 27, fontSize: 35, color: '#6C6C70'}, esc(r.sub ?? ''));
    return {b, bg, a, s};
  });
  return {seek(t) {
    const T = p.at + t, q = spring(T, p.at, 13, 8), o = ease(span(T, p.out, .14)), open = spring(T, p.resultsAt, 13, 8);
    set(c, {transform: `translateY(${-40 * o}px) scale(${mix(.94, 1, q)})`, opacity: span(T, p.at, .1) * (1 - o), height: mix(HEAD, FULL, Math.min(1.01, open))});
    const n = Math.round(span(T, p.type[0], p.type[1] - p.type[0]) * p.query.length), caret = n < p.query.length || Math.floor(T * 2.2) % 2 === 0;
    line.innerHTML = `${n ? esc(p.query.slice(0, n)) : ''}<span style="display:inline-block;width:5px;height:1.05em;margin-left:3px;vertical-align:-.16em;background:${caret && T < p.resultsAt + .2 ? IOS.blue : 'transparent'}"></span>${n ? '' : '<span style="color:#A1A1A6">Search</span>'}`;
    rows.forEach((r, i) => { const a = ease(span(T, p.resultsAt + .06 + i * .07, .22)), hot = i === p.pick ? span(T, p.pickAt, .07) : 0; set(r.b, {opacity: a, transform: `translateY(${mix(20, 0, a)}px)`}); r.bg.style.opacity = hot; r.a.style.color = hot > .5 ? '#fff' : '#111'; r.s.style.color = hot > .5 ? 'rgba(255,255,255,.85)' : '#6C6C70'; });
  }};
}
