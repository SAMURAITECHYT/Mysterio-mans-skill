// The Healthcare theme's drawing kit: crisp clinical cards, semantic status colours, ECG/ring SVG helpers,
// and calm deterministic motion. Colours and fonts come from theme.json (single source of truth).
import THEME from './theme.json' with {type: 'json'};

export const W = 1080, H = 1920;
export const SAFE = {left: 64, top: 220, right: 1016, bottom: 1470};

export const C = {
  ...THEME.colors,
  surface: THEME.look.surface,
  ink: THEME.look.ink,
  dim: THEME.look.dim,
  line: THEME.look.line,
  accent: THEME.look.accent,
  accent2: THEME.look.accent2,
};
export const F = Object.fromEntries(Object.entries(THEME.fonts).map(([role, family]) => [role, `"${family}"`]));
export const BODY = `${F.body}, Inter, -apple-system, sans-serif`;
export const MONO = `${F.mono}, "JetBrains Mono", ui-monospace, monospace`;
export const RADIUS = THEME.look.radius ?? 28;
export const SHADOW = '0 20px 60px rgba(11,22,32,.16), 0 2px 10px rgba(11,22,32,.08)';

// ---------------------------------------------------------------- pure motion helpers
export const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
export const mix = (a, b, q) => a + (b - a) * q;
export const span = (t, at, d) => (d > 0 ? clamp((t - at) / d) : t >= at ? 1 : 0);
export const ease = x => 1 - Math.pow(1 - clamp(x), 3);
export const io = x => { x = clamp(x); return x < .5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2; };
export const hash = (n, seed = 0) => { const x = Math.sin(n * 127.1 + seed * 311.7 + 74.7) * 43758.5453; return x - Math.floor(x); };

// ---------------------------------------------------------------- safe DOM helpers
export const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[c]));
const UNITLESS = new Set(['opacity', 'zIndex', 'fontWeight', 'lineHeight', 'flex', 'scale']);
export function set(node, css) {
  for (const [key, value] of Object.entries(css)) node.style[key] = typeof value === 'number' && !UNITLESS.has(key) ? `${value}px` : value;
  return node;
}
/** Creates a positioned element with plain text content (never parses untrusted props as HTML). */
export function h(parent, css = {}, text = null) {
  const node = document.createElement('div');
  node.style.position = 'absolute';
  set(node, css);
  if (text != null) node.textContent = String(text);
  parent.appendChild(node);
  return node;
}
/** Creates a positioned element from trusted internal SVG markup only. */
export function rawSvg(parent, css, markup) {
  const node = document.createElement('div');
  node.style.position = 'absolute';
  set(node, css);
  node.innerHTML = markup;
  parent.appendChild(node);
  return node;
}
export function fit(text, maxWidth, baseSize, minSize = 36, ratio = 0.56) {
  const len = Math.max(1, String(text ?? '').length);
  return Math.max(minSize, Math.min(baseSize, Math.floor(maxWidth / (len * ratio))));
}
/**
 * Makes text fit a box: it wraps to `width`, then shrinks from its own size down to `min` until it is at most `height`
 * tall. Long text is set smaller; it is never cut off with "…". Call it once the node is in the page.
 */
