// The Cupertino theme's kit: white phone and desktop cards drawn in code, with the system's own type and spring motion.
//
// A piece imports from here (`import {ui, sheet, txt, spring} from '../../kit.js'`) so that every card shares one
// palette, one shadow and one way of arriving. Colours and fonts come from theme.json; SYS holds the few interface
// colours a real app never changes (the alert's red, a link's blue).
//
// Pieces are HTML: a 1080x1920 root scaled to fit its host. seek(t) only sets styles from t: no timers, and no
// randomness except hash(), which is seeded.
import THEME from './theme.json' with {type: 'json'};

export const W = 1080, H = 1920;
/** Keep words and faces inside this box: the apps cover the rest with their own buttons and captions. */
export const SAFE = {left: 70, top: 250, right: 1010, bottom: 1440};

/** The theme's colours by name (theme.json "colors"), plus the roles every theme has (theme.json "look"). */
export const C = {...THEME.colors, surface: THEME.look.surface, ink: THEME.look.ink, dim: THEME.look.dim, line: THEME.look.line, accent: THEME.look.accent, accent2: THEME.look.accent2};
/** The theme's fonts as CSS font-family values (theme.json "fonts"). */
export const F = Object.fromEntries(Object.entries(THEME.fonts).map(([role, family]) => [role, `"${family}"`]));
export const RADIUS = THEME.look.radius ?? 24;

// ---------------------------------------------------------------- motion: pure functions of time
export const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
export const mix = (a, b, q) => a + (b - a) * q;
/** 0 before `at`, 1 after `at + d`, a straight line between. */
export const span = (t, at, d) => (d > 0 ? clamp((t - at) / d) : t >= at ? 1 : 0);
export const ease = x => 1 - Math.pow(1 - clamp(x), 3);
export const io = x => { x = clamp(x); return x < .5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2; };
/** Overshoots a little, then settles. */
export const back = (x, c = 1.5) => { x = clamp(x); const y = x - 1; return 1 + (c + 1) * y * y * y + c * y * y; };
/** The same "random" number for the same n and seed, every frame and every render. */
export const hash = (n, seed = 0) => { const x = Math.sin(n * 127.1 + seed * 311.7 + 74.7) * 43758.5453; return x - Math.floor(x); };

// ---------------------------------------------------------------- building
export const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[c]));
/** A positioned element inside `parent`. Numbers in `css` are pixels. */
export function h(parent, css = {}, html = null) {
  const node = document.createElement('div');
  node.style.position = 'absolute';
  set(node, css);
  if (html != null) node.innerHTML = html;
  parent.appendChild(node);
  return node;
}
const UNITLESS = new Set(['opacity', 'zIndex', 'fontWeight', 'lineHeight', 'flex', 'scale']);
export function set(node, css) {
  for (const [key, value] of Object.entries(css)) node.style[key] = typeof value === 'number' && !UNITLESS.has(key) ? `${value}px` : value;
  return node;
}

/**
 * The piece's root: a 1080x1920 stage scaled to fit `el`, on the theme's surface (or see-through with `clear`, for
 * a piece drawn over footage). Draw into what it returns, in frame pixels.
 */
export function stage(el, {clear = false, background = C.surface} = {}) {
  if (getComputedStyle(el).position === 'static') el.style.position = 'relative';
  el.style.overflow = 'hidden';
  el.style.background = clear ? 'transparent' : background;
  const root = document.createElement('div');
  set(root, {position: 'absolute', left: '50%', top: '50%', width: W, height: H, transformOrigin: '50% 50%', boxSizing: 'border-box', color: C.ink, fontFamily: F.body ?? F.head});
  el.appendChild(root);
  // A host that has no size yet (a page still laying out) is taken to be the frame itself.
  const fit = () => { const scale = Math.min((el.clientWidth || W) / W, (el.clientHeight || H) / H); root.style.transform = `translate(-50%,-50%) scale(${scale})`; };
  fit();
  const observer = new ResizeObserver(fit);
  observer.observe(el);
  el.__dispose = () => observer.disconnect();
  return root;
}

