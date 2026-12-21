/* @borumi
{
  "formatVersion": 1,
  "name": "Subscribe button click",
  "category": "title",
  "tags": ["subscribe", "button", "click", "cta", "youtube", "talking head"],
  "sizing": "frame",
  "duration": 2.6,
  "fps": 60,
  "previewAt": 0.7,
  "defaultPlacement": { "fallback": { "horizontal": "stretch", "vertical": "stretch", "inset": 0 } },
  "parameters": {
    "label": { "type": "text", "level": 1, "order": 0, "default": "SUBSCRIBE", "label": "Button text", "maxLength": 20 },
    "done": { "type": "text", "level": 1, "order": 1, "default": "SUBSCRIBED", "label": "Text after click", "maxLength": 20 },
    "color": { "type": "color", "level": 2, "order": 0, "default": "#ff0000", "label": "Button color" },
    "mushroom": { "type": "media", "level": 2, "order": 1, "accept": ["image"], "default": null, "label": "Mushroom cutout (pops out on the click)" },
    "mushroomB": { "type": "media", "level": 2, "order": 2, "accept": ["image"], "default": null, "label": "Second mushroom cutout" },
    "mushroomC": { "type": "media", "level": 2, "order": 3, "accept": ["image"], "default": null, "label": "Third mushroom cutout (optional)" },
    "mushroomD": { "type": "media", "level": 2, "order": 4, "accept": ["image"], "default": null, "label": "Fourth mushroom cutout (optional)" }
  }
}
*/

// Red SUBSCRIBE button with an animated click, for whenever the speaker says
// "hit subscribe". The button pops in at bottom centre, a cursor glides onto it
// and clicks, the button turns grey "SUBSCRIBED" with a bell and neon mushrooms pop
// out from behind it (set the two mushroom pictures), then it drops out
// before the overlay ends. Sits low in the frame, clear of the face.

const clamp = (v) => Math.max(0, Math.min(1, v));
const span = (t, a, b) => clamp((t - a) / (b - a));
const easeOut = (p) => 1 - Math.pow(1 - p, 3);
const easeInOut = (p) => (p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2);
const backOut = (p) => 1 + 2.4 * Math.pow(p - 1, 3) + 1.4 * Math.pow(p - 1, 2);

function pill(x, y, w, h, r) {
  const x2 = x + w, y2 = y + h;
  return `M${x + r} ${y} L${x2 - r} ${y} Q${x2} ${y} ${x2} ${y + r} L${x2} ${y2 - r} Q${x2} ${y2} ${x2 - r} ${y2} L${x + r} ${y2} Q${x} ${y2} ${x} ${y2 - r} L${x} ${y + r} Q${x} ${y} ${x + r} ${y} Z`;
}

const BELL = "M12 2 C8.2 2 6 5 6 9 L6 14 L3.6 17.4 L20.4 17.4 L18 14 L18 9 C18 5 15.8 2 12 2 Z M9.6 19 Q12 22.6 14.4 19 Z";
const CURSOR = "M0 0 L0 17 L4.4 13 L7.4 20 L10.2 18.8 L7.3 12 L13 12 Z";

