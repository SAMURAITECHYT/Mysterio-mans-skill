import {timed, arrive, span, ease, h, set, ui, sheet, txt, icon, spring, touch, mix, esc, IOS} from '../../kit.js';
export const meta = {duration: 4, live: true};
/** items: [{text, at}]: `at` is when it gets ticked (leave it out for one that stays open). finger: a touch dot does the ticking. */
export const defaults = {at: 0, y: 228, title: 'This week', color: '', finger: true, items: [{text: 'Pick one idea', at: 1}, {text: 'Record it once', at: 1.8}, {text: 'Post it everywhere', at: 2.6}]};
export function mount(el, p) {
  p = timed(defaults, p);
  const tint = p.color || IOS.blue, root = ui(el), W = 920, R = 96, c = sheet(root, 80, p.y, W, 128 + p.items.length * R + 14);
  txt(c, 44, 30, p.title, 64, {fontWeight: 750, color: tint, letterSpacing: '-.025em'});
  const left = h(c, {right: 44, top: 34, fontSize: 58, fontWeight: 700, color: tint});
  const rows = p.items.map((it, i) => {
    const y = 128 + i * R; if (i) h(c, {left: 128, top: y, width: W - 128, height: 2, background: 'rgba(60,60,67,.13)'});
    h(c, {left: 46, top: y + 20, width: 56, height: 56, borderRadius: 28, border: '4px solid #C7C7CC', boxSizing: 'border-box'});
    const on = h(c, {left: 46, top: y + 20, width: 56, height: 56, borderRadius: 28, background: tint}, `<div style="position:absolute;left:9px;top:9px">${icon.check(38, {color: '#fff', sw: 3.2})}</div>`);
    const text = h(c, {left: 128, top: y + 20, fontSize: 46, lineHeight: 1.2, whiteSpace: 'nowrap'}, esc(it.text));
    return {it, on, text, x: 80 + 74, y: p.y + y + 48};
  });
  const dot = p.finger ? touch(root) : null, taps = rows.filter(r => r.it.at != null);
  return {seek(t) {
    const T = p.at + t; arrive(c, T, p);
    let open = rows.length;
    for (const r of rows) { const a = r.it.at ?? 1e9, q = spring(T, a, 13, 12); if (T >= a) open--; set(r.on, {transform: `scale(${T < a ? 0 : mix(.4, 1, q)})`}); r.text.style.color = span(T, a, .2) > .5 ? '#8E8E93' : '#111'; }
    left.textContent = String(open);
    if (dot && taps.length) {
      let x = taps[0].x + 120, y = taps[0].y + 170, press = 0; const a0 = taps[0].it.at, m = ease(span(T, a0 - .35, .3)); x = mix(x, taps[0].x, m); y = mix(y, taps[0].y, m);
      for (let i = 1; i < taps.length; i++) { const a = taps[i - 1].it.at, d = taps[i].it.at - a, k = ease(span(T, a + d * .3, d * .55)); x = mix(x, taps[i].x, k); y = mix(y, taps[i].y, k); }
      for (const r of taps) press = Math.max(press, span(T, r.it.at - .04, .04) * (1 - span(T, r.it.at + .05, .08)));
      dot(x, y, press, span(T, a0 - .35, .1) * (1 - span(T, taps[taps.length - 1].it.at + .2, .14)) * (1 - span(T, p.out, .1)));
    }
  }};
}
