import {timed, mix, span, ease, io, h, set, ui, spring, pic, sheetFrame, esc} from '../../kit.js';
export const meta = {duration: 2.8, live: true};
/** left, before, after: a plain picture {src}, or a sheet of a clip's frames {src, cols, w, h} that plays at fps. bg: a picture behind, or none for the dark ground. */
export const defaults = {at: 0, rightAt: 1, wipeAt: 1.6, wipe: .5, fps: 15, bg: '', labels: ['Faceless', 'Before', 'After'], left: {src: '/library/ui/instagram/assets/reels/01.jpg'}, before: {src: '/library/_shared/sample/presenter-1.jpg'}, after: {src: '/library/ui/instagram/assets/reels/02.jpg'}, frames: {left: 41, right: 27}, y: 320};
export async function mount(el, p) {
  p = timed(defaults, p);
  const root = ui(el), W = 492, H = 875;
  h(root, {left: 0, top: 0, width: 1080, height: 1920, background: 'linear-gradient(160deg,#8d9093,#3a3532 62%,#1d1a19)'});
  if (p.bg) { const bg = await pic(p.bg); set(bg, {position: 'absolute', left: 0, top: 0, width: 1080, height: 1920, objectFit: 'cover'}); root.appendChild(bg); }
  const show = (ctx, img, s, n) => { if (s.cols) return sheetFrame(ctx, img, s.cols, s.w, s.h, n, W, H); const k = Math.max(W / img.width, H / img.height), w = img.width * k, hh = img.height * k; ctx.drawImage(img, (W - w) / 2, (H - hh) / 2, w, hh); };
  const im = {}; for (const k of ['left', 'before', 'after']) im[k] = await pic(p[k].src);
  const phone = x => { const b = h(root, {left: x, top: p.y + 104, width: W, height: H, borderRadius: 54, overflow: 'hidden', background: '#111', boxShadow: '0 30px 90px rgba(0,0,0,.45)'}), c = document.createElement('canvas'); c.width = W; c.height = H; set(c, {position: 'absolute', left: 0, top: 0}); b.appendChild(c); return {b, c: c.getContext('2d')}; };
  const L = phone(38), R = phone(550);
  const lab = h(root, {left: 38 + (W - 300) / 2, top: p.y, width: 300, height: 78, borderRadius: 39, background: '#fff', textAlign: 'center', lineHeight: '76px', fontSize: 42, fontWeight: 600}, esc(p.labels[0]));
  const seg = h(root, {left: 550 + (W - 420) / 2, top: p.y, width: 420, height: 78, borderRadius: 39, background: '#E3E3E8'});
  const thumb = h(seg, {left: 5, top: 5, width: 205, height: 68, borderRadius: 34, background: '#fff', boxShadow: '0 3px 10px rgba(0,0,0,.18)'});
  h(seg, {left: 0, top: 0, width: 210, textAlign: 'center', lineHeight: '76px', fontSize: 42, fontWeight: 600}, esc(p.labels[1]));
  h(seg, {left: 210, top: 0, width: 210, textAlign: 'center', lineHeight: '76px', fontSize: 42, fontWeight: 600}, esc(p.labels[2]));
  const line = h(R.b, {left: -3, top: 0, width: 6, height: H, background: '#fff'});
  return {seek(t) {
    const T = p.at + t, a = spring(T, p.at - .02, 13, 8), b = spring(T, p.rightAt, 13, 8);
    for (const n of [L.b, lab]) set(n, {transform: `translateY(${mix(160, 0, a)}px)`, opacity: span(T, p.at - .02, .1)});
    for (const n of [R.b, seg]) set(n, {transform: `translateY(${mix(160, 0, b)}px)`, opacity: span(T, p.rightAt, .1)});
    show(L.c, im.left, p.left, Math.min(p.frames.left - 1, t * p.fps));
    const n = Math.min(p.frames.right - 1, Math.max(0, T - p.rightAt) * p.fps), q = io(span(T, p.wipeAt, p.wipe)), x = q * W;
    show(R.c, im.before, p.before, n);
    if (q > 0) { R.c.save(); R.c.beginPath(); R.c.rect(0, 0, x, H); R.c.clip(); show(R.c, im.after, p.after, n); R.c.restore(); }
    set(line, {transform: `translateX(${x}px)`, opacity: q > 0 && q < 1 ? 1 : 0});
    thumb.style.transform = `translateX(${q * 205}px)`;
  }};
}