export function fitText(node, width, height, min = 20) {
  set(node, {width: width - 1, whiteSpace: 'normal'}); // scrollWidth is a whole number: a pixel less here, so a word never misses by a fraction
  for (let size = parseFloat(node.style.fontSize); size > min && (node.offsetHeight > height || node.scrollWidth > width - 1); size--) node.style.fontSize = `${size - 1}px`;
  return set(node, {width, overflowWrap: 'anywhere'});
}
/** Sets a row of labels in one size: the smallest any of them needed. */
export function sameSize(nodes) {
  const size = Math.min(...nodes.map(node => parseFloat(node.style.fontSize)));
  for (const node of nodes) node.style.fontSize = `${size}px`;
}
/** Sets plain text (never parsed as HTML); *marked* words and the words in `emphasis` take the accent colour. */
export function appendMarked(node, text, accentColor, emphasis = []) {
  const bare = word => word.toLowerCase().replace(/[^\p{L}\p{N}'%$]/gu, '');
  const hot = new Set([].concat(emphasis ?? []).flatMap(words => String(words).split(/\s+/)).map(bare).filter(Boolean));
  const add = (words, accented) => {
    if (!accented) return node.appendChild(document.createTextNode(words));
    h(node, {position: 'static', display: 'inline', color: accentColor}, words);
  };
  for (const part of String(text ?? '').split(/(\*[^*]+\*)/g)) {
    if (part.length > 2 && part.startsWith('*') && part.endsWith('*')) add(part.slice(1, -1), true);
    else for (const word of part.split(/(\s+)/)) if (word) add(word, hot.has(bare(word)));
  }
}
export function txt(parent, x, y, text, size, css = {}) {
  return h(parent, {left: x, top: y, fontSize: size, lineHeight: 1.2, whiteSpace: 'nowrap', ...css}, text);
}
export function pill(parent, x, y, label, {bg = C.tealSoft, color = C.teal, size = 24, px = 18, py = 8} = {}) {
  return h(parent, {
    left: x, top: y, padding: `${py}px ${px}px`, borderRadius: 999,
    background: bg, color, fontSize: size, fontWeight: 700,
    letterSpacing: '.04em', textTransform: 'uppercase', lineHeight: 1,
    fontFamily: MONO, whiteSpace: 'nowrap',
  }, label);
}

// ---------------------------------------------------------------- stage & cards
export function stage(el, {clear = false, background = C.surface} = {}) {
  if (getComputedStyle(el).position === 'static') el.style.position = 'relative';
  el.style.overflow = 'hidden';
  el.style.background = clear ? 'transparent' : background;
  const root = document.createElement('div');
  set(root, {position: 'absolute', left: '50%', top: '50%', width: W, height: H, transformOrigin: '50% 50%', boxSizing: 'border-box', color: C.ink, fontFamily: BODY});
  el.appendChild(root);
  const fit = () => { const s = Math.min((el.clientWidth || W) / W, (el.clientHeight || H) / H); root.style.transform = `translate(-50%,-50%) scale(${s})`; };
  fit();
  const observer = new ResizeObserver(fit);
  observer.observe(el);
  el.__dispose = () => observer.disconnect();
  return root;
}
export const ui = el => stage(el, {clear: true});
export function card(root, x, y, w, hh, css = {}) {
  return h(root, {
    left: x, top: y, width: w, height: hh, background: C.white,
    borderRadius: RADIUS, border: `2px solid ${C.line}`, boxShadow: SHADOW,
    overflow: 'hidden', boxSizing: 'border-box', ...css,
  });
}
export function timed(defaults, props) {
  const p = {...defaults, ...props};
  p.out = p.out ?? (p.life ? p.at + Math.max(.2, p.life - .22) : 99);
  return p;
}
export function animateCard(node, T, p) {
  const inn = ease(span(T, p.at, .36));
  const out = ease(span(T, p.out, .22));
  set(node, {
    opacity: inn * (1 - out),
    transform: `translateY(${mix(28, 0, inn) + mix(0, -18, out)}px) scale(${mix(.97, 1, inn)})`,
  });
}
export function toneColor(tone = 'teal') {
  if (tone === 'coral' || tone === 'critical' || tone === 'alert') return {fg: C.coral, bg: C.coralSoft};
  if (tone === 'amber' || tone === 'caution' || tone === 'warn') return {fg: C.amber, bg: C.amberSoft};
  if (tone === 'emerald' || tone === 'normal' || tone === 'ok') return {fg: C.emerald, bg: C.emeraldSoft};
  if (tone === 'blue' || tone === 'info') return {fg: C.blue, bg: C.blueSoft};
  return {fg: C.teal, bg: C.tealSoft};
}

// ---------------------------------------------------------------- full-frame title slide helper (square to 9:16)
export function slide(el, p = {}) {
  const light = p.ground === 'light';
  const bg = light ? C.surface : C.night;
  const ink = light ? C.ink : '#F2F7FA';
  const dim = light ? C.dim : '#93AABF';
  const accent = light ? C.teal : '#3DD6CE';
  const w = el.clientWidth || W, hh = el.clientHeight || H;
  const tall = hh > w * 1.25;
  const s = stage(el, {clear: false, background: bg});
  // Subtle clinical cross/grid motif in the background
  h(s, {left: 0, top: 0, width: W, height: 10, background: `linear-gradient(90deg, ${C.teal}, ${C.blue})`});
  const topSafe = tall ? 220 : 120;
  return {root: s, light, bg, ink, dim, accent, w: W, h: H, tall, mid: tall ? H * 0.45 : H * 0.5, topSafe};
}

// ---------------------------------------------------------------- small inline SVG icons
const svgIcon = (size, body, {color = C.teal, sw = 2.2, box = 24} = {}) =>
  `<svg width="${size}" height="${size}" viewBox="0 0 ${box} ${box}" fill="none" stroke="${color}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round" style="display:block">${body}</svg>`;
export const icon = {
  pulse: (s, o) => svgIcon(s, '<path d="M2 12h4l2.5-6 4 12 2.5-6H22"/>', o),
  check: (s, o) => svgIcon(s, '<path d="M5 12.5l4.5 4.5L19 7.5"/>', o),
  alert: (s, o) => svgIcon(s, '<path d="M12 4l9 16H3z"/><path d="M12 10v4M12 17h.01"/>', o),
  shield: (s, o) => svgIcon(s, '<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/><path d="M9 12l2 2 4-4"/>', o),
  pill: (s, o) => svgIcon(s, '<rect x="4" y="8" width="16" height="8" rx="4" transform="rotate(-35 12 12)"/><path d="M9.5 9.5l5 5"/>', o),
  doc: (s, o) => svgIcon(s, '<path d="M6 3h9l4 4v14H6z"/><path d="M14 3v5h5M9 13h6M9 17h4"/>', o),
  cross: (s, o) => svgIcon(s, '<path d="M12 5v14M5 12h14"/>', o),
};
