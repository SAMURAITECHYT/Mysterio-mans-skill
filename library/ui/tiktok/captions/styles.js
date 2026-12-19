// Caption styles for ui/tiktok. See /library/_shared/captions.js for the engine.
// Each style is a pure function of (phrase, time).
import {esc} from '/library/_shared/captions.js';

export const styles = [
  {
    id: 'classic', name: 'TikTok Classic', font: 'TikTok Sans',
    description: 'The TikTok font: two to four words at a time in TikTok Sans 600, sentence case as spoken, white with a thin solid black outline and no box, the look of the app\'s own Classic text. The phrase appears whole on its first frame: no fade, no per-word highlight.',
    group: {maxWords: 4, maxChars: 24},
    // the edge is a stroke painted under the fill: .7cqw is about 0.05 em of visible outline at this size
    css: `.cap-classic{bottom:15%;left:6%;right:6%;font:600 6.8cqw/1.2 "TikTok Sans";color:#fff}
          .cap-classic span{-webkit-text-stroke:.7cqw #000;paint-order:stroke fill;stroke-linejoin:round}`,
    render: p => `<span>${esc(p.words.map(w => w.text).join(' '))}</span>`,
  },
];
