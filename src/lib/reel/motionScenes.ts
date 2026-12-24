import { isEditorial } from "./collection";
import { editorialScene } from "./editorial";
import { bounce, out, smooth } from "./motion";
import {
  type Pen,
  type Stage,
  arc,
  arrow,
  circle,
  crop,
  flare,
  line,
  mix,
  rand,
  rect,
  shadow,
  sheen,
  sparkle,
  tau,
  tint,
  white,
  bufferFor,
} from "./motionGraphics";

// Vertical slices fly in at different depths. Avoid cropping a fit-to-screen clip.
function punch(c: Pen, s: Stage) {
  const { width: w, height: h, scene, t, u, accent, ink, kick } = s;
  if (scene > 0) {
    c.save();
    c.globalAlpha *= scene;
    if (!s.fit) {
      c.transform(1, 0, -0.15, 1, 0, 0);
      for (const dir of [-1, 1]) {
        c.save();
        const up = 1 - out(u * 2.7);
        const x =
          dir * (w * (0.276 + 0.078 * (1 - scene) + 0.029 * Math.sin(t * 3)) - up * w * 0.1);
        c.beginPath();
        c.rect(dir > 0 ? x : -w, -h / 2, dir > 0 ? w : x + w, h);
        c.clip();
        c.transform(1, 0, 0.15, 1, 0, 0);
        c.translate(dir * w * 0.225, dir * h * (0.09 * up + 0.021 * Math.sin(6 * t)));
        crop(c, s, w, h, 1.28 + 0.23 * up);
        c.fillStyle = "#100e2270";
        c.fillRect(-w, -h, 2 * w, 2 * h);
        c.globalCompositeOperation = "screen";
        c.globalAlpha *= 0.33;
        c.fillStyle = accent;
        c.fillRect(-w, -h, 2 * w, 2 * h);
        c.restore();
        c.fillStyle = accent;
        c.fillRect(x, -h * 0.5, 4, h);
        c.fillStyle = ink;
        c.fillRect(x + dir * 13, -h * 0.5, 6, h);
      }
    }
    c.restore();
  }
  const unit = Math.min(w / 720, h / 960);
  c.save();
  c.scale(unit, unit);
  const center = (-0.084 * h) / unit;
  c.globalAlpha *= 0.47 * scene;
  for (let i = 0; i < 3; i++) {
    const r = 168 + 99 * out((u - 0.055 * i) * 2.7) + i * 34;
    const a = dirAngle(t, i);
    arc(c, 0, center, r, a, Math.PI * 0.81, i === 0 ? white : accent, i === 0 ? 4 : 2);
    arc(c, 0, center, r, a + Math.PI, Math.PI * 0.8, i === 0 ? white : accent, i === 0 ? 4 : 2);
    circle(c, Math.cos(a) * r, center + Math.sin(a) * r, 7, accent);
  }
  c.restore();
  c.save();
  const f = 0.16 + 0.75 * scene + (s.max ? 0.09 : 0);
  c.globalAlpha *= f;
  c.translate(0, -h * 0.068);
  for (let i = 0; i < 42; i++) {
    const angle = (i * tau) / 42;
    const l = rand(i + 10);
    const r = (0.31 + l * 0.16) * w + (1 - s.phase) * 38;
    const far = r + (15 + kick * 119) * rand(i + 5);
    if (Math.abs(Math.cos(angle)) < 0.44) continue;
    c.beginPath();
    c.moveTo(r * Math.cos(angle), (r * Math.sin(angle) * h) / w);
    c.lineTo(far * Math.cos(angle), (far * Math.sin(angle) * h) / w);
    line(c, i % 3 ? white : accent, rand(i) * 4 + 1);
  }
  c.restore();
  c.save();
  c.translate(-w * 0.408, -h * 0.385);
  c.transform(1, 0, -0.32, 1, 0, 0);
  for (let i = 0; i < 11; i++) {
    rect(c, i * 11, 0, 6, 21 + kick * 13, 0, i / 11 <= s.t / s.duration ? accent : "#ffffff9c");
  }
  c.restore();
  c.save();
  c.translate(w * 0.34, h * 0.34);
  for (let i = 0; i < 3; i++)
    arrow(c, i * 25 + 10 * s.phase, 0, 15, i === Math.floor(s.phase * 3) ? accent : white);
  c.restore();
}
function dirAngle(t: number, i: number) {
  return (i % 2 ? -1 : 1) * (t * (1 + i * 0.56) + i * 2.4);
}

