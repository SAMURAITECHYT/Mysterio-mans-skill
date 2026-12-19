import {timed, clamp, mix, span, ease, io, h, set, ui, sheet, spring, pic, appIcon, esc, hash, IOS} from '../../kit.js';
export const meta = {duration: 9.3, live: true};
/** posts: [second, how many posts are on the grid]; perDay of them make a day. levels: [second, columns], like pinching out in Photos.
 * full: true fills the frame edge to edge (use it as a cutaway); tiles are then 3:4 and a soft dark foot keeps captions readable. ratio: tile height / width. */
export const defaults = {at: 0, y: 225, height: 600, tiles: ['/library/ui/instagram/assets/reels/01.jpg', '/library/_shared/sample/presenter-1.jpg', '/library/ui/instagram/assets/reels/02.jpg', '/library/_shared/sample/presenter-4.jpg', '/library/ui/instagram/assets/reels/03.jpg', '/library/_shared/sample/presenter-2.jpg', '/library/ui/instagram/assets/reels/04.jpg', '/library/_shared/sample/presenter-5.jpg', '/library/_shared/sample/presenter-3.jpg', '/library/_shared/sample/presenter-6.jpg'], posts: [[0, 0], [3, 8], [6, 60], [9, 730]], levels: [[0, 3], [5, 5, .35], [6.5, 10, .35], [7.5, 17, .35], [8.2, 26, .4]], perDay: 2, pills: [], end: {day: 'Day 365', posts: '730+ posts', at: 9}, full: false, ratio: null, pillY: null};
export async function mount(el, p) {
  p = timed(defaults, p);
  const root = ui(el), FULL = !!p.full, W = FULL ? 1080 : 980, HEAD = FULL ? 412 : 142, TALL = FULL ? 1920 : p.height, GH = TALL - HEAD, R = p.ratio ?? (FULL ? 4 / 3 : 1);
  const c = FULL ? sheet(root, 0, 0, W, TALL, {borderRadius: 0, boxShadow: 'none'}) : sheet(root, 50, p.y, W, p.height);
  const bar = h(c, {left: 0, top: FULL ? 232 : 0, width: FULL ? 980 : W, height: 142, transformOrigin: '0 0', transform: FULL ? 'translateX(20px) scale(1.06)' : 'none'});
  h(bar, {left: 32, top: 22, width: 98, height: 98, borderRadius: 49, background: 'linear-gradient(45deg,#F9CE34,#EE2A7B,#6228D7)'});
  h(bar, {left: 38, top: 28, width: 86, height: 86, borderRadius: 43, background: '#E4E4E9', border: '5px solid #fff', boxSizing: 'border-box', overflow: 'hidden'}, '<svg width="76" height="76" viewBox="0 0 76 76"><circle cx="38" cy="30" r="14" fill="#B4B4BC"/><ellipse cx="38" cy="70" rx="28" ry="22" fill="#B4B4BC"/></svg>');
  const day = h(bar, {left: 158, top: 34, fontSize: 64, fontWeight: 750, lineHeight: 1.15, whiteSpace: 'nowrap', transformOrigin: '0 50%', letterSpacing: '-.025em'});
  const num = h(bar, {right: 36, top: 44, fontSize: 50, fontWeight: 600, lineHeight: 1.15, whiteSpace: 'nowrap', transformOrigin: '100% 50%', color: '#3A3A3C'});
  num.style.left = 'auto';
  const cv = document.createElement('canvas'); cv.width = W; cv.height = GH; set(cv, {position: 'absolute', left: 0, top: HEAD}); c.appendChild(cv);
  const g = cv.getContext('2d'), imgs = await Promise.all(p.tiles.map(pic));
  // each level's tiles, drawn once at their own size
  const cols = [...new Set(p.levels.map(l => l[1]))], sprites = {};
  for (const k of cols) { const s = Math.ceil(W / k), sh = Math.ceil(W / k * R); sprites[k] = imgs.map(i => { const a = document.createElement('canvas'); a.width = s; a.height = sh; const x = a.getContext('2d'); x.imageSmoothingQuality = 'high'; const side = i.width * .94; x.drawImage(i, (i.width - side) / 2, i.height * .10, side, side * R, 0, 0, s, sh); return a; }); }
  const seq = []; for (let i = 0; i < 800; i++) { let k = i < imgs.length ? i : Math.floor(hash(i, 5) * imgs.length); while (seq.slice(-3).includes(k)) k = (k + 1) % imgs.length; seq.push(k); }
  const order = i => seq[i % 800];
  const count = T => { const a = p.posts; if (T <= a[0][0]) return a[0][1]; for (let i = 1; i < a.length; i++) if (T < a[i][0]) { const q = (T - a[i - 1][0]) / (a[i][0] - a[i - 1][0]), u = a[i - 1][1], v = a[i][1]; return v > 100 && u > 0 ? u * Math.pow(v / u, q) : u + (v - u) * q; } return a[a.length - 1][1]; };
  const grid = (k, tile, n, alpha) => {
    if (alpha <= 0) return;
    const th = tile * R, rows = Math.ceil(n / k), full = rows * th, y0 = -Math.max(0, full - GH), gap = Math.max(1, tile * .012);
    g.globalAlpha = alpha;
    const r0 = Math.max(0, Math.floor(-y0 / th)), r1 = Math.ceil((GH - y0) / th), vis = Math.ceil(W / tile);
    for (let r = r0; r < r1; r++) for (let x = 0; x < Math.min(k, vis); x++) {
      const i = r * k + x, X = x * tile, Y = y0 + r * th;
      g.fillStyle = '#ECECF0'; g.fillRect(X + gap, Y + gap, tile - 2 * gap, th - 2 * gap);
      const q = clamp(n - i); if (q <= 0) continue;
      const z = tile > 100 ? mix(.72, 1, ease(q * 2.2)) : 1, d = (tile - 2 * gap) * z, e = (th - 2 * gap) * z;
      g.drawImage(sprites[k][order(i)], X + (tile - d) / 2, Y + (th - e) / 2, d, e);
    }
    g.globalAlpha = 1;
  };
  if (FULL) h(root, {left: 0, top: 1150, width: 1080, height: 770, background: 'linear-gradient(to bottom, rgba(0,0,0,0) 0%, rgba(0,0,0,.6) 42%, rgba(0,0,0,.78) 100%)'});
  const pills = []; for (const q of p.pills) { const im = await appIcon(q.icon, 60), b = h(root, {left: q.x, top: p.pillY ?? (FULL ? 1046 : p.y + p.height - 112), width: q.w, height: 88, borderRadius: 44, background: '#fff', boxShadow: '0 12px 36px rgba(0,0,0,.34)'}); set(im, {left: 14, top: 14}); b.appendChild(im); h(b, {left: 90, top: 0, lineHeight: '86px', fontSize: 42, fontWeight: 650, whiteSpace: 'nowrap'}, esc(q.text)); pills.push({b, q}); }
  return {seek(t) {
    const T = p.at + t, q = spring(T, p.at, 13, 8), out = ease(span(T, p.out, .14));
    if (!FULL) set(c, {transform: `translateY(${mix(-80, 0, q)}px) scale(${mix(.95, 1, q)})`, opacity: span(T, p.at, .1) * (1 - out)});
    const n = count(T); g.clearRect(0, 0, W, GH); g.fillStyle = '#fff'; g.fillRect(0, 0, W, GH);
    let L = 0; for (let i = 1; i < p.levels.length; i++) if (T >= p.levels[i][0]) L = i;
    const k = p.levels[L][1], prev = L ? p.levels[L - 1][1] : k, D = p.levels[L][2] ?? .3, z = L ? io(span(T, p.levels[L][0], D)) : 1;
    if (z < 1) { grid(prev, mix(W / prev, W / k, z), n, 1); grid(k, mix(W / prev, W / k, z), n, z); } else grid(k, W / k, n, 1);
    const done = T >= p.end.at, posts = Math.floor(n + .5), d = Math.max(1, Math.ceil(posts / p.perDay)), s = done ? 1 + .16 * Math.exp(-9 * (T - p.end.at)) : 1;
    day.textContent = done ? p.end.day : 'Day ' + d; num.textContent = done ? p.end.posts : posts === 1 ? '1 post' : posts + ' posts';
    day.style.transform = num.style.transform = `scale(${s})`;
    for (const {b, q: r} of pills) set(b, {transform: `translateY(${mix(50, 0, spring(T, r.at, 12, 11))}px) scale(${mix(.8, 1, spring(T, r.at, 12, 11))})`, opacity: span(T, r.at, .08) * (1 - span(T, r.out, .12)) * (1 - out)});
  }};
}
