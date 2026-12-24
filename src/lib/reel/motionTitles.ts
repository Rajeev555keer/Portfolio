import { isEditorial } from "./collection";
import { editorialTitle } from "./editorial";
import { bounce, out, smooth } from "./motion";
import {
  arc,
  arrow,
  line,
  rect,
  sans,
  serif,
  shadow,
  sparkle,
  white,
  type Color,
  type Pen,
  type Stage,
} from "./motionGraphics";
import { captionRows } from "./templates";
import { clamp } from "./plan";

// Apply staggered overshoot to display lettering. Keep connected scripts and
// emoji sequences as shaped runs, preserving the browser's kerning and joins.
function kineticLine(
  c: Pen,
  s: Stage,
  text: string,
  time: number,
  width: number,
  fill: Color,
  edge?: string,
) {
  const separated = /^[\x20-\x7E]+$/.test(text) && text.length < 17 && time < 0.55;
  const letters = separated ? Array.from(text) : [text];
  const direction = s.id === "mic" ? -1 : 1;
  let x = -width / 2;
  for (const [i, letter] of letters.entries()) {
    const w = separated ? c.measureText(letter).width : width;
    const delay = (i / letters.length) * 0.136;
    const travel = 1 - out((time - delay) / 0.28);
    const swell = 1 - bounce((time - delay) / 0.38);
    c.save();
    c.translate(x + w / 2, 0);
    x += w;
    if (s.id === "diary") {
      c.translate(0, swell * (i % 2 ? 90 : -107));
      c.rotate(swell * (i % 2 ? 0.5 : -0.5));
    } else if (s.id === "tech") {
      c.translate(48 * travel, travel * 46);
      c.scale(1, 1 - 0.74 * travel);
    } else if (s.id === "punch") {
      c.translate(-104 * travel, 35 * swell);
      c.scale(1 + 0.37 * swell, 1 - 0.29 * swell);
    } else {
      c.translate(0, 85 * travel * direction);
    }
    c.globalAlpha *= 1 - travel;
    if (edge) {
      c.lineJoin = "round";
      c.lineWidth = s.id === "diary" ? 20 : 10;
      c.strokeStyle = edge;
      c.strokeText(letter, 0, s.id === "diary" ? 6 : 4);
      c.strokeText(letter, 0, 0);
    }
    c.fillStyle = fill;
    c.fillText(letter, 0, 0);
    c.restore();
  }
}

function orbit(c: Pen, s: Stage, t: number) {
  c.save();
  c.rotate(-0.23);
  const a = Math.PI * 2 * out(t / 0.62);
  c.beginPath();
  c.ellipse(0, 0, 300, 122, 0, 0, a);
  line(c, "#fff1caac", 2.5);
  sparkle(c, Math.cos(a) * 300, Math.sin(a) * 122, 18 + 5 * s.kick, s.accent, s.t * 0.6);
  c.restore();
}