function film(c: Pen, s: Stage) {
  const { width: w, height: h, scene, t, u, accent } = s;
  if (scene > 0) {
    const start = 1 - out(u / 0.52);
    const fw = mix(w, w * (0.815 - 0.13 * start), scene);
    const fh = mix(h, h * (0.74 - 0.11 * start), scene);
    c.save();
    c.globalAlpha *= scene * 0.86;
    tint(c, s, "#220f18");
    c.restore();
    c.save();
    c.translate(0, scene * h * (0.12 * start + 0.024 * Math.cos(2 * t)));
    c.rotate(scene * (-0.092 + 0.31 * start + 0.047 * Math.sin(t * 2.4)));
    c.save();
    shadow(c, 43, "#170613cc", 22);
    rect(c, -fw / 2 - 32, -fh * 2, fw + 64, fh * 4, 4, "#221818");
    c.restore();
    // The passing frames above and below the gate remain live.
    for (const k of [-1, 0, 1]) {
      c.save();
      c.translate(0, k * (fh + 31));
      c.beginPath();
      c.roundRect(-fw / 2, -fh / 2, fw, fh, 9 * scene);
      c.clip();
      crop(c, s, fw, fh, 1 + (k ? 0.37 : 0.028 * Math.sin(2 * t) ** 2) * scene, k < 0 ? 0.28 : 0.6);
      if (k) {
        c.fillStyle = "#330f1d73";
        c.fillRect(-fw / 2, -fh / 2, fw, fh);
      }
      c.restore();
    }
    c.globalAlpha *= scene;
    for (let i = -18; i <= 18; i++) {
      const y = i * 53 + ((t * 70) % 53);
      for (const d of [-1, 1])
        rect(c, d * (fw / 2 + 16) - 8, y, 16, 24, 4, i % 6 ? "#ffe4c1a8" : accent);
    }
    c.restore();
  }
  c.save();
  c.globalCompositeOperation = "screen";
  const x = w * (0.5 - 1.28 * smooth(u / 0.72));
  flare(c, x, -0.29 * h, w * 0.81, "#ff863c66");
  flare(c, -w * 0.48, h * (0.3 - 0.45 * Math.sin(t * 1.26)), w * 0.45, "#eb551d55");
  if (scene) {
    c.globalAlpha *= scene * 0.6;
    sheen(c, x * 2.8, w * 0.2, h, 0.35);
  }
  c.restore();
  // Specks of dust drift independently, with no random frame-to-frame flicker.
  for (let i = 0; i < (s.max ? 52 : 24); i++) {
    const velocity = rand(i) * 0.09;
    const px = w * (rand(i + 42) - 0.5 + 0.017 * Math.sin(t + i));
    const py = h * (0.5 - ((rand(i + 14) + velocity * t) % 1));
    c.save();
    c.globalAlpha *= 0.25 + 0.66 * Math.sin(t * 1.9 + i) ** 2;
    if (i % 13 === 0) sparkle(c, px, py, 6 + 6 * Math.sin(i + t * 2) ** 2, white, t / 2);
    else circle(c, px, py, 1 + rand(i) * 2.7, "#fff3d4");
    c.restore();
  }
  const mask = h * (0.038 + 0.026 * scene);
  c.fillStyle = "#160d10";
  c.fillRect(-w / 2, -h / 2, w, mask);
  c.fillRect(-w / 2, h / 2 - mask, w, mask);
  const a = s.t / s.duration;
  rect(c, -112, h * 0.5 - mask * 0.54, 224, 1.5, 1, "#fbe1b45c");
  sparkle(c, -112 + 224 * a, h * 0.5 - mask * 0.54, 9, accent);
}

