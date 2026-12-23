import { beatAt, clamp, styles, type Cue, type Options } from "./plan";

type Pen = CanvasRenderingContext2D;
type Image = HTMLVideoElement | HTMLCanvasElement | OffscreenCanvas | HTMLImageElement;
const ease = (x: number) => 1 - (1 - clamp(x)) ** 3;
const font = (px: number) =>
  "800 " + px + 'px Inter, "Noto Sans Devanagari", system-ui, sans-serif';

function pill(
  ctx: Pen,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
  color: string | CanvasGradient,
) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fillStyle = color;
  ctx.fill();
}

function gradient(ctx: Pen, options: Options, x: number, w: number) {
  const color = ctx.createLinearGradient(x, 0, x + w, 0);
  color.addColorStop(0, styles[options.style].accent);
  color.addColorStop(1, styles[options.style].end);
  return color;
}

function backdrop(ctx: Pen, image: Image, options: Options, time: number) {
  const { index, local, bar } = beatAt(time, options.style);
  const w = "videoWidth" in image ? image.videoWidth : image.width;
  const h = "videoHeight" in image ? image.videoHeight : image.height;
  const fit = options.fit === "fit";
  const scale = fit ? Math.min(720 / w, 1280 / h) : Math.max(720 / w, 1280 / h);
  const distance = local < bar / 2 ? (index ? local : 1) : local - bar;
  const hit = options.transitions ? (1 - clamp(Math.abs(distance) / 0.19)) ** 2 : 0;
  const zoom =
    1 +
    hit * 0.18 +
    (options.transitions && !fit && index % 2 ? 0.1 : 0) +
    (options.motion && !fit ? (0.032 * local) / bar : 0);
  const width = w * scale * zoom,
    height = h * scale * zoom;
  if (fit) {
    const bg = ctx.createLinearGradient(0, 0, 720, 1280);
    bg.addColorStop(0, "#0e101e");
    bg.addColorStop(0.65, styles[options.style].accent);
    bg.addColorStop(1, "#141322");
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, 720, 1280);
    ctx.fillStyle = "#0b1021cc";
    ctx.fillRect(0, 0, 720, 1280);
  }
  ctx.drawImage(image, (720 - width) / 2, (1280 - height) / 2, width, height);
  if (hit) {
    // A short diagonal wipe across the punch-in with a trailing strip of magnified footage.
    const x = (distance / 0.19) * 610 + 360;
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x + 158, 0);
    ctx.lineTo(x - 58, 1280);
    ctx.lineTo(x - 216, 1280);
    ctx.closePath();
    ctx.clip();
    ctx.drawImage(image, 360 - width * 0.58, 640 - height * 0.58, width * 1.16, height * 1.16);
    ctx.globalAlpha = 0.62 * hit;
    ctx.fillStyle = gradient(ctx, options, 0, 720);
    ctx.fillRect(0, 0, 720, 1280);
    ctx.restore();
  }
}

// A small expanding glass player, with an animated cursor and a beat-driven equalizer.
function player(ctx: Pen, options: Options, t: number, duration: number) {
  const { local, bar, pulse, index } = beatAt(t, options.style);
  if (index % 4 !== 0) return;
  const end = Math.min(bar, duration - (t - local));
  const visible = ease((end - local) / 0.32);
  const open = ease((local - 0.15) / 0.45) * visible;
  const x = 52,
    y = 157 + (1 - ease(local / 0.34)) * 28;
  ctx.save();
  ctx.globalAlpha = visible;
  const pane = ctx.createLinearGradient(45, y, 280, y + 85);
  pane.addColorStop(0, "#282440e8");
  pane.addColorStop(1, "#131525ab");
  ctx.shadowColor = "#0004";
  ctx.shadowBlur = 16;
  pill(ctx, x, y, 84 + 246 * open, 84, 42, pane);
  ctx.shadowBlur = 0;
  ctx.strokeStyle = "#ffffff52";
  ctx.lineWidth = 1.5;
  ctx.stroke();
  pill(ctx, x + 11, y + 11, 62, 62, 31, gradient(ctx, options, x + 11, 62));
  const ink = "#191634";
  if (local < 0.46) {
    ctx.beginPath();
    ctx.moveTo(x + 35, y + 29);
    ctx.lineTo(x + 55, y + 42);
    ctx.lineTo(x + 35, y + 55);
    ctx.fillStyle = ink;
    ctx.fill();
  } else {
    pill(ctx, x + 32, y + 30, 7, 24, 3, ink);
    pill(ctx, x + 46, y + 30, 7, 24, 3, ink);
  }
  for (let i = 0; i < 24; i++) {
    const h =
      6 +
      (10 + 22 * pulse) * (0.55 + 0.45 * Math.sin(i * 2.4 + local * 11)) +
      9 * Math.sin(i * 1.9) ** 2;
    if (i * 9 > open * 230 - 16) break;
    pill(
      ctx,
      x + 91 + i * 9,
      y + 42 - h / 2,
      5,
      h,
      3,
      i / 24 < local / end ? styles[options.style].end : "#ffffff91",
    );
  }
  if (local < 0.93) {
    const blink = ease((local - 0.46) / 0.38);
    ctx.globalAlpha *= 1 - blink;
    ctx.beginPath();
    ctx.arc(x + 42, y + 42, 29 + 30 * blink, 0, 2 * Math.PI);
    ctx.strokeStyle = "#fff";
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.translate(x + 47 + 85 * (1 - ease(local / 0.46)), y + 48 + 68 * (1 - ease(local / 0.46)));
    ctx.rotate(-0.18);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(33, 26);
    ctx.lineTo(18, 28);
    ctx.lineTo(8, 40);
    ctx.closePath();
    ctx.fillStyle = "white";
    ctx.fill();
    ctx.strokeStyle = "#241643";
    ctx.stroke();
  }
  ctx.restore();
}