export function motionTitle(c: Pen, s: Stage, captionY?: number) {
  const { label, id, closing, accent, ink, second, labelTime: t } = s;
  if (!label) return;
  if (isEditorial(id)) return editorialTitle(c, id, s, captionY);
  const leave = closing ? 0 : smooth((t - 0.72) / 0.21);
  if (leave >= 1) return;
  const mic = id === "mic",
    tech = id === "tech",
    punch = id === "punch",
    diary = id === "diary",
    gold = id === "golden";
  const split = captionRows(label.split(/\s+/), true).map((words) => words.join(" "));
  const unit = Math.min(s.width / 720, s.height / 1080);
  const center =
    captionY !== undefined ? (captionY < 0.545 ? 0.758 : 0.315) : mic ? 0.602 : tech ? 0.47 : 0.5;
  c.save();
  c.translate(s.width / 2, s.height * center);
  const z = unit * (1 + (s.max ? 0.042 : 0.013) * Math.max(s.kick, s.wordHit) + leave * 0.32);
  c.scale(z, z);
  c.globalAlpha *= 1 - leave;
  c.textAlign = "center";
  c.textBaseline = "middle";
  c.translate(0, -leave * 105);
  if (punch) {
    c.rotate(-0.099);
    c.transform(1, 0, -0.16, 1, 0, 0);
  }
  if (diary) c.rotate(-0.084 + 0.04 * Math.cos(4.08 * s.t));
  if (gold) orbit(c, s, t);
  if (tech) {
    const k = out(t / 0.28);
    c.save();
    c.globalAlpha *= k;
    shadow(c, 44, "#5caaff70", 12);
    const panel = c.createLinearGradient(-280, -160, 314, 140);
    panel.addColorStop(0, "#161c35ef");
    panel.addColorStop(1, "#121127f5");
    rect(c, -303, -151, 606, 295, 46, panel);
    shadow(c, 0, ink);
    line(c, accent, 2.6);
    for (let i = 0; i < 3; i++)
      rect(c, -264 + 21 * i, -124, 13, 13, 7, i === 0 ? accent : "#b7b4de");
    const bar = out((t - 0.16) / 0.67);
    rect(c, -223, 118, 446, 5, 3, "#ffffff2a");
    rect(c, -223, 118, 446 * bar, 5, 3, accent);
    sparkle(c, -223 + 446 * bar, 120, 15, white, s.t);
    c.restore();
  }
  if (mic) {
    c.save();
    const enter = out((t + 0.01) / 0.35);
    c.translate(-288, 0);
    c.scale(enter, 1);
    rect(c, -23, -136, 616, 271, 4, "#0d0d0ff2");
    rect(c, -23, -136, 10, 271, 1, accent);
    c.restore();
  }
  for (const [i, value] of split.entries()) {
    const last = i === split.length - 1;
    const text = punch || mic || (gold && !last) ? value.toUpperCase() : value;
    const fontSize = gold
      ? last
        ? 161
        : 55
      : punch
        ? last
          ? 148
          : 134
        : diary
          ? 122
          : mic
            ? 137
            : 108;
    c.save();
    const y =
      split.length === 1
        ? 0
        : gold
          ? last
            ? 32
            : -72
          : (last ? 1 : -1) * (tech ? 51 : punch ? 65 : 59);
    const time = t + 0.043 - 0.058 * i;
    const direction = last ? 1 : -1;
    c.translate(0, y);
    c.font =
      gold && last
        ? "italic 600 " + fontSize + "px " + serif
        : (gold ? "650 " : "900 ") + fontSize + "px " + sans;
    if ("letterSpacing" in c)
      c.letterSpacing = gold && !last ? "9px" : gold ? "-3px" : punch ? "-7px" : "-5px";
    const width = Math.max(c.measureText(text).width, 1);
    const maxw = tech ? 499 : mic ? 528 : diary ? 512 : 540;
    const sx = Math.min(maxw / width, 1.16);
    const sy = Math.max(0.64, Math.min(1, sx * 1.6));
    if (punch && last) {
      c.save();
      const a = out(time / 0.28);
      c.translate((1 - a) * 447, 0);
      c.globalAlpha *= a;
      shadow(c, 13, "#0e052cb3", 10);
      rect(c, -305, -66, 610, 132, 3, accent);
      c.restore();
    }
    if (diary) c.rotate((last ? 1 : -1) * (0.049 + 0.03 * Math.cos(t * 8)));
    c.scale(sx, sy);
    if (mic || gold) {
      c.beginPath();
      c.rect(-width / 2 - 29, -fontSize * 0.58, width + 58, fontSize * 1.23);
      c.clip();
    }
    if (punch && s.max && time < 0.34) {
      c.save();
      c.lineWidth = 2.5;
      c.strokeStyle = last ? ink : white;
      const f = 1 - smooth(time / 0.34);
      for (let j = 0; j < 3; j++) {
        c.globalAlpha = f * 0.52;
        c.strokeText(text, direction * (j + 1) * 48 * f, -(j + 1) * 20 * f);
      }
      c.restore();
    }
    if (gold) shadow(c, 18, "#1a0714f5", 6);
    const fill = c.createLinearGradient(-width / 2, 0, width / 2, 0);
    fill.addColorStop(0, accent);
    fill.addColorStop(0.42, white);
    fill.addColorStop(1, second);
    const face = last ? (mic || diary ? accent : punch ? ink : fill) : white;
    if (diary) {
      c.save();
      c.translate(0, 9);
      c.globalAlpha *= smooth(time / 0.34);
      c.lineJoin = "round";
      c.lineWidth = 28;
      c.strokeStyle = white;
      c.strokeText(text, 0, 0);
      c.restore();
    }
    kineticLine(c, s, text, time, width, face, diary || (punch && !last) ? ink : undefined);
    c.restore();
  }
  if (punch) {
    const a = out((t - 0.1) / 0.3);
    c.globalAlpha *= a;
    for (let i = 0; i < 3; i++)
      arrow(c, 212 + 27 * i + 12 * s.phase, 166, 15, i === 1 ? white : accent);
    rect(c, -288, 159, 411 * a, 6, 2, white);
    rect(c, -288, 159, 411 * clamp(t), 6, 2, accent);
  }
  if (mic) {
    c.font = "900 168px " + serif;
    c.fillStyle = accent;
    c.translate(-225, -111);
    c.scale(out(t / 0.27), out(t / 0.27));
    c.fillText("“", 0, 0);
    arc(c, 463, 218, 7, 0, Math.PI * 2, accent, 7);
  }
  if (diary) {
    sparkle(c, -261, -97, 36 + 13 * s.kick, second, s.t * 0.32, ink);
    sparkle(c, 261, 50, 39 + 10 * s.kick, accent, -s.t * 0.32, ink);
  }
  c.restore();
}