// ---------------------------------------------------------------- the phone and desktop look
/** The system's own type on a Mac, and the bundled Inter everywhere else (a worker in a container has no San Francisco). */
export const SF = '-apple-system, "SF Pro Display", "SF Pro Text", Inter, sans-serif';
export const MONO = 'ui-monospace, "SF Mono", "JetBrains Mono", monospace';
export const IOS = {blue: C.blue, red: C.red, green: C.green, yellow: '#D99A00', grey: '#6C6C70', line: 'rgba(60,60,67,.2)', bg: '#F2F2F7', igBlue: '#0095F6', skeleton: '#E4E4E9'};
/** iOS spring: 0 before `at`, passes 1 slightly, settles. */
export const spring = (T, at, k = 14, w = 11) => { const x = T - at; return x <= 0 ? 0 : 1 - Math.exp(-k * x) * Math.cos(w * x); };
/** Opacity in and out around [a, b]. */
export const inout = (T, a, b, di = .12, dout = .14) => Math.min(span(T, a, di), 1 - span(T, b - dout, dout));
export const ui = el => { const r = stage(el, {clear: true}); r.style.fontFamily = SF; r.style.letterSpacing = '-.012em'; r.style.color = '#000'; return r; };
export const SHADOW = '0 26px 80px rgba(0,0,0,.30), 0 3px 12px rgba(0,0,0,.14)';
export const sheet = (root, x, y, w, hh, css = {}) => h(root, {left: x, top: y, width: w, height: hh, background: '#FFFFFF', borderRadius: 48, boxShadow: SHADOW, overflow: 'hidden', ...css});
export const txt = (p, x, y, s, size, css = {}) => h(p, {left: x, top: y, fontSize: size, lineHeight: 1.15, whiteSpace: 'nowrap', ...css}, esc(s));
const svg = (size, body, {sw = 2, color = '#000', fill = 'none', box = 24} = {}) => `<svg width="${size}" height="${size}" viewBox="0 0 ${box} ${box}" fill="${fill}" stroke="${color}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round" style="display:block">${body}</svg>`;
export const icon = {
  heart: (s, o) => svg(s, '<path d="M12 20.6C6.2 16.4 2.8 13.1 2.8 8.9 2.8 6 5 3.9 7.6 3.9c1.8 0 3.4 1 4.4 2.7 1-1.7 2.6-2.7 4.4-2.7 2.6 0 4.8 2.1 4.8 5 0 4.2-3.4 7.5-9.2 11.7z"/>', o),
  comment: (s, o) => svg(s, '<path d="M20.7 17A9.8 9.8 0 1 0 17 20.6L22 22z"/>', o),
  repost: (s, o) => svg(s, '<path d="M4 11V9a3 3 0 0 1 3-3h12M16 2.8 19.4 6 16 9.2M20 13v2a3 3 0 0 1-3 3H5M8 14.8 4.6 18 8 21.2"/>', o),
  send: (s, o) => svg(s, '<path d="M22 3 9.2 10.1M11.7 20.3 22 3.1H2l7.2 7z"/>', o),
  bookmark: (s, o) => svg(s, '<path d="M20 21l-8-7.6L4 21V3h16z"/>', o),
  more: (s, o) => svg(s, '<circle cx="5" cy="12" r="1.2" fill="currentColor"/><circle cx="12" cy="12" r="1.2" fill="currentColor"/><circle cx="19" cy="12" r="1.2" fill="currentColor"/>', o),
  chevron: (s, o) => svg(s, '<path d="M15 4 7 12l8 8"/>', o),
  share: (s, o) => svg(s, '<path d="M8.5 9H6v12h12V9h-2.500M12 15V2.500M8.300 6 12 2.300 15.700 6"/>', o),
  trash: (s, o) => svg(s, '<path d="M4 6.500h16M9 6V3.500h6V6M6 6.500 7 21h10l1-14.500M10 10.500v6.500M14 10.500v6.500"/>', o),
  eyeoff: (s, o) => svg(s, '<path d="M3 3l18 18M10 5.300A10 10 0 0 1 12 5c5 0 8.500 4 10 7a15 15 0 0 1-3 4M6.500 6.800A15 15 0 0 0 2 12c1.500 3 5 7 10 7 1.600 0 3-.4 4.300-1M9.800 9.900a3 3 0 0 0 4.200 4.200"/>', o),
  check: (s, o) => svg(s, '<path d="M5 12.800 10 17.500 19.500 7"/>', o),
  up: (s, o) => svg(s, '<path d="M12 20V4.500M5 11.200 12 4.300l7 6.900"/>', o),
  camera: (s, o) => svg(s, '<path d="M3 8.500a2.500 2.500 0 0 1 2.500-2.500h2L9 3.500h6L16.500 6h2A2.500 2.500 0 0 1 21 8.500v9a2.500 2.500 0 0 1-2.500 2.500h-13A2.500 2.500 0 0 1 3 17.500z"/><circle cx="12" cy="13" r="4"/>', o),
  triangle: (s, o) => svg(s, '<path d="M9 5.500 18 12 9 18.500z"/>', o),
};
/** A picture decoded before the piece is ready, so no frame is drawn without it. */
export const pic = async src => { const i = new Image(); i.src = src; await i.decode(); return i; };
/** The grey dot iOS draws in a screen recording where a finger is. */
export function touch(root) {
  const dot = h(root, {left: 0, top: 0, width: 96, height: 96, marginLeft: -48, marginTop: -48, borderRadius: 48, background: 'rgba(70,70,76,.34)', border: '3px solid rgba(255,255,255,.75)', boxSizing: 'border-box', boxShadow: '0 4px 18px rgba(0,0,0,.25)', opacity: 0, zIndex: 50});
  return (x, y, press, o) => set(dot, {transform: `translate(${x}px,${y}px) scale(${1 - .24 * press})`, opacity: o});
}
/** One frame of a clip kept as a sheet of pictures (cols wide, w x h each). */
export const sheetFrame = (ctx, img, cols, w, hh, n, dw, dh) => { n = Math.max(0, Math.floor(n)); ctx.drawImage(img, n % cols * w, Math.floor(n / cols) * hh, w, hh, 0, 0, dw, dh); };

