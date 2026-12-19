// Healthcare caption styles: crisp, accessible, high-contrast type for medical & science explainers.
import {esc, bare, clamp} from '/library/_shared/captions.js';

const FONT = 'Inter,-apple-system,"SF Pro Display",sans-serif';
const SHADOW = '0 .1cqw .3cqw rgba(11,22,32,.72),0 .3cqw 1.2cqw rgba(11,22,32,.55)';
const base = id => `.cap-${id}{left:12.5%;right:12.5%;bottom:19.8%;font:600 5.1cqw/1.22 ${FONT};letter-spacing:-.01em;white-space:normal;text-wrap:balance`;
const group = {maxWords: 8, maxChars: 28, pause: .35};
const ink = w => (w.tone === 'light' ? ' style="color:#0F1F2E;text-shadow:none"' : '');

export const styles = [
  {id: 'clinical-clean', name: 'Clinical clean', font: 'Inter', group,
    description: 'Default caption: crisp white Inter with a calm shadow, no box. Switches to deep navy ink on tone "light".',
    css: `${base('clinical-clean')};color:#fff;text-shadow:${SHADOW}}`,
    render: p => p.words.map(w => `<span${ink(w)}>${esc(bare(w.text))}</span>`).join(' ')},
  {id: 'clinical-pill', name: 'Clinical pill', font: 'Inter', group: {...group, maxChars: 26}, backed: true,
    description: 'High-contrast deep teal-navy pill for bright footage, slides, and white cards.',
    css: `${base('clinical-pill')};color:#fff}
          .cap-clinical-pill span{display:inline-block;background:rgba(11,22,32,.88);border-left:.22em solid #0E7C7B;border-radius:.45em;padding:.28em .58em .32em}`,
    render: p => `<span>${p.words.map(w => esc(bare(w.text))).join(' ')}</span>`},
  {id: 'key-term', name: 'Key term', font: 'Inter', group,
    description: 'Calm white captions where the spoken word brightens and emphasized medical terms get a teal pill.',
    css: `${base('key-term')};color:#fff;text-shadow:${SHADOW}}
          .cap-key-term .hl{background:#0E7C7B;color:#FFFFFF;text-shadow:none;border-radius:.22em;padding:0 .18em;margin:0 -.03em}`,
    render: (p, t) => p.words.map(w => w.emph ? `<span class="hl">${esc(bare(w.text))}</span>` : `<span style="opacity:${(.62 + .38 * clamp((t - w.start) / .12 + 1)).toFixed(3)}${w.tone === 'light' ? ';color:#0F1F2E;text-shadow:none' : ''}">${esc(bare(w.text))}</span>`).join(' ')},
  {id: 'big-stat', name: 'Big stat', font: 'Inter', group: {maxWords: 2, maxChars: 14, pause: .25},
    description: 'One or two bold words at a time for an opening hook or key clinical takeaway.',
    css: `${base('big-stat')};font-size:7.6cqw;font-weight:750;letter-spacing:-.025em;line-height:1.06;color:#fff;text-shadow:${SHADOW};white-space:nowrap}`,
    render: (p, t) => { const text = p.words.map(w => bare(w.text)).join(' '), fit = Math.min(1, 15 / Math.max(1, text.length)), x = Math.max(0, t - p.words[0].start), q = 1 - Math.pow(1 - clamp(x / .18), 3); return `<span style="display:inline-block;font-size:${fit.toFixed(3)}em;transform:translateY(${(1 - q) * 10}px);opacity:${(.7 + .3 * q).toFixed(3)}">${esc(text)}</span>`; }},
];
