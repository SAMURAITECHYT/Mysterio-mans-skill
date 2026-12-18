// Cupertino caption styles: the system's own type, small and quiet. See /library/_shared/captions.js for the engine.
// Every style is centred on a line about y 1540 (between the lowest a graphic's words may reach, y 1470, and the app's own
// description, y 1660) in a lane that ends left of the app's buttons, x 135 to 945.
// A word with "tone": "light" (a light picture behind it) is drawn in dark ink by native-white and key-word.
import {esc, bare, clamp} from '/library/_shared/captions.js';

const FONT = '-apple-system,"SF Pro Display",Inter,sans-serif', SHADOW = '0 .1cqw .3cqw rgba(0,0,0,.7),0 .3cqw 1.4cqw rgba(0,0,0,.6)';
const base = id => `.cap-${id}{left:12.5%;right:12.5%;bottom:19.8%;font:600 5.1cqw/1.2 ${FONT};letter-spacing:-.012em;white-space:normal;text-wrap:balance`;
const group = {maxWords: 8, maxChars: 28, pause: .35};
const ink = w => (w.tone === 'light' ? ' style="color:#1D1D1F;text-shadow:none"' : '');

export const styles = [
  {id: 'native-white', name: 'Native white', font: 'Inter', group,
    description: 'The theme default: small white system type with a soft drop shadow, no box, one phrase at a time. Dark ink on words with tone "light".',
    css: `${base('native-white')};color:#fff;text-shadow:${SHADOW}}`,
    render: p => p.words.map(w => `<span${ink(w)}>${esc(bare(w.text))}</span>`).join(' ')},
  {id: 'native-pill', name: 'Native pill', font: 'Inter', group: {...group, maxChars: 26}, backed: true,
    description: 'The phrase on one dark glass pill, as a phone shows a live caption. For bright footage and white screens.',
    css: `${base('native-pill')};color:#fff}
          .cap-native-pill span{display:inline-block;background:rgba(28,28,30,.86);border-radius:.62em;padding:.3em .62em .34em}`,
    render: p => `<span>${p.words.map(w => esc(bare(w.text))).join(' ')}</span>`},
  {id: 'key-word', name: 'Key word', font: 'Inter', group,
    description: 'Small white type; the word being spoken is full white and the rest wait softer. A word marked in "emphasis" gets the yellow highlighter of a note.',
    css: `${base('key-word')};color:#fff;text-shadow:${SHADOW}}
          .cap-key-word .hl{background:#FFD60A;color:#1D1D1F;text-shadow:none;border-radius:.18em;padding:0 .16em;margin:0 -.04em}`,
    render: (p, t) => p.words.map(w => w.emph ? `<span class="hl">${esc(bare(w.text))}</span>` : `<span style="opacity:${(.58 + .42 * clamp((t - w.start) / .12 + 1)).toFixed(3)}${w.tone === 'light' ? ';color:#1D1D1F;text-shadow:none' : ''}">${esc(bare(w.text))}</span>`).join(' ')},
  {id: 'big-word', name: 'Big word', font: 'Inter', group: {maxWords: 2, maxChars: 14, pause: .25},
    description: 'One or two words at a time, larger and heavier, each landing on a small spring. For a fast hook.',
    css: `${base('big-word')};font-size:8cqw;font-weight:750;letter-spacing:-.03em;line-height:1.05;color:#fff;text-shadow:${SHADOW};white-space:nowrap}`,
    render: (p, t) => { const text = p.words.map(w => bare(w.text)).join(' '), fit = Math.min(1, 15.5 / Math.max(1, text.length)), x = Math.max(0, t - p.words[0].start), s = 1 - .14 * Math.exp(-14 * x) * Math.cos(11 * x); return `<span style="display:inline-block;font-size:${fit.toFixed(3)}em;transform:scale(${s.toFixed(4)})">${esc(text)}</span>`; }},
];
