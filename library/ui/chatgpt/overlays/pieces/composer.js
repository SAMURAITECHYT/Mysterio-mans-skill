import {SCREEN, C, stage, group, node, rr, circle, path, text, measure, show, phone, topBar, keyboard, loadPicture, accentOf,
  iconPlus, iconMic, iconArrowUp, iconDial} from '../../ui.js';

// The ChatGPT app's new-chat screen with the keyboard up: a picture attached in the composer (optional) and a message
// typed letter by letter, the pressed key popping and the suggestion bar following the word. A slash command switches
// the keyboard to the signs page for the "/" and back, as on the phone. The screen cuts in whole, like a screen
// recording; end the overlay on the send and start overlays/chat there.
// A long message wraps at the composer's width as it is typed, and the composer grows upwards a line at a time (the
// picture and any topic above it ride up with it), as in the app; past MAX_LINES the oldest lines scroll out of view.
// Times are seconds into the overlay: typing runs from `typeFrom` to `typeTo` (give them the moments the words are
// spoken); the send button presses in the last `press` seconds before `sendAt` (leave sendAt out for no press).
// Props: text (the message or command), image (the attached picture, an address from the server root), placeholder,
// typeFrom, typeTo, sendAt, press, tabs (the two words in the top toggle), accent (the app's accent colour: blue here,
// "#000000" for the app's default black), x / y / width (the screen; its height is width x 2.01).
export const meta = {duration: 1.8, live: true};
export const defaults = {text: '/poster', image: '', placeholder: 'Ask ChatGPT', typeFrom: .4, typeTo: 1.4, sendAt: null, press: .1,
  tabs: ['Chat', 'Work'], accent: C.blue, x: SCREEN.x, y: SCREEN.y, width: SCREEN.width};

const SIZE = 36, LINE = 46, WRAP = 690, BASE = 836, BOTTOM = 975, MAX_LINES = 6;

export async function mount(el, props = defaults) {
  const p = {...defaults, ...props}, svg = stage(el), pic = await loadPicture(p.image), g = phone(svg, p), tint = accentOf(p.accent);
  const chars = [...String(p.text)], typeFor = Math.max(.05, p.typeTo - p.typeFrom), step = typeFor / Math.max(1, chars.length - 1);
  topBar(g, svg, {mode: 'home', tabs: p.tabs});
  // the composer panel: with a picture it grows upwards to hold the thumbnail, and a line at a time for a long message
  const top = pic || p.image ? 495 : p.context ? 620 : 765, panel = group(g), above = group(g);
  if (pic || p.image) {
    rr(above, 45, 515, 250, 250, 36, C.screen, {stroke: C.line, 'stroke-width': 2});
    if (pic) node(above, 'image', {href: pic.href, x: 61, y: 531, width: 218, height: 218, preserveAspectRatio: 'xMidYMid meet'});
    circle(above, 255, 549, 22, '#5F5F63'); path(above, 'M247 541 l16 16 m0 -16 l-16 16', '#fff', 3.4);
  }
  // Greedy word wrap at the composer's width; a single word wider than the line stays whole.
  const wrap = (s, size) => {
    const lines = []; let line = '';
    for (const word of s.split(' ')) {
      const next = line ? line + ' ' + word : word;
      if (line && measure(svg, next, size, 400) > WRAP) { lines.push(line); line = word; } else line = next;
    }
    lines.push(line);
    return lines;
  };
  // A topic may already be in the composer: only the short visual code is typed.
  if (p.context) {
    const lines = wrap(String(p.context).split(/\s+/).filter(Boolean).join(' '), 34);
    lines.forEach((s, i) => text(above, 58, 780 - (lines.length - 1 - i) * 45, s, 34, 400, C.text));
  }
  const hint = text(g, 62, BASE, p.placeholder, SIZE, 400, C.faint), typed = group(g);
  const caret = rr(g, 56, BASE - 23, 3.5, 46, 1.5, tint.send === '#000000' ? C.text : tint.send);
  iconPlus(g, 76, 922, 17); iconDial(g, 540, 922); iconMic(g, 645, 922);
  const send = group(g); circle(send, 745, 922, 34, tint.send); iconArrowUp(send, 745, 922);
  const keys = keyboard(g, svg), layouts = new Map();
  // The typed lines for the first n letters (the last one on the composer's baseline) and the caret's x after them.
  const layout = n => {
    if (!layouts.has(n)) {
      const lines = n ? wrap(chars.slice(0, n).join(''), SIZE).slice(-MAX_LINES) : [''], last = lines[lines.length - 1];
      layouts.set(n, {lines, caret: 56 + (n && last ? measure(svg, last, SIZE, 400) + 3 : 0)});
    }
    return layouts.get(n);
  };
  let shown = -1, rows = 0;
  return {
    seek(t) {
      const n = t < p.typeFrom ? 0 : Math.min(chars.length, 1 + Math.floor((t - p.typeFrom) / step + 1e-6));
      if (n !== shown) {
        shown = n; const {lines, caret: x} = layout(n);
        if (lines.length !== rows) {
          rows = lines.length; const lift = (rows - 1) * LINE;
          panel.replaceChildren(); rr(panel, 25, top - lift, 770, BOTTOM - top + lift, 46, C.panel, {filter: svg.soft});
          above.setAttribute('transform', lift ? `translate(0 ${-lift})` : '');
        }
        typed.replaceChildren(); lines.forEach((s, i) => text(typed, 58, BASE - (lines.length - 1 - i) * LINE, s, SIZE, 400, C.text));
        show(hint, !n && !p.context); caret.setAttribute('x', x);
      }
      const since = n ? t - (p.typeFrom + (n - 1) * step) : 9, last = chars[n - 1];
      keys.seek(chars.slice(0, n).join(''), n && /[a-z]/i.test(last) && since >= 0 && since < Math.min(.12, step * .8) && t < p.typeTo + .12 ? last : null);
      const down = p.sendAt != null && t >= p.sendAt - p.press;                 // the send button dips as it is pressed
      send.setAttribute('transform', down ? 'translate(745 922) scale(.86) translate(-745 -922)' : '');
      send.setAttribute('opacity', down ? .75 : 1);
    },
  };
}
