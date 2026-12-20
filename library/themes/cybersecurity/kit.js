// The Cybersecurity theme's drawing kit: dark SOC slate panels, semantic severity colours, monospace helpers,
// and crisp deterministic motion. Colours and fonts come from theme.json (single source of truth).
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
export const RADIUS = THEME.look.radius ?? 20;
export const SHADOW = '0 24px 64px rgba(0,0,0,.55), 0 0 0 1px rgba(0,229,160,.08)';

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
export function badge(parent, x, y, label, {bg = C.signalSoft, color = C.signal, border = null, size = 21, px = 16, py = 7} = {}) {
  return h(parent, {
    left: x, top: y, padding: `${py}px ${px}px`, borderRadius: 8,
    background: bg, color, border: border ? `1.5px solid ${border}` : 'none',
    fontSize: size, fontWeight: 700, letterSpacing: '.06em',
    textTransform: 'uppercase', lineHeight: 1, fontFamily: MONO, whiteSpace: 'nowrap',
  }, label);
}

// ---------------------------------------------------------------- stage & panels
export function stage(el, {clear = false, background = C.bg} = {}) {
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
export function panel(root, x, y, w, hh, css = {}) {
  return h(root, {
    left: x, top: y, width: w, height: hh, background: C.panel,
    borderRadius: RADIUS, border: `2px solid ${C.line}`, boxShadow: SHADOW,
    overflow: 'hidden', boxSizing: 'border-box', ...css,
  });
}
export function timed(defaults, props) {
  const p = {...defaults, ...props};
  p.out = p.out ?? (p.life ? p.at + Math.max(.2, p.life - .18) : 99);
  return p;
}
export function animatePanel(node, T, p) {
  const inn = ease(span(T, p.at, .26));
  const out = ease(span(T, p.out, .18));
  set(node, {
    opacity: inn * (1 - out),
    transform: `translateY(${mix(22, 0, inn) + mix(0, -14, out)}px) scale(${mix(.98, 1, inn)})`,
  });
}
export function severityColor(sev = 'critical') {
  const s = String(sev).toLowerCase();
  if (s === 'critical' || s === 'high' || s === 'exposed' || s === 'breach') return {fg: C.crimson, bg: C.crimsonSoft};
  if (s === 'medium' || s === 'warn' || s === 'warning') return {fg: C.amber, bg: C.amberSoft};
  if (s === 'info' || s === 'telemetry' || s === 'network') return {fg: C.cyan, bg: C.cyanSoft};
  return {fg: C.signal, bg: C.signalSoft};
}

// ---------------------------------------------------------------- full-frame title slide helper (square to 9:16)
export function slide(el, p = {}) {
  const light = p.ground === 'light';
  const bg = light ? '#EDF2F7' : C.bg;
  const ink = light ? '#0B1220' : C.ink;
  const dim = light ? '#4A5B70' : C.dim;
  const accent = light ? '#047857' : C.signal;
  const s = stage(el, {clear: false, background: bg});
  h(s, {left: 0, top: 0, width: W, height: 8, background: `linear-gradient(90deg, ${C.signal}, ${C.cyan})`});
  return {root: s, light, bg, ink, dim, accent, w: W, h: H, tall: (el.clientHeight || H) > (el.clientWidth || W) * 1.25, mid: H * 0.45};
}

// ---------------------------------------------------------------- small inline SVG icons
const svgIcon = (size, body, {color = C.signal, sw = 2.2, box = 24} = {}) =>
  `<svg width="${size}" height="${size}" viewBox="0 0 ${box} ${box}" fill="none" stroke="${color}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round" style="display:block">${body}</svg>`;
export const icon = {
  shield: (s, o) => svgIcon(s, '<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/><path d="M9 12l2 2 4-4"/>', o),
  alert: (s, o) => svgIcon(s, '<path d="M12 4l9 16H3z"/><path d="M12 10v4M12 17h.01"/>', o),
  lock: (s, o) => svgIcon(s, '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>', o),
  terminal: (s, o) => svgIcon(s, '<path d="M4 17l6-5-6-5M12 19h8"/>', o),
  check: (s, o) => svgIcon(s, '<path d="M5 12.5l4.5 4.5L19 7.5"/>', o),
  x: (s, o) => svgIcon(s, '<path d="M6 6l12 12M18 6L6 18"/>', o),
};
