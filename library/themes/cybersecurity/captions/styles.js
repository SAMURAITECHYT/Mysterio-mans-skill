// Cybersecurity caption styles: high-contrast tactical type for SOC, breach, and AppSec videos.
import {esc, bare, clamp} from '/library/_shared/captions.js';

const FONT = 'Inter,-apple-system,"SF Pro Display",sans-serif';
const SHADOW = '0 .1cqw .32cqw rgba(0,0,0,.85),0 .3cqw 1.3cqw rgba(0,0,0,.7)';
const base = id => `.cap-${id}{left:12.5%;right:12.5%;bottom:19.8%;font:600 5.1cqw/1.2 ${FONT};letter-spacing:-.012em;white-space:normal;text-wrap:balance`;
const group = {maxWords: 8, maxChars: 28, pause: .35};

export const styles = [
  {id: 'soc-white', name: 'SOC white', font: 'Inter', group,
    description: 'Default caption: crisp white Inter with strong dark shadow, readable over dark terminals and footage.',
    css: `${base('soc-white')};color:#E8F0F8;text-shadow:${SHADOW}}`,
    render: p => p.words.map(w => `<span>${esc(bare(w.text))}</span>`).join(' ')},
  {id: 'terminal-pill', name: 'Terminal pill', font: 'JetBrains Mono', group: {...group, maxChars: 26}, backed: true,
    description: 'Dark slate pill with a signal-emerald left rule, ideal for bright slides or dense diagrams.',
    css: `${base('terminal-pill')};font-family:"JetBrains Mono",monospace;font-size:4.5cqw;color:#E8F0F8}
          .cap-terminal-pill span{display:inline-block;background:rgba(8,12,18,.92);border-left:.22em solid #00E5A0;border-radius:.3em;padding:.28em .56em .32em}`,
    render: p => `<span>${p.words.map(w => esc(bare(w.text))).join(' ')}</span>`},
  {id: 'signal-word', name: 'Signal word', font: 'Inter', group,
    description: 'Spoken word lights up crisp white; emphasized security terms pop in signal emerald.',
    css: `${base('signal-word')};color:#E8F0F8;text-shadow:${SHADOW}}
          .cap-signal-word .hl{background:#00E5A0;color:#080C12;text-shadow:none;border-radius:.18em;padding:0 .16em;margin:0 -.02em}`,
    render: (p, t) => p.words.map(w => w.emph ? `<span class="hl">${esc(bare(w.text))}</span>` : `<span style="opacity:${(.58 + .42 * clamp((t - w.start) / .1 + 1)).toFixed(3)}">${esc(bare(w.text))}</span>`).join(' ')},
  {id: 'breach-hook', name: 'Breach hook', font: 'Inter', group: {maxWords: 2, maxChars: 14, pause: .25},
    description: 'One or two heavy words snapping in cleanly for a fast incident hook.',
    css: `${base('breach-hook')};font-size:7.8cqw;font-weight:800;letter-spacing:-.03em;line-height:1.05;color:#E8F0F8;text-shadow:${SHADOW};white-space:nowrap}`,
    render: (p, t) => { const text = p.words.map(w => bare(w.text)).join(' '), fit = Math.min(1, 15 / Math.max(1, text.length)), x = Math.max(0, t - p.words[0].start), q = 1 - Math.pow(1 - clamp(x / .12), 3); return `<span style="display:inline-block;font-size:${fit.toFixed(3)}em;transform:scale(${(.92 + .08 * q).toFixed(4)})">${esc(text)}</span>`; }},
];