/** @param {Borumi.Frame} frame */
export function render({ ctx, media, time, duration, width: W, height: H, params }) {
  const unit = Math.min(W, H) / 1080;
  const label = String(params.label || "SUBSCRIBE").toUpperCase();
  const done = String(params.done || "SUBSCRIBED").toUpperCase();
  // Click lands 1.0s in; on short overlays everything tightens to fit.
  const tClick = Math.min(1.0, duration * 0.5);
  const out = Math.max(tClick + 0.3, duration - 0.3);
  if (time >= duration) return;

  const clicked = time >= tClick;
  const size = 72 * unit;
  const padX = 60 * unit, bh = 144 * unit, bell = 68 * unit, gap = 22 * unit;
  const textW = (s) => s.length * size * 0.69;
  const bw = Math.max(textW(label) + padX * 2, textW(done) + bell + gap + padX * 2);
  const cx = W / 2, cy = H * 0.84;

  // pop in, press on click, drop out
  let scale = backOut(span(time, 0, 0.28));
  const press = span(time, tClick - 0.07, tClick) * (1 - span(time, tClick, tClick + 0.16));
  scale *= 1 - 0.09 * press;
  scale *= 1 - easeInOut(span(time, out, duration));
  const alpha = span(time, 0, 0.1) * (1 - span(time, Math.min(out + 0.12, duration - 0.05), duration));
  if (scale <= 0.01 || alpha <= 0) return;

  // Mushrooms pop out from behind the button on the click: a fan upward and to the sides, each one springing
  // out, then bobbing gently. They stay low (under the chin) and leave with the button.
  const pics = [params.mushroom, params.mushroomB, params.mushroomC, params.mushroomD].map((ref) => (ref ? media.sample(ref, 0) : null)).filter(Boolean);
  const el = time - tClick;
  if (pics.length && el > 0) {
    const N = 14, rnd = (i, k) => Math.abs((Math.sin(i * k) * 43758.5453) % 1);
    for (let i = 0; i < N; i++) {
      const f = i / (N - 1), r = rnd(i + 1, 12.9898), r2 = rnd(i + 1, 78.233);
      const p = span(el, i * 0.025, 0.42 + i * 0.025); if (p <= 0) continue;
      const ang = (-168 + 156 * f) * Math.PI / 180, dist = (150 + 150 * r) * unit * backOut(p);
      const ox = cx + (f - 0.5) * bw * 0.9, oy = cy - bh * 0.2;
      const x = ox + Math.cos(ang) * dist * 1.25, y = oy + Math.sin(ang) * dist + Math.sin(time * 2.4 + i * 1.7) * 7 * unit;
      const pic = pics[i % pics.length], hh = (85 + 80 * r2) * unit * backOut(p), ww = hh * pic.width / pic.height;
      ctx.save(); ctx.globalAlpha = alpha * Math.min(1, p * 3);
      ctx.translate(x, y); ctx.rotate((ang + Math.PI / 2) * 0.55 + Math.sin(time * 1.9 + i) * 0.08); ctx.scale(scale, scale);
      ctx.drawImage(pic, -ww / 2, -hh / 2, ww, hh); ctx.restore();
    }
  }

  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(cx, cy);
  ctx.scale(scale, scale);

  // soft shadow
  ctx.beginPath();
  ctx.svgPath(pill(-bw / 2, -bh / 2 + 10 * unit, bw, bh, 30 * unit));
  ctx.fillStyle = borumi.withAlpha("#000000", 0.28);
  ctx.fill();

  // button body: red, cross-fading to grey after the click
  const turn = span(time, tClick, tClick + 0.12);
  ctx.beginPath();
  ctx.svgPath(pill(-bw / 2, -bh / 2, bw, bh, 30 * unit));
  ctx.fillStyle = params.color;
  ctx.fill();
  if (turn > 0) {
    ctx.beginPath();
    ctx.svgPath(pill(-bw / 2, -bh / 2, bw, bh, 30 * unit));
    ctx.fillStyle = borumi.withAlpha("#5f5f5f", turn);
    ctx.fill();
  }

  // label
  ctx.fillStyle = "#ffffff";
  const font = `700 ${Math.round(size)}px Poppins`;
  if (!clicked) {
    ctx.text(label, { x: -bw / 2, y: 2 * unit, width: bw, align: "center", baseline: "middle", font, letterSpacing: size * 0.03 });
  } else {
    const tw = bw - bell - gap - padX;
    ctx.text(done, { x: -bw / 2 + padX * 0.55, y: 2 * unit, width: tw, align: "center", baseline: "middle", font, letterSpacing: size * 0.03 });
    // bell, with a short ring wobble
    const ring = Math.sin(span(time, tClick, tClick + 0.5) * Math.PI * 4) * (1 - span(time, tClick, tClick + 0.5)) * 0.35;
    ctx.save();
    ctx.translate(bw / 2 - padX * 0.7 - bell / 2, -bell * 0.5);
    ctx.rotate(ring);
    ctx.translate(-bell / 2, 0);
    ctx.scale(bell / 24, bell / 24);
    ctx.beginPath();
    ctx.svgPath(BELL);
    ctx.fillStyle = "#ffffff";
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();

  // click ripple
  const rip = span(time, tClick, tClick + 0.4);
  if (rip > 0 && rip < 1) {
    ctx.save();
    ctx.globalAlpha = (1 - rip) * 0.8 * alpha;
    ctx.beginPath();
    ctx.arc(cx + bw * 0.3, cy + bh * 0.3, (20 + 90 * easeOut(rip)) * unit, 0, Math.PI * 2);
    ctx.lineWidth = 6 * unit;
    ctx.strokeStyle = "#ffffff";
    ctx.stroke();
    ctx.restore();
  }

  // cursor: glides in from lower right, dips on the click, leaves with the button
  const move = easeInOut(span(time, Math.min(0.3, tClick * 0.3), tClick - 0.1));
  const sx = cx + bw * 0.9, sy = cy + bh * 1.5;
  const tx = cx + bw * 0.3, ty = cy + bh * 0.3;
  const px = sx + (tx - sx) * move, py = sy + (ty - sy) * move;
  const ca = span(time, 0.25, 0.4) * (1 - span(time, out, out + 0.18));
  if (ca > 0) {
    const cs = 4.6 * unit * (1 - 0.14 * press);
    ctx.save();
    ctx.globalAlpha = ca;
    ctx.translate(px, py);
    ctx.scale(cs, cs);
    ctx.beginPath();
    ctx.svgPath(CURSOR);
    ctx.fillStyle = "#ffffff";
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = "#111111";
    ctx.stroke();
    ctx.restore();
  }
}