// Project a rotating phone about its vertical axis. Constant-depth strips keep
// the screen, bezel and specular reflection attached to the same camera plane.
function screen(c: Pen, s: Stage, w: number, h: number, yaw: number) {
  const total = Math.max(1, Math.min(s.max ? 80 : 50, Math.ceil(Math.abs(yaw) * 196)));
  const density = Math.min(1.5, c.canvas.width / s.width);
  const canvas = bufferFor(
    s.frame.getContext("2d")!,
    Math.round(s.width * density),
    Math.round(s.height * density),
  );
  const g = canvas.getContext("2d")!;
  g.save();
  g.clearRect(0, 0, canvas.width, canvas.height);
  g.translate(canvas.width / 2, canvas.height / 2);
  g.scale(canvas.width / w, canvas.height / h);
  const rim = g.createLinearGradient(-w / 2, -h / 2, w / 2, h / 2);
  for (const [i, color] of [white, s.accent, "#41416b", "#989ac4", "#262539", s.second].entries())
    rim.addColorStop(i / 5, color);
  const bezel = s.scene * 12;
  rect(g, -w / 2, -h / 2, w, h, 54 * s.scene, rim);
  rect(
    g,
    -w / 2 + bezel * 0.4,
    -h / 2 + bezel * 0.4,
    w - bezel * 0.8,
    h - bezel * 0.8,
    51 * s.scene,
    "#10101f",
  );
  g.beginPath();
  g.roundRect(-w / 2 + bezel, -h / 2 + bezel, w - 2 * bezel, h - 2 * bezel, 44 * s.scene);
  g.clip();
  crop(g, s, w, h);
  if (s.scene) {
    sheen(g, w * (2.1 * smooth(s.u / 0.68) - 1.2), w * 0.37, h, s.scene * 0.47);
    rect(g, -w * 0.14, -h / 2 + 22, w * 0.28, 23, 15, "#09091b");
    circle(g, w * 0.095, -h / 2 + 33, 6, "#37375b");
  }
  g.restore();
  const proj = (x: number) => 1 / (1 + (x * Math.sin(yaw)) / (w * 1.06));
  const cos = Math.cos(yaw);
  // Clip to the projected outline instead of exposing the steps between the
  // texture strips. Project the corner control points with the same lens.
  const xy = (x: number, y: number): [number, number] => [x * cos * proj(x), y * proj(x)];
  const a = w * 0.5,
    b = h * 0.5,
    r = 50 * s.scene;
  const edge = new Path2D();
  edge.moveTo(...xy(-a + r, -b));
  edge.lineTo(...xy(a - r, -b));
  edge.quadraticCurveTo(...xy(a, -b), ...xy(a, -b + r));
  edge.lineTo(...xy(a, b - r));
  edge.quadraticCurveTo(...xy(a, b), ...xy(a - r, b));
  edge.lineTo(...xy(-a + r, b));
  edge.quadraticCurveTo(...xy(-a, b), ...xy(-a, b - r));
  edge.lineTo(...xy(-a, -b + r));
  edge.quadraticCurveTo(...xy(-a, -b), ...xy(-a + r, -b));
  edge.closePath();
  c.save();
  c.fillStyle = "#0b1229";
  c.fill(edge);
  c.clip(edge);
  for (let i = 0; i < total; i++) {
    const left = w * (i / total - 0.5),
      right = w * ((i + 1) / total - 0.5);
    const a = cos * left * proj(left),
      b = cos * right * proj(right);
    const zh = h * Math.max(proj(left), proj(right));
    c.drawImage(
      canvas,
      (i * canvas.width) / total,
      0,
      canvas.width / total,
      canvas.height,
      a,
      -zh / 2,
      b - a + 0.85,
      zh,
    );
  }
  c.restore();
  c.strokeStyle = s.accent;
  c.lineWidth = 3.5 * s.scene;
  c.stroke(edge);
}
function tech(c: Pen, s: Stage) {
  const { width: w, height: h, scene: tween, t, u, accent, second, kick } = s;
  if (tween > 0) {
    c.save();
    c.globalAlpha *= tween;
    tint(c, s, "#060723ed");
    flare(c, w * 0.06, -h * 0.2, w * 0.76, "#344ff2a0");
    flare(c, -w * 0.4, h * 0.25, w * 0.68, "#1669a98c");
    const step = 56;
    c.beginPath();
    for (let i = -w; i <= w; i += step) {
      const x = i + ((t * 19) % step);
      c.moveTo(x, -h * 0.5);
      c.lineTo(x, h * 0.5);
    }
    for (let i = -h; i < h; i += step) {
      const y = i + ((t * 32) % step);
      c.moveTo(-w * 0.5, y);
      c.lineTo(w * 0.5, y);
    }
    line(c, "#aac6ff24", 1.5);
    for (let i = 0; i < 4; i++) {
      c.save();
      c.rotate(-0.4 + i * 0.21);
      c.beginPath();
      c.ellipse(0, 0, w * (0.68 + 0.065 * i), h * (0.18 + 0.044 * i), 0, 0, tau);
      line(c, "#a3faff47", 1.8);
      const a = t * (1.1 + 0.25 * i) + i * 4;
      circle(
        c,
        w * (0.68 + 0.065 * i) * Math.cos(a),
        h * (0.18 + 0.044 * i) * Math.sin(a),
        6,
        accent,
      );
      c.restore();
    }
    c.restore();
    c.save();
    const fly = 1 - out(u / 0.45);
    const fw = mix(w, Math.min(w * 0.667, h * 0.465) * (1 - 0.25 * fly), tween);
    const fh = mix(h, h * (0.668 - 0.17 * fly), tween);
    c.translate(
      w * tween * (0.035 * Math.sin(t * 1.82) - 0.12 * fly),
      h * tween * (0.016 * Math.sin(t * 2.04) + 0.09 * fly),
    );
    c.rotate(tween * (-0.128 + 0.096 * Math.sin(t * 2.4) - 0.36 * fly));
    const yaw = tween * (0.48 * Math.cos(t * 2.52) + 0.31 * fly);
    if (s.max) flare(c, 0, 0, w * 0.63, "#5cbfffa6");
    screen(c, s, fw, fh, yaw);
    c.restore();
  }
  if (!s.cards) return;
  const reveal = out((u - 0.037) / 0.19) * tween;
  if (reveal <= 0) return;
  const unit = Math.min(w / 720, h / 1090);
  c.save();
  c.scale(unit, unit);
  c.globalAlpha *= reveal;
  const press = smooth((u - 0.32) / 0.065) - smooth((u - 0.39) / 0.08);
  // A floating edit timeline, with the pointer sliding the playhead on beat.
  c.translate(96 + (1 - reveal) * 252, (0.288 * h) / unit + Math.sin(t * 3) * 17);
  c.rotate(0.066);
  const glass = c.createLinearGradient(-186, -58, 200, 42);
  glass.addColorStop(0, "#111529fa");
  glass.addColorStop(1, "#272743ed");
  c.save();
  shadow(c, 35, "#050a2b85", 12);
  rect(c, -190, -60, 380, 121, 24, glass);
  c.restore();
  line(c, "#d7e0ff91", 1.8);
  const x = -143 + 286 * smooth((u - 0.32) / 0.46);
  for (let i = 0; i < 7; i++) rect(c, -162 + 47 * i, -35, 42, 29, 6, i < 5 ? accent : second);
  for (let i = 0; i < 42; i++) {
    const height = 5 + 25 * rand(i) + kick * 7;
    rect(c, -162 + i * 7.8, 22 - height / 2, 4.5, height, 2, i * 7.8 - 162 < x ? white : second);
  }
  rect(c, x - 2.5, -48, 5, 97, 2.5, white);
  const ripple = smooth((u - 0.35) / 0.22);
  c.save();
  c.globalAlpha *= 1 - ripple;
  arc(c, x, 0, 13 + 70 * ripple, 0, tau, white, 4);
  c.restore();
  c.translate(x + 9 + 82 * (1 - out(u / 0.35)), 3 + 75 * (1 - out(u / 0.35)));
  c.rotate(-0.22);
  c.scale(1 - 0.25 * press, 1 - 0.25 * press);
  c.beginPath();
  c.moveTo(0, 0);
  c.lineTo(41, 34);
  c.lineTo(23, 34);
  c.lineTo(13, 52);
  c.closePath();
  c.fillStyle = white;
  c.fill();
  line(c, "#090b23", 3);
  c.restore();
}