function kinetic(ctx: Pen, options: Options, t: number, duration: number) {
  const { bar, pulse, local } = beatAt(t, options.style);
  ctx.save();
  const intro = Math.min(duration, bar * 1.2);
  if (t < intro && options.title.trim()) {
    const enter = ease(t / 0.44);
    const exit = ease((intro - t) / 0.38);
    ctx.globalAlpha = exit;
    const shade = ctx.createLinearGradient(0, 480, 0, 900);
    shade.addColorStop(0, "#0a071000");
    shade.addColorStop(0.56, "#09061780");
    shade.addColorStop(1, "#09061700");
    ctx.fillStyle = shade;
    ctx.fillRect(0, 480, 720, 420);
    ctx.translate(360, 708 + 40 * (1 - enter));
    ctx.textAlign = "center";
    ctx.font = font(83);
    ctx.shadowColor = "#0007";
    ctx.shadowBlur = 18;
    ctx.fillStyle = "white";
    const title = options.title.trim();
    const size = clamp(572 / Math.max(1, ctx.measureText(title).width), 0.35, 1);
    ctx.font = font(83 * size);
    ctx.fillText(title, 0, 0, 580);
    const w = 52 + 108 * enter;
    pill(ctx, -w / 2, 25, w, 8, 4, gradient(ctx, options, -w / 2, w));
  }
  ctx.restore();
  ctx.save();
  const color = gradient(ctx, options, 58, 564);
  // Fine progress rail and four musical subdivisions stay inside social safe areas.
  for (let i = 0; i < 4; i++) {
    const x = 58 + i * 143;
    pill(ctx, x, 1060, 135, 6, 3, "#11132366");
    const done = clamp((t / duration) * 4 - i);
    if (done) pill(ctx, x, 1060, 135 * done, 6, 3, color);
  }
  ctx.translate(655, 1063);
  ctx.rotate((local / bar) * Math.PI * 0.5);
  const r = 10 + pulse * 7;
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const angle = (i * Math.PI) / 4;
    const radius = i % 2 ? r * 0.32 : r;
    ctx.lineTo(Math.cos(angle) * radius, Math.sin(angle) * radius);
  }
  ctx.fillStyle = styles[options.style].end;
  ctx.fill();
  ctx.restore();
}

function caption(ctx: Pen, cue: Cue, t: number, options: Options) {
  const words = cue.text.split(/\s+/);
  let active = 0;
  for (let i = 1; i < cue.words.length; i++) if (t >= cue.words[i]) active = i;
  ctx.save();
  ctx.translate(352, 935 + (1 - ease((t - cue.start) / 0.15)) * 22);
  ctx.font = font(56);
  ctx.textBaseline = "middle";
  const widths = words.map((word) => ctx.measureText(word).width);
  const full = widths.reduce((a, b) => a + b, 0) + 22 * (words.length - 1);
  const scale = Math.min(1, 566 / Math.max(1, full));
  ctx.scale(scale, Math.max(scale, 0.64));
  let x = -full / 2;
  pill(ctx, x - 26, -47, full + 52, 94, 24, "#090918d9");
  for (const [i, word] of words.entries()) {
    if (i === active) {
      const pop = 1 - ease((t - cue.words[i]) / 0.13);
      pill(
        ctx,
        x - 10,
        -37 - pop * 4,
        widths[i] + 20,
        74 + pop * 8,
        16,
        gradient(ctx, options, x, widths[i]),
      );
    }
    ctx.fillStyle = i === active ? "#100f20" : "#ffffff";
    ctx.fillText(word, x, 2);
    x += widths[i] + 22;
  }
  ctx.restore();
}

// Share one normalized 720 × 1280 layout across the monitor and the encoder.
export function paint(
  ctx: Pen,
  image: Image,
  time: number,
  duration: number,
  options: Options,
  cues: Cue[],
) {
  ctx.save();
  ctx.scale(ctx.canvas.width / 720, ctx.canvas.height / 1280);
  backdrop(ctx, image, options, time);
  if (options.cards) player(ctx, options, time, duration);
  if (options.motion) kinetic(ctx, options, time, duration);
  if (options.captions) {
    const cue = cues.find((item) => item.start <= time && time < item.end);
    if (cue) caption(ctx, cue, time, options);
  }
  ctx.restore();
}