// ---------------------------------------------------------------- time
/**
 * A piece's props with its way out worked out. `at` is when the card arrives (0 = the start of the overlay); every
 * other cue is on the same clock, so cues may be written in video seconds when `at` is the overlay's own start.
 * `out` is when it leaves: as given, or just before the overlay ends (the player passes `life`), or never.
 */
export function timed(defaults, props) {
  const p = {...defaults, ...props};
  p.out = p.out ?? (p.life ? p.at + Math.max(.2, p.life - .18) : 99);
  return p;
}
/** How every card arrives and leaves: drops in on a spring, lifts away. */
export const arrive = (node, T, p) => { const q = spring(T, p.at, 13, 8), o = ease(span(T, p.out, .14)); set(node, {transform: `translateY(${mix(-70, 0, q) - 50 * o}px) scale(${mix(.94, 1, q)})`, opacity: span(T, p.at, .1) * (1 - o)}); };
/** Text with its *marked* words wrapped in `open` and `close`. */
export const marked = (s, open, close = '</span>') => esc(s).replace(/\*([^*]+)\*/g, (_, w) => open + w + close);

// ---------------------------------------------------------------- app icons, drawn in code
// The marks belong to their owners: show one only when the video is about that app.
const NOTE = 'M4 -27V12A12 12 0 1 1 -8 0M4 -27C5 -16 12 -10 22 -9';
const APPS = {
  instagram: ['Instagram', 'url(#g)', '<rect x="-25" y="-25" width="50" height="50" rx="15" fill="none" stroke="#fff" stroke-width="6"/><circle r="11.6" fill="none" stroke="#fff" stroke-width="6"/><circle cx="14.6" cy="-14.6" r="3.8" fill="#fff"/>'],
  tiktok: ['TikTok', '#010101', `<g fill="none" stroke-width="8.4"><path d="${NOTE}" stroke="#25F4EE" transform="translate(-2.6 -2)"/><path d="${NOTE}" stroke="#FE2C55" transform="translate(2.6 2)"/><path d="${NOTE}" stroke="#fff"/></g>`],
  youtube: ['YouTube', '#FFFFFF', '<rect x="-34" y="-24" width="68" height="48" rx="13" fill="#FF0033"/><path d="M-8 -13 15 0 -8 13z" fill="#fff"/>'],
  x: ['X', '#000000', '<path d="M-25 -25H-11.5L25 25H11.5Z" fill="none" stroke="#fff" stroke-width="5.2" stroke-linejoin="round"/><path d="M22 -26 3.4 -5M-4 5-23 26" fill="none" stroke="#fff" stroke-width="5.6"/>'],
  linkedin: ['LinkedIn', '#0A66C2', '<g fill="#fff" transform="translate(-1 -1)"><circle cx="-18.5" cy="-20" r="6.4"/><path d="M-23.6-9h10.200V24h-10.200zM-6.500-9H3.200v4.600C5-7.600 9-10 14-10 23.500-10 26.500-4 26.500 5V24H16.400V7c0-5-1.200-8-5.400-8C6-1 3.600 2 3.600 8V24H-6.500z"/></g>'],
  facebook: ['Facebook', '#1877F2', '<path d="M-5.500 37V7H-17V-6.500h11.500V-14C-5.500-27 2-33 13.500-33c4.500 0 8 .4 9.500.7V-20h-7.500C9.500-20 8.500-17 8.500-13v6.500H22L20 7H8.500v30z" fill="#fff"/>'],
  messages: ['Messages', 'linear-gradient(#5BF675,#0CBD2A)', '<path d="M0-27c17 0 30 10.500 30 24S17 21 0 21c-3 0-6-.3-8.700-1C-13 24-20 27-25 27c3-3 4.500-7 4.500-11C-26.500 12-30 5-30-3c0-13.500 13-24 30-24z" fill="#fff"/>'],
  mail: ['Mail', 'linear-gradient(#1E9BFF,#0A5BF0)', '<rect x="-31" y="-21" width="62" height="42" rx="8" fill="#fff"/><path d="M-28-17 0 5 28-17" fill="none" stroke="#1570F0" stroke-width="4" stroke-linejoin="round"/>'],
  calendar: ['Calendar', '#FFFFFF', '<rect x="-50" y="-50" width="100" height="30" fill="#FF3B30"/><text y="32" text-anchor="middle" font-size="52" font-weight="500" fill="#111">17</text>'],
  notes: ['Notes', '#FFFFFF', '<rect x="-50" y="-50" width="100" height="28" fill="#FFCC00"/><path d="M-32-4h64M-32 14h64M-32 32h40" stroke="#C7C7CC" stroke-width="5" stroke-linecap="round"/>'],
};
/** The name under an app's icon, for an app the kit draws. */
export const appName = id => APPS[id]?.[0] ?? '';
let serial = 0;
/** An app icon `size` pixels square: one the kit draws (`instagram`, `tiktok`, `youtube`, `x`, `linkedin`, `facebook`, `messages`, `mail`, `calendar`, `notes`), or any picture by its path. `inset`: the share of the tile a picture fills (a logo with no tile of its own sits on white). */
export async function appIcon(app, size, {inset = 1} = {}) {
  const box = document.createElement('div');
  set(box, {position: 'absolute', left: 0, top: 0, width: size, height: size, borderRadius: size * .225, overflow: 'hidden', background: '#fff'});
  const own = APPS[app];
  if (own) {
    const id = `cup-ig-${serial++}`, plain = own[1].startsWith('url') || own[1].startsWith('linear');
    if (own[1].startsWith('linear')) box.style.background = own[1];
    box.innerHTML = `<svg width="${size}" height="${size}" viewBox="-50 -50 100 100" style="display:block;position:absolute;left:0;top:0;font-family:${SF.replace(/"/g, "'")}">${own[1].startsWith('url') ? `<defs><radialGradient id="${id}" cx="30%" cy="107%" r="130%"><stop offset="0" stop-color="#FFDD55"/><stop offset=".1" stop-color="#FFDD55"/><stop offset=".45" stop-color="#FF543E"/><stop offset=".75" stop-color="#C837AB"/><stop offset="1" stop-color="#5B4FE9"/></radialGradient></defs><rect x="-50" y="-50" width="100" height="100" fill="url(#${id})"/>` : plain ? '' : `<rect x="-50" y="-50" width="100" height="100" fill="${own[1]}"/>`}${own[2]}</svg>`;
  } else {
    const i = await pic(app), k = size * inset;
    set(i, {position: 'absolute', left: (size - k) / 2, top: (size - k) / 2, width: k, height: k, objectFit: 'cover'});
    box.appendChild(i);
  }
  return box;
}