// A circular video aperture with a moving radial equalizer and printed index.
function mic(c: Pen, s: Stage) {
  const { width: w, height: h, scene, t, u, accent, ink, kick } = s;
  const r = Math.min(w, h) * 0.388;
  const y = -0.125 * h * scene;
  if (scene > 0) {
    c.save();
    c.globalAlpha *= scene;
    tint(c, s, "#101012f2");
    flare(c, w * 0.42, -h * 0.33, w * 0.77, "#89422193");
    for (let row = -18; row < 18; row++) {
      const a = (row * h) / 31 + ((t * 18) % (h / 31));
      rect(c, -w / 2, a, w, 0.9, 0, "#ededed18");
    }
    c.restore();
    c.save();
    c.translate(0, y);
    const radius = mix(Math.hypot(w, h) * 0.5, r * (0.73 + 0.27 * bounce(u / 0.56)), scene);
    c.save();
    c.beginPath();
    c.arc(0, 0, radius, 0, tau);
    c.clip();
    c.translate(0, -y * (1 - scene));
    crop(c, s, w, h, 1 + 0.25 * scene, 0.5);
    c.restore();
    c.globalAlpha *= scene;
    const count = 96;
    for (let i = 0; i < count; i++) {
      const angle = (i * tau) / count + t * 0.32;
      const amp = (0.26 + 0.7 * Math.sin(3.5 * angle + t * 4) ** 2) * (0.55 + rand(i + 5) * 0.45);
      const length = 6 + (33 + kick * 43) * amp;
      const xa = Math.cos(angle),
        ya = Math.sin(angle);
      c.beginPath();
      c.moveTo(xa * (radius + 14), ya * (radius + 14));
      c.lineTo(xa * (radius + 14 + length), ya * (radius + 14 + length));
      line(c, i % 12 < 8 ? accent : "#efe8dd", 4);
    }
    arc(c, 0, 0, radius + 3, 0, tau, white, 2);
    arc(c, 0, 0, radius + 65, t * 1.32, 4.65, accent, 2.5);
    const a = t * 1.32;
    circle(c, (radius + 65) * Math.cos(a), (radius + 65) * Math.sin(a), 11, accent);
    c.restore();
  }
  c.save();
  c.translate(-w * 0.39, -h * 0.398);
  c.rotate(-0.075);
  const size = Math.min(w / 720, h / 960);
  c.scale(size, size);
  circle(c, 5, 0, 9 + 3 * kick, accent);
  c.font = "700 19px monospace";
  c.fillStyle = white;
  c.textAlign = "left";
  c.textBaseline = "middle";
  const digits = (n: number) => String(Math.floor(n)).padStart(2, "0");
  c.fillText(digits(t / 60) + "  " + digits(t % 60) + "  " + digits((t % 1) * 30), 30, 1);
  c.restore();
  if (!scene) {
    c.save();
    c.translate(w * 0.32, -h * 0.397);
    for (let n = -11; n <= 11; n++) {
      const length = 6 + (38 + kick * 21) * (Math.sin(8 * t + n) * 0.5 + 0.5) * Math.cos(n / 8);
      rect(c, n * 6, -length / 2, 3.5, length, 2, n < 0 ? accent : white);
    }
    c.restore();
  }
}

