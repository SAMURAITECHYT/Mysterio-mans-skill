import {timed, ui, panel, txt, rawSvg, animatePanel, icon, C} from '../../kit.js';
export const meta = {duration: 3.2, live: true};
export const defaults = {at: 0, title: 'Save this checklist', sub: 'Audit permissions, secrets & dependencies before you ship', y: 230};
export function mount(el, props) {
  const p = timed(defaults, props), root = ui(el);
  const c = panel(root, 64, p.y, 952, 180, {background: C.signal, border: 'none'});
  rawSvg(c, {left: 40, top: 56}, icon.lock(60, {color: '#080C12', sw: 2.5}));
  txt(c, 126, 44, p.title, 48, {fontWeight: 800, color: '#080C12', maxWidth: 790, overflow: 'hidden', textOverflow: 'ellipsis'});
  txt(c, 126, 108, p.sub, 26, {color: '#0D2A24', fontWeight: 600, maxWidth: 790, overflow: 'hidden', textOverflow: 'ellipsis'});
  return {seek(t0) { animatePanel(c, p.at + t0, p); }};
}