// ---------------------------------------------------------------- full-frame title cards
/**
 * The ground of a title card (text/): black like a keynote stage, or `ground: 'light'`. Unlike ui() it fills its host
 * at any shape from square to 9:16. Draw in `w` x `h` pixels; `mid` is the middle of the safe area.
 */
export function slide(el, p) {
  if (getComputedStyle(el).position === 'static') el.style.position = 'relative';
  const light = p.ground === 'light', W0 = 1080, hh = Math.round(W0 * Math.max(.6, Math.min(16 / 9, (el.clientHeight || H) / (el.clientWidth || W))));
  set(el, {overflow: 'hidden', background: light ? C.paper : C.night});
  const root = h(el, {left: 0, top: 0, width: W0, height: hh, transformOrigin: '0 0', color: light ? C.ink : '#FFFFFF', fontFamily: SF, letterSpacing: '-.022em', textAlign: 'center'});
  h(root, {left: 0, top: 0, width: W0, height: hh, background: light ? 'radial-gradient(120% 60% at 50% 42%,#FFFFFF,rgba(255,255,255,0))' : 'radial-gradient(90% 42% at 50% 42%,#1B1B20,rgba(0,0,0,0))'});
  const fit = () => { root.style.transform = `scale(${(el.clientWidth || W0) / W0})`; };
  fit();
  const observer = new ResizeObserver(fit); observer.observe(el); el.__dispose = () => observer.disconnect();
  return {root, w: W0, h: hh, tall: hh > 1500, mid: hh > 1500 ? 820 : hh / 2, dim: light ? C.dim : '#98989D', accent: light ? C.blue : '#2997FF', light};
}
/** Words that rise out of a soft blur one after another. Returns seek(t, at, step). `size` shrinks until the block fits `w` x `max`. */
export function words(root, s, {x, y, w, max, size, weight = 700, color = 'inherit', accent, lineHeight = 1.06, anchor = 'middle', align = 'center'}) {
  const box = h(root, {left: x, top: 0, width: w, fontSize: size, fontWeight: weight, lineHeight, color, textAlign: align, textWrap: 'balance'});
  box.innerHTML = s.map(line => `<div>${line.map(([word, hot]) => `<span style="display:inline-block;white-space:pre${hot ? `;color:${accent}` : ''}">${esc(word)}</span>`).join(' ')}</div>`).join('');
  let z = size; while (z > 24 && (box.offsetHeight > max || box.scrollWidth > w + 1)) box.style.fontSize = `${z -= 4}px`;
  const height = box.offsetHeight; box.style.top = `${anchor === 'middle' ? y - height / 2 : y}px`;
  const spans = [...box.querySelectorAll('span')];
  return {box, height, count: spans.length, seek(t, at = 0, step = .07) { spans.forEach((n, i) => { const q = ease(span(t, at + i * step, .5)); set(n, {opacity: q, transform: `translateY(${(1 - q) * .32}em)`, filter: q < 1 ? `blur(${(1 - q) * .16}em)` : 'none'}); }); }};
}
/** A line as [word, is it the accent] pairs: accents are *marked* words, or any word in `emphasis` (case ignored). */
export function tokens(s, emphasis = []) {
  const hot = new Set([].concat(emphasis).flatMap(e => String(e).toLowerCase().split(/\s+/)).filter(Boolean)), bare = w => w.toLowerCase().replace(/[^\p{L}\p{N}'%$]/gu, '');
  let on = false;
  return String(s ?? '').split(/\s+/).filter(Boolean).map(w => { const a = w.startsWith('*'), z = /\*[^\p{L}\p{N}]*$/u.test(w); if (a) on = true; const pair = [w.replace(/\*/g, ''), on || hot.has(bare(w))]; if (z) on = false; return pair; });
}