function sticker(
  c: Pen,
  x: number,
  y: number,
  r: number,
  angle: number,
  color: string,
  dark: string,
) {
  c.save();
  c.translate(x, y);
  c.rotate(angle);
  c.beginPath();
  for (let i = 0; i < 120; i++) {
    const a = (tau * i) / 120,
      b = r * (1 + 0.14 * Math.cos(8 * a));
    c.lineTo(b * Math.cos(a), b * Math.sin(a));
  }
  c.closePath();
  c.fillStyle = color;
  c.fill();
  line(c, white, 13);
  line(c, dark, 3);
  for (const i of [-1, 1]) rect(c, r * i * 0.255 - 4, -0.44 * r, 8, 0.39 * r, 4, dark);
  arc(c, 0, -0.07 * r, r * 0.53, 0.44, Math.PI - 0.88, dark, 5);
  c.restore();
}
function diary(c: Pen, s: Stage) {
  const { width: w, height: h, scene, t, u, accent, ink, second, kick } = s;
  if (scene > 0) {
    c.save();
    c.globalAlpha *= scene;
    tint(c, s, "#f9dceefa");
    flare(c, -w * 0.38, -h * 0.28, w * 0.74, "#c9a2ffb3");
    flare(c, w * 0.41, h * 0.4, w * 0.77, "#ffb5788a");
    c.beginPath();
    for (let x = -w; x < w; x += 40) {
      c.moveTo(x, -h);
      c.lineTo(x, h);
    }
    for (let y = -h; y < h; y += 40) {
      c.moveTo(-w, y);
      c.lineTo(w, y);
    }
    line(c, "#953a7d25", 1.4);
    c.restore();
    const fw = mix(w, w * 0.777, scene),
      fh = mix(h, h * 0.662, scene);
    for (let i = 2; i >= 0; i--) {
      const offset = 0.051 * (2 - i);
      const settle = bounce((u + 0.026 - offset) / 0.532);
      const sign = i === 1 ? -1 : 1;
      const fly = 0.58 * (1 - settle);
      c.save();
      c.translate(
        scene * sign * w * (i * 0.042 - 0.61 * fly),
        scene * h * (sign * 0.03 + fly * 0.56),
      );
      c.rotate(scene * (sign * (0.057 + i * 0.052) + Math.sin(t * 2 + i) * 0.044 - 0.66 * fly));
      const scale = 1 - 0.15 * fly * scene;
      c.scale(scale, scale);
      if (i > 0) c.globalAlpha *= scene;
      c.save();
      shadow(c, 24, "#6426475c", 14);
      const pad = scene * 22;
      rect(c, -fw / 2 - pad, -fh / 2 - pad, fw + 2 * pad, fh + pad + scene * 65, 6, white);
      c.restore();
      crop(c, s, fw, fh, 1 + i * 0.14, i === 1 ? 0.15 : 0.73);
      if (i) {
        c.fillStyle = i === 1 ? "#7a5aff52" : "#db983a3d";
        c.fillRect(-fw / 2, -fh / 2, fw, fh);
      }
      if (i === 0) {
        c.globalAlpha *= scene;
        c.save();
        c.translate(0, -fh * 0.5 - 18);
        c.rotate(-0.18);
        rect(c, -103, -24, 206, 48, 3, "#fff58ed9");
        for (let j = 0; j < 9; j++) rect(c, -94 + j * 23, -24, 8, 48, 2, "#ff879b80");
        c.restore();
        c.beginPath();
        c.moveTo(-fw * 0.34, fh / 2 + 37);
        c.bezierCurveTo(-fw * 0.17, fh / 2 - 12, 0, fh / 2 + 73, fw * 0.29, fh / 2 + 21);
        line(c, accent, 6);
      }
      c.restore();
    }
  }
  const x = w * (0.383 - 0.067 * scene),
    y = h * (0.388 - 0.111 * scene);
  const size = Math.min(w / 720, h / 1100);
  c.save();
  c.translate(x, -y);
  c.scale(size, size);
  sticker(c, 0, 0, (27 + 34 * scene) * (1 + 0.13 * kick), 0.26 * Math.sin(3 * t), second, ink);
  c.restore();
  c.save();
  c.translate(-x, y * 0.9);
  c.scale(size, size);
  sparkle(c, 0, 0, 31 + 24 * scene, accent, t, ink);
  sparkle(c, 42, -43, 22, white, -t, ink);
  c.restore();
  c.save();
  c.globalAlpha *= 0.22 + 0.78 * scene;
  for (let i = 0; i < (s.max ? 24 : 14); i++) {
    const p = (rand(i + 30) + t * (0.16 + 0.09 * rand(i))) % 1;
    const a = rand(i + 84);
    c.save();
    c.translate(
      (i % 2 ? -1 : 1) * w * (0.325 + 0.175 * a + 0.04 * Math.sin(p * tau + i)),
      (p - 0.5) * h,
    );
    c.rotate(12 * p + 4 * a);
    rect(c, -7, -14, 14, 28, 5, [accent, second, "#9573ff", white][i % 4]);
    c.restore();
  }
  c.restore();
}

