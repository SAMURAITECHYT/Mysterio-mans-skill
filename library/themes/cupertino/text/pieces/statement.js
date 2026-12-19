import {slide, words, tokens, h, span, ease, esc} from '../../kit.js';
// One sentence, alone on the stage, its key words in blue. Shrinks to fit.
export const meta = {duration: 3, live: true};
export const defaults = {statement: 'Nobody remembers the post you did not make', emphasis: ['did not'], tag: '', foot: '', ground: 'dark'};
export function mount(el, p) {
  p = {...defaults, ...p};
  const s = slide(el, p), body = words(s.root, [tokens(p.statement, p.emphasis)], {x: 80, y: s.mid, w: s.w - 160, max: s.h * (s.tall ? .46 : .62), size: s.tall ? 124 : 108, lineHeight: 1.1, accent: s.accent});
  const tag = p.tag ? h(s.root, {left: 80, top: s.mid - body.height / 2 - 96, width: s.w - 160, fontSize: 44, fontWeight: 600, color: s.dim}, esc(p.tag)) : null, foot = p.foot ? h(s.root, {left: 80, top: s.mid + body.height / 2 + 48, width: s.w - 160, fontSize: 44, fontWeight: 500, color: s.dim}, esc(p.foot)) : null;
  return {seek(t) { body.seek(t, .12, Math.min(.12, 1.4 / Math.max(1, body.count))); if (tag) tag.style.opacity = ease(span(t, .05, .3)); if (foot) foot.style.opacity = ease(span(t, 1.5, .4)); }};
}
