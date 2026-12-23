import type { MotionTime } from "./motion";
import type { TemplateId } from "./templates";
export type Pen = CanvasRenderingContext2D;
export type Color = string | CanvasGradient;
export type Stage = MotionTime & {
  id: TemplateId;
  ink: string;
  accent: string;
  second: string;
  width: number;
  height: number;
  fit: boolean;
  cards: boolean;
  frame: HTMLCanvasElement;
};
export const tau = 2 * Math.PI;
export const sans = '"RK Inter","Noto Sans Devanagari",system-ui,sans-serif';
export const serif = 'Georgia,"Times New Roman","Noto Serif Devanagari",serif';
export const white = "#fffdf6";
export function mix(a: number, b: number, ratio: number) {
  return a + ratio * (b - a);
}
// Seeded variation keeps all particles in the same position on scrub/re-render.
export function rand(i: number) {
  const n = Math.sin(i * 173.337 + 24.871) * 11789.873;
  return n - Math.floor(n);
}

export function line(c: Pen, col: Color, width = 2) {
  c.strokeStyle = col;
  c.lineWidth = width;
  c.lineJoin = "round";
  c.lineCap = "round";
  c.stroke();
}
export function rect(c: Pen, x: number, y: number, w: number, h: number, r: number, col: Color) {
  c.beginPath();
  c.roundRect(x, y, w, h, r);
  c.fillStyle = col;
  c.fill();
}
export function circle(c: Pen, x: number, y: number, r: number, col: Color) {
  c.beginPath();
  c.arc(x, y, r, 0, tau);
  c.fillStyle = col;
  c.fill();
}
export function flare(c: Pen, x: number, y: number, r: number, col: string) {
  const glow = c.createRadialGradient(x, y, 0, x, y, r);
  glow.addColorStop(0, col);
  glow.addColorStop(1, col.slice(0, 7) + "00");
  c.fillStyle = glow;
  c.fillRect(x - r, y - r, r * 2, r * 2);
}
export function shadow(c: Pen, blur: number, color: string, y = 0) {
  const m = c.getTransform();
  const scale = Math.hypot(m.a, m.b);
  c.shadowBlur = blur * scale;
  c.shadowOffsetY = y * scale;
  c.shadowColor = color;
}
export function sparkle(
  c: Pen,
  x: number,
  y: number,
  r: number,
  col: Color,
  angle = 0,
  keyline?: string,
) {
  c.save();
  c.translate(x, y);
  c.rotate(angle);
  c.beginPath();
  c.moveTo(0, -r);
  for (let i = 0; i < 4; i++) {
    c.quadraticCurveTo(r * 0.1, -r * 0.1, r, 0);
    c.rotate(Math.PI / 2);
  }
  c.closePath();
  c.fillStyle = col;
  c.fill();
  if (keyline) line(c, keyline, 4);
  c.restore();
}
export function arrow(c: Pen, x: number, y: number, r: number, col: string) {
  c.beginPath();
  c.moveTo(x - r * 0.6, y - r);
  c.lineTo(x + r * 0.4, y);
  c.lineTo(x - r * 0.6, y + r);
  line(c, col, r * 0.42);
}
export function arc(
  c: Pen,
  x: number,
  y: number,
  r: number,
  start: number,
  length: number,
  col: Color,
  size = 2,
) {
  c.beginPath();
  c.arc(x, y, r, start, start + length);
  line(c, col, size);
}
export function tint(c: Pen, s: Stage, color: Color) {
  c.fillStyle = color;
  c.fillRect(-s.width / 2, -s.height / 2, s.width, s.height);
}
export function sheen(c: Pen, x: number, w: number, h: number, alpha: number) {
  c.save();
  c.globalCompositeOperation = "screen";
  c.globalAlpha *= alpha;
  c.transform(1, 0, -0.36, 1, x, 0);
  const light = c.createLinearGradient(-w, 0, w, 0);
  light.addColorStop(0, "#fff0");
  light.addColorStop(0.55, "#ffffffe0");
  light.addColorStop(1, "#fff0");
  c.fillStyle = light;
  c.fillRect(-w, -h, w * 2, h * 2);
  c.restore();
}
// Draw a live crop of the already graded frame, without a second video decoder.
export function crop(c: Pen, s: Stage, w: number, h: number, zoom = 1, anchor = 0.5) {
  const src = s.frame;
  const scale = Math.max(w / src.width, h / src.height) * zoom;
  const sw = w / scale,
    sh = h / scale;
  c.drawImage(
    src,
    (src.width - sw) * anchor,
    (src.height - sh) * anchor,
    sw,
    sh,
    -w / 2,
    -h / 2,
    w,
    h,
  );
}

const buffers = new WeakMap<Pen, HTMLCanvasElement>();
export function bufferFor(c: Pen, w: number, h: number) {
  let b = buffers.get(c);
  if (!b) {
    b = document.createElement("canvas");
    buffers.set(c, b);
  }
  if (b.width !== w) b.width = w;
  if (b.height !== h) b.height = h;
  return b;
}