const scenes = { punch, golden: film, tech, mic, diary };
export function drawScene(c: Pen, s: Stage) {
  const { width: w, height: h, scene, t, kick, max, id } = s;
  const strength =
    id === "punch"
      ? 1
      : id === "tech"
        ? 0.75
        : id === "diary"
          ? 0.55
          : id === "golden"
            ? 0.37
            : 0.25;
  c.save();
  const hit = s.impact * s.impact;
  const zoom = s.fit
    ? 1
    : 1 + strength * (0.038 + 0.022 * Math.sin(t * 2.6) + (max ? 0.068 : 0.027) * kick + 0.2 * hit);
  if (!s.fit) c.translate((zoom - 1) * w * 0.24 * Math.sin(t * 3.71), 0);
  c.drawImage(s.frame, (-w * zoom) / 2, (-h * zoom) / 2, w * zoom, h * zoom);
  c.restore();
  if (isEditorial(id)) editorialScene(c, s, id);
  else scenes[id](c, s);
  const shade = c.createLinearGradient(0, -h / 2, 0, h / 2);
  shade.addColorStop(0, "#0400182e");
  shade.addColorStop(0.45, "#04001800");
  shade.addColorStop(1, "#12081f4c");
  tint(c, s, shade);
  if (s.impact > 0 && !isEditorial(id)) transition(c, s);
}

