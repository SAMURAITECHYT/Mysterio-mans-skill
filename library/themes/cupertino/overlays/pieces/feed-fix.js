import {timed, clamp, mix, span, ease, io, h, set, ui, sheet, txt, icon, spring, touch, pic, esc} from '../../kit.js';
export const meta = {duration: 4.4, live: true};
export const defaults = {at: 0, taps: [1.1, 1.4, 1.7], flips: [2.6, 2.9, 3.2], y: 225,
  rot: [{emoji: '🗿', text: 'wait for it…', bg: 'linear-gradient(160deg,#B4F000,#00C2A8)'}, {emoji: '🫠', text: 'part 47', bg: 'linear-gradient(160deg,#FF4FD8,#7A2BFF)'}, {emoji: '🐒', text: 'bro what', bg: 'linear-gradient(160deg,#FFD500,#FF5A1F)'}],
  people: [{name: 'Business', src: '/library/ui/instagram/assets/reels/02.jpg'}, {name: 'Marketing', src: '/library/ui/instagram/assets/reels/03.jpg'}, {name: 'Money', src: '/library/ui/instagram/assets/reels/04.jpg'}]};
export async function mount(el, p) {
  p = timed(defaults, p);
  const root = ui(el), c = sheet(root, 50, p.y, 980, 542);
  txt(c, 34, 22, 'Reels', 48, {fontWeight: 700});
  h(c, {left: 890, top: 22}, icon.camera(56, {sw: 1.9}));
  const tw = 296, th = 412, cells = [];
  for (let i = 0; i < 3; i++) {
    const box = h(c, {left: 30 + i * (tw + 16), top: 96, width: tw, height: th, perspective: '1400px'});
    const front = h(box, {left: 0, top: 0, width: tw, height: th, borderRadius: 26, overflow: 'hidden', background: p.rot[i].bg});
    const em = h(front, {left: 0, top: 88, width: tw, textAlign: 'center', fontSize: 168, lineHeight: 1.1}, p.rot[i].emoji);
    const tx = h(front, {left: 0, top: 316, width: tw, textAlign: 'center', fontSize: 38, fontWeight: 800, color: '#fff', textShadow: '0 0 6px #000,0 0 6px #000,0 3px 8px #000'}, esc(p.rot[i].text));
    const dim = h(front, {left: 0, top: 0, width: tw, height: th, background: 'rgba(16,16,18,.88)', opacity: 0});
    h(dim, {left: (tw - 84) / 2, top: 128}, icon.eyeoff(84, {color: '#fff', sw: 1.9}));
    h(dim, {left: 0, top: 232, width: tw, textAlign: 'center', fontSize: 37, fontWeight: 600, color: '#fff'}, 'Not interested');
    const backf = h(box, {left: 0, top: 0, width: tw, height: th, borderRadius: 26, overflow: 'hidden', background: '#ddd', opacity: 0});
    const im = await pic(p.people[i].src); set(im, {position: 'absolute', left: 0, top: 0, width: tw, height: th, objectFit: 'cover'}); backf.appendChild(im);
    h(backf, {left: 0, top: th - 130, width: tw, height: 130, background: 'linear-gradient(transparent,rgba(0,0,0,.85) 62%)'});
    h(backf, {left: 0, top: th - 62, width: tw, textAlign: 'center', color: '#fff', fontSize: 36, fontWeight: 650}, esc(p.people[i].name));
    const ok = h(box, {left: tw - 82, top: 14, width: 68, height: 68, borderRadius: 34, background: '#22B04B', border: '4px solid #fff', boxSizing: 'border-box', transform: 'scale(0)'}, `<div style="position:absolute;left:8px;top:8px">${icon.check(44, {color: '#fff', sw: 3.2})}</div>`);
    cells.push({front, backf, dim, em, ok, tx});
  }
  const dot = touch(root);
  return {seek(t) {
    const T = p.at + t, q = spring(T, p.at, 12, 8), out = ease(span(T, p.out, .16));
    set(c, {transform: `translateY(${mix(-640, 0, Math.min(q, 1.02)) - 700 * out}px)`});
    cells.forEach((k, i) => {
      const f = io(span(T, p.flips[i], .3)), deg = f < .5 ? f * 180 : (f - 1) * 180;
      k.dim.style.opacity = span(T, p.taps[i], .07);
      k.em.style.transform = `rotate(${Math.sin(T * 11 + i * 2) * 11}deg) scale(${1 + .12 * Math.sin(T * 14 + i)})`;
      k.tx.style.transform = `scale(${1 + .05 * Math.sin(T * 17 + i * 3)})`;
      set(k.front, {transform: `rotateY(${deg}deg) scale(${1 - .06 * span(T, p.taps[i], .06) * (1 - span(T, p.taps[i] + .06, .1))})`, opacity: f < .5 ? 1 : 0});
      set(k.backf, {transform: `rotateY(${deg}deg)`, opacity: f >= .5 ? 1 : 0});
      k.ok.style.transform = `scale(${spring(T, p.flips[i] + .24, 12, 13)})`;
    });
    const xs = [0, 1, 2].map(i => 80 + i * 312 + 148), y0 = p.y + 330;
    let x = xs[0] + 60, y = y0 + 190;
    const m = span(T, p.taps[0] - .3, .28); x = mix(x, xs[0], ease(m)); y = mix(y, y0, ease(m));
    for (let i = 1; i < 3; i++) x = mix(x, xs[i], io(span(T, p.taps[i - 1] + .08, p.taps[i] - p.taps[i - 1] - .1)));
    const pr = Math.max(...p.taps.map(a => span(T, a - .03, .04) * (1 - span(T, a + .04, .07))));
    dot(x, y, pr, span(T, p.taps[0] - .3, .1) * (1 - span(T, p.taps[2] + .14, .12)));
  }};
}
