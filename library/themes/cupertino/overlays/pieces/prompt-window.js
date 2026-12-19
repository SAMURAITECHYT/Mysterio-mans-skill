import {timed, clamp, mix, span, ease, io, h, set, ui, sheet, txt, icon, spring, esc, MONO} from '../../kit.js';
export const meta = {duration: 8, live: true};
export const defaults = {at: 0, y: 228, rows: [{text: 'set up my project', type: [.5, 2.4]}, {text: 'make a video', type: [3, 3.6]}, {text: 'edit this video', type: [6.4, 7.1], file: [4.5, 5.8]}]};
export function mount(el, p) {
  p = timed(defaults, p);
  const root = ui(el), W = 1010, c = sheet(root, 35, p.y, W, 452, {borderRadius: 30});
  h(c, {left: 0, top: 0, width: W, height: 72, background: '#F1F1F3', borderBottom: '2px solid rgba(60,60,67,.16)', boxSizing: 'border-box'});
  ['#FF5F57', '#FEBC2E', '#28C840'].forEach((b, i) => h(c, {left: 28 + i * 42, top: 23, width: 26, height: 26, borderRadius: 13, background: b}));
  h(c, {left: 0, top: 0, width: W, textAlign: 'center', lineHeight: '70px', fontSize: 32, fontWeight: 600, color: '#4A4A4F'}, 'New chat');
  const rows = p.rows.map((r, i) => {
    const b = h(c, {left: 0, top: 82 + i * 120, width: W, height: 120});
    if (i) h(b, {left: 112, top: 0, width: W - 140, height: 2, background: 'rgba(60,60,67,.12)'});
    const num = h(b, {left: 28, top: 30, width: 60, height: 60, borderRadius: 30, background: '#1C1C1E', color: '#fff', textAlign: 'center', lineHeight: '58px', fontSize: 36, fontWeight: 700}, String(i + 1));
    const line = h(b, {left: r.file ? 206 : 112, top: 28, whiteSpace: 'pre', fontFamily: MONO, fontSize: 49, fontWeight: 600, lineHeight: '64px', letterSpacing: '-.012em', color: '#0B0B0C'});
    return {b, num, line, r};
  });
  const file = h(root, {left: 0, top: 0, width: 76, height: 96, zIndex: 20}, `<svg width="76" height="96" viewBox="0 0 76 96" style="display:block;filter:drop-shadow(0 6px 12px rgba(0,0,0,.28))"><path d="M8 2h42l22 22v64a6 6 0 0 1-6 6H8a6 6 0 0 1-6-6V8a6 6 0 0 1 6-6z" fill="#fff" stroke="#C6C6CC" stroke-width="2"/><path d="M50 2v16a6 6 0 0 0 6 6h16z" fill="#E4E4E9" stroke="#C6C6CC" stroke-width="2"/><path d="M28 24v26l21-13z" fill="#007AFF"/></svg><div style="position:absolute;left:0;top:55px;width:76px;text-align:center;font-size:26px;font-weight:700;color:#1C1C1E;letter-spacing:-.03em">.mp4</div>`);
  const cur = h(root, {left: 0, top: 0, zIndex: 21}, '<svg width="52" height="66" viewBox="0 0 26 33"><path d="M2 2v23l6-5.500 3.800 9 4.200-1.800-3.800-8.700h8.300z" fill="#000" stroke="#fff" stroke-width="2"/></svg>');
  return {seek(t) {
    const T = p.at + t, q = spring(T, p.at, 13, 8), out = ease(span(T, p.out, .14));
    const tf = `translateY(${mix(-60, 0, q) - 60 * out}px)`, op = span(T, p.at, .1) * (1 - out);
    set(c, {transform: `${tf} scale(${mix(.95, 1, q)})`, opacity: op});
    let active = 0; rows.forEach((k, i) => { if (T >= (k.r.file ?? k.r.type)[0] - .15) active = i; });
    rows.forEach((k, i) => {
      const [a, b] = k.r.type, n = Math.round(span(T, a, b - a) * k.r.text.length), caret = i === active && (n < k.r.text.length ? true : Math.floor((T - b) * 2.4) % 2 === 0);
      k.line.innerHTML = esc(k.r.text.slice(0, n)) + `<span style="display:inline-block;width:5px;height:52px;margin-left:4px;vertical-align:-9px;background:${caret ? '#007AFF' : 'transparent'}"></span>`;
      k.b.style.opacity = i <= active ? 1 : .28;
    });
    const r = rows.find(k => k.r.file);
    if (r) {
      const [a, b] = r.r.file, m = io(span(T, a, b - a - .12)), i = rows.indexOf(r), tx = 35 + 112, ty = p.y + 82 + i * 120 + 12;
      const x = mix(930, tx, m), y = mix(p.y + 200, ty, m) - Math.sin(m * Math.PI) * 40, land = spring(T, b - .12, 14, 16);
      set(file, {transform: `translate(${x}px,${y - 60 * out}px) scale(${mix(1.22, 1, T > b - .12 ? land : 0)}) rotate(${mix(7, 0, m)}deg)`, opacity: span(T, a, .08) * (1 - out)});
      set(cur, {transform: `translate(${x + 46}px,${y + 62}px)`, opacity: span(T, a, .08) * (1 - span(T, b + .1, .12)) * (1 - out)});
    } else file.style.opacity = cur.style.opacity = 0;
  }};
}
