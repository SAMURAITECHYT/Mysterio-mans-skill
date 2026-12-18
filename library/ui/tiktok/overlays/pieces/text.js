import {stage, group, node, measure} from '../../../reel-kit/ui.js';

// On-screen words in the TikTok font: TikTok Sans 600, white, with a thin solid black edge and no box, the look of
// the app's "Classic" text. The piece has no entrance and no exit: it is whole on its first frame and gone on the
// cut, like text placed in the app.
// Props: lines (a string or up to three), y (the first line's centre), size (the largest type size; it shrinks
// until the longest line fits `maxWidth`), weight, outline (the visible edge as a share of the size).
const FONT = '"TikTok Sans", Inter, system-ui, sans-serif';
export const meta = {duration: 3, live: true};
export const defaults = {lines: ['wait claude', 'does WHAT??'], y: 420, size: 78, weight: 600, outline: .05, maxWidth: 940};

export function mount(el, props = defaults) {
  const p = {...defaults, ...props}, svg = stage(el), g = group(svg);
  // A line too wide at full size breaks at the word that makes its two halves most even, as the app wraps its text.
  const wide = line => measure(svg, line, p.size, p.weight, FONT) > p.maxWidth;
  const balanced = line => {
    const w = line.split(' ');
    if (w.length < 2) return [line];
    let best = 1, gap = Infinity;
    for (let i = 1; i < w.length; i++) {
      const d = Math.abs(measure(svg, w.slice(0, i).join(' '), p.size, p.weight, FONT) - measure(svg, w.slice(i).join(' '), p.size, p.weight, FONT));
      if (d < gap) { gap = d; best = i; }
    }
    return [w.slice(0, best).join(' '), w.slice(best).join(' ')];
  };
  const given = [].concat(p.lines).filter(Boolean), lines = (given.length < 3 ? given.flatMap(l => wide(l) ? balanced(l) : [l]) : given).slice(0, 3);
  let size = p.size;
  while (size > 30 && lines.some(line => measure(svg, line, size, p.weight, FONT) > p.maxWidth)) size -= 2;
  // the stroke is painted under the fill, so only its outer half shows: twice the visible edge
  lines.forEach((line, i) => node(g, 'text', {x: 540, y: p.y + i * size * 1.2, 'font-family': FONT, 'font-size': size, 'font-weight': p.weight,
    fill: '#FFFFFF', stroke: '#000000', 'stroke-width': size * p.outline * 2, 'stroke-linejoin': 'round', 'paint-order': 'stroke fill',
    'text-anchor': 'middle', 'dominant-baseline': 'central', style: 'white-space:pre'}, line));
  return {seek() {}};
}