// Cover the actual cut at the middle of each wipe. All surrounding frames use
// the current source only, so a future clip never needs to be decoded early.
function transition(c: Pen, s: Stage) {
  const { id, width: w, height: h, accent, second, ink, impact, wipe } = s;
  const p = smooth((wipe + 1) / 2);
  c.save();
  if (id === "punch") {
    c.transform(1, 0, -0.26, 1, 0, 0);
    const full = w + h * 0.26;
    for (let i = 0; i < 3; i++) {
      const x = full * ((p - 0.5) * 3.6 + (1 - i) * 0.19);
      const width = full * (i === 1 ? 1.07 : 1.16);
      rect(c, x - width / 2, -h / 2, width, h, 0, [accent, ink, accent][i]);
    }
    for (let i = -1; i <= 1; i++) arrow(c, full * (p - 0.5) * 2.8 + 110 * i, 0, 65, ink);
  } else if (id === "golden") {
    const x = (p - 0.5) * w * 1.8;
    c.globalCompositeOperation = "screen";
    c.globalAlpha *= smooth(impact * 1.45);
    flare(c, x, -h * 0.1, h * 1.3, "#ff641ce6");
    flare(c, -x, h * 0.28, w * 0.77, "#ffee98ee");
    sheen(c, x, w * 0.51, h, 0.7);
    for (let i = 0; i < 4; i++) rect(c, x + i * 15, -h * 0.5, i === 1 ? 7 : 2, h, 0, "#ffdf74ab");
  } else if (id === "tech") {
    for (let i = 0; i < 7; i++) {
      const dx = w / 7;
      const timing = smooth((p - 0.031 * i) * 1.23);
      const y = (timing - 0.5) * h * 3.42;
      const x = -w / 2 + i * dx;
      const g = c.createLinearGradient(x, y - h * 0.7, x, y + h * 0.7);
      g.addColorStop(0, accent);
      g.addColorStop(0.22, "#0d1640");
      g.addColorStop(0.8, "#220f39");
      g.addColorStop(1, second);
      rect(c, x - 1, y - h * 0.73, dx + 2, h * 1.46, 0, g);
      rect(c, x - 1, y + h * 0.73 - 8, dx + 2, 8, 0, white);
    }
  } else if (id === "mic") {
    const r = Math.hypot(w, h) * 0.5;
    const start = -Math.PI / 2 + Math.max(0, (p - 0.5) * 2) * tau;
    const finish = -Math.PI / 2 + Math.min(1, p * 2) * tau;
    c.beginPath();
    c.moveTo(0, 0);
    c.arc(0, 0, r, start, finish);
    c.closePath();
    c.fillStyle = ink;
    c.fill();
    arc(c, 0, 0, r * 0.56, start, finish - start, accent, r * 0.29);
    arc(c, 0, 0, r * 0.33, start, finish - start, white, 3);
  } else {
    for (let i = 0; i < 3; i++) {
      const y = (p - 0.5) * h * 3.5 + h * (i - 1) * 0.18;
      const fill = [accent, white, second][2 - i];
      rect(c, -w / 2, y - h * 0.55, w, h * 1.1, 0, fill);
      for (let k = 0; k < 6; k++) {
        circle(c, (k / 5 - 0.5) * w, y + h * 0.54, w * 0.126, fill);
        circle(c, (k / 5 - 0.5) * w, y - h * 0.54, w * 0.126, fill);
      }
    }
    sticker(c, 0, (p - 0.5) * h * 3.3, 87, (p - 0.5) * 3, accent, ink);
  }
  c.restore();
}
