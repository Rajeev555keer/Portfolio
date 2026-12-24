import { type EditorialId } from "./collection";
import { captionRows } from "./templates";
import { bounce, out, smooth } from "./motion";
import { clamp, type Cue } from "./plan";
import {
  arc,
  arrow,
  circle,
  crop,
  flare,
  line,
  rand,
  rect,
  sans,
  serif,
  shadow,
  sheen,
  sparkle,
  tau,
  tint,
  white,
  type Pen,
  type Stage,
} from "./motionGraphics";

const black = "#111114";
const paper = "#fff9ee";
const mono = '"Courier New",monospace';
const face = {
  tour: "950 119px " + sans,
  strategist: "950 114px " + sans,
  cozy: "italic 700 105px " + serif,
  vox: "900 111px " + serif,
  sequence: "italic 700 118px " + serif,
  house: "500 96px " + sans,
  aura: "950 146px " + sans,
  bulletin: "900 82px " + sans,
  tiles: "900 96px " + sans,
  commentator: "italic 950 102px " + sans,
  chronicle: "500 110px " + serif,
} satisfies Record<EditorialId, string>;

function corners(c: Pen, w: number, h: number, r: number, col: string) {
  for (const x of [-1, 1])
    for (const y of [-1, 1]) {
      c.save();
      c.scale(x, y);
      c.beginPath();
      c.moveTo(w / 2 - r, h / 2);
      c.lineTo(w / 2, h / 2);
      c.lineTo(w / 2, h / 2 - r);
      line(c, col, 3);
      c.restore();
    }
}

// The source has already been rotated, framed and graded. All extra panes use
// this same frame, so an edit never needs more than one live video decoder.
export function editorialScene(c: Pen, s: Stage, id: EditorialId) {
  const { width: w, height: h, accent: a, second: b, kick, t, max, scene, impact, wipe } = s;
  const edge = Math.min(w, h);
  const amount = max ? 1 : 0.55;
  const travel = out(s.u / 0.38);
  const beat = (s.phase + (Math.floor(s.t / s.beat) % 4)) / 4;
  c.save();
  switch (id) {
    case "tour": {
      const y = -h * 0.34;
      c.globalAlpha = amount * (0.48 + 0.52 * scene);
      c.beginPath();
      for (let i = 0; i <= 36; i++) {
        const x = i / 36;
        c.lineTo((x - 0.5) * w * 0.82, y + Math.sin(x * 8 + t) * 20 + Math.cos(x * 5.4) * 30);
      }
      c.setLineDash([6, 11]);
      c.lineDashOffset = -t * 45;
      line(c, white, 3);
      c.setLineDash([]);
      const x = 0.17 + 0.66 * beat;
      const cy = y + Math.sin(x * 8 + t) * 20 + Math.cos(x * 5.4) * 30;
      circle(c, (x - 0.5) * w * 0.82, cy, 16 + kick * 6, black);
      circle(c, (x - 0.5) * w * 0.82, cy, 10, a);
      if (max) {
        for (let i = 0; i < 3; i++) arrow(c, w * 0.34 + i * 22, h * 0.34, 12, a);
      }
      break;
    }
    case "strategist": {
      const x = -w * 0.427;
      c.globalAlpha = amount;
      rect(c, x, -h * 0.38, 5, h * 0.76, 1, "#ffffff64");
      const position = clamp(t / s.duration);
      rect(c, x, h * (0.38 - 0.76 * position), 5, h * 0.76 * position, 1, a);
      for (let j = 0; j < 5; j++) rect(c, x, h * (0.19 * j - 0.38), 20, 3, 0, white);
      if (max && !s.fit) {
        for (let i = 0; i < 3; i++) {
          c.save();
          const width = w * 0.105,
            height = h * 0.115;
          c.translate(w * 0.336, (i - 1) * height * 1.12 + h * 0.045 * (1 - travel));
          c.globalAlpha = scene * 0.86;
          c.beginPath();
          c.rect(-width / 2, -height / 2, width, height);
          c.clip();
          crop(c, s, width, height, 1.15 + kick * 0.08, 0.3 + i * 0.2);
          rect(c, -width / 2, -height / 2, 5, height, 0, a);
          c.restore();
        }
      }
      break;
    }
    case "cozy": {
      c.globalCompositeOperation = "screen";
      flare(c, -w * 0.46, h * (-0.36 + Math.sin(t) * 0.1), edge * 0.78, a + "85");
      flare(c, w * 0.37, h * 0.31, edge * 0.58, b + "6b");
      c.globalAlpha = amount;
      for (let i = 0; i < (max ? 12 : 5); i++) {
        const x = (i % 2 ? 1 : -1) * w * (0.28 + 0.17 * rand(i + 4));
        sparkle(
          c,
          x,
          h * (0.51 - ((rand(i + 33) + t * 0.063) % 1)),
          4 + rand(i + 7) * 14 + kick * 4,
          i % 2 ? b : a,
          t * 0.4 + i,
        );
      }
      break;
    }
    case "vox": {
      c.globalAlpha = 0.32 * amount;
      for (let i = -10; i <= 10; i++) {
        rect(c, i * 74, -h / 2, 1, h, 0, white);
        rect(c, -w / 2, i * 74, w, 1, 0, white);
      }
      c.globalAlpha = amount;
      c.translate(0, Math.sin(t * 1.8) * 8);
      for (const sign of [-1, 1]) {
        c.save();
        c.scale(sign, sign);
        c.beginPath();
        c.moveTo(-w / 2, -h / 2);
        for (let i = 0; i <= 96; i++)
          c.lineTo(w * (i / 96 - 0.5), -h * 0.412 + rand(i * 3) * 14 + Math.sin(i * 0.18) * 9);
        c.lineTo(w / 2, -h / 2);
        c.closePath();
        c.fillStyle = paper;
        c.fill();
        rect(c, -w * 0.4, -h * 0.472, w * 0.48 * travel, 16, 1, black);
        circle(c, w * 0.32, -h * 0.45, 16 + kick * 8, sign > 0 ? b : a);
        c.restore();
      }
      break;
    }
    case "sequence": {
      const hh = h * (0.055 + 0.04 * scene) * amount;
      for (const y of [-h / 2, h / 2 - hh]) rect(c, -w / 2, y, w, hh + 1, 0, black);
      c.globalCompositeOperation = "screen";
      flare(c, w * (0.5 + 0.13 * Math.cos(t)), h * 0.32, edge * 0.64, a + "70");
      if (max)
        for (let i = 0; i < 54; i++) {
          c.globalAlpha = 0.28 + 0.26 * Math.sin(t + i);
          circle(
            c,
            w * (rand(i) - 0.5),
            h * (((rand(82 + i) + t * 0.039) % 1) - 0.5),
            rand(9 + i) * 1.8 + 0.4,
            b,
          );
        }
      break;
    }
    case "house": {
      const wide = w * (0.84 + travel * 0.036),
        high = h * 0.816;
      c.globalAlpha = 0.8;
      corners(c, wide, high, edge * 0.075, a);
      for (let i = -1; i <= 1; i += 2) {
        rect(c, (i * wide) / 2, -high / 2, 1, high, 0, a);
        rect(c, -wide / 2, (i * high) / 2, wide, 1, 0, a);
      }
      if (max) sheen(c, w * (s.u * 1.8 - 0.9), w * 0.17, h, scene * 0.23);
      break;
    }
    case "aura": {
      c.save();
      c.globalCompositeOperation = "screen";
      flare(c, w * 0.38, h * (0.35 - 0.18 * Math.sin(t)), edge * 0.94, a + "8c");
      flare(c, -w * 0.45, -h * 0.4, edge * 0.75, b + "80");
      c.restore();
      if (!s.fit && max) {
        c.globalAlpha = 0.33 + 0.28 * scene;
        c.globalCompositeOperation = "screen";
        c.translate(8 + kick * 26, 0);
        crop(c, s, w, h, 1.04 + kick * 0.02);
      }
      break;
    }
    case "bulletin": {
      const bottom = h * 0.37;
      const left = -w * 0.42;
      const rail = w * 0.84;
      rect(c, left, bottom, rail, 9, 1, "#101622aa");
      rect(c, left, bottom, rail * clamp(t / s.duration), 9, 1, a);
      for (let i = 0; i < 5; i++) rect(c, left + (i * rail) / 4, bottom, 2, 9, 0, white);
      if (max) {
        c.translate(left, -h * 0.39);
        rect(c, 0, 0, 140 * travel, 37, 3, black);
        c.globalAlpha = travel;
        circle(c, 18, 18, 6 + kick * 2, a);
        c.fillStyle = white;
        c.font = "bold 21px " + mono;
        c.fillText(new Date(t * 1000).toISOString().slice(14, 19), 37, 25);
      }
      break;
    }
    case "tiles": {
      if (!s.fit) {
        c.globalAlpha = scene * amount;
        const ww = w / 2,
          hh = h / 2;
        for (let i = 0; i < 4; i++) {
          c.save();
          const k = i % 2 ? 1 : -1;
          c.translate((k * w) / 4, ((i < 2 ? -1 : 1) * h) / 4 + k * (1 - travel) * 60);
          const gap = 6 + kick * 6;
          c.beginPath();
          c.roundRect(-ww / 2 + gap, -hh / 2 + gap, ww - 2 * gap, hh - 2 * gap, 22);
          c.clip();
          crop(c, s, ww, hh, 1.02 + 0.06 * i + kick * 0.026, 0.2 + i * 0.2);
          if (i === Math.floor(beat * 4)) tint(c, s, a + "39");
          c.restore();
        }
      }
      c.globalAlpha = 0.9;
      for (let i = 0; i < 4; i++) {
        rect(c, (i - 1.5) * 36 - 12, h * 0.354, 24, 13, 4, i === Math.floor(beat * 4) ? a : white);
      }
      break;
    }
    case "commentator": {
      c.globalAlpha = amount;
      c.translate(w * 0.303, -h * 0.32);
      const radius = edge * 0.088 * (1 + 0.07 * kick);
      c.save();
      c.beginPath();
      c.arc(0, 0, radius, 0, tau);
      c.clip();
      crop(c, s, radius * 2, radius * 2, 1.24 + kick * 0.09);
      c.restore();
      arc(c, 0, 0, radius, 0, tau, black, 12);
      arc(c, 0, 0, radius, -Math.PI / 2, tau * beat, a, 7);
      for (let i = 0; i < 3; i++)
        arrow(c, -w * 0.7 + i * 31, 0, 17, i === Math.floor(t / s.beat) % 3 ? a : white);
      break;
    }
    case "chronicle": {
      c.globalAlpha = 0.86;
      const width = w * 0.038;
      for (const x of [-w / 2, w / 2 - width]) {
        rect(c, x, -h / 2, width, h, 0, black);
        for (let i = -1; i < 26; i++)
          rect(
            c,
            x + width * 0.23,
            -h / 2 + ((i + ((t * 0.56) % 1)) * h) / 24,
            width * 0.54,
            h * 0.023,
            4,
            paper,
          );
      }
      if (max) {
        c.globalCompositeOperation = "screen";
        flare(c, w * (0.4 + 0.12 * Math.sin(t)), h * 0.29, w * 0.73, b + "85");
      }
    }
  }
  c.restore();
  if (!impact) return;
  c.save();
  const p = smooth((wipe + 1) * 0.5);
  c.globalAlpha = smooth(impact * 1.4);
  if (id === "cozy" || id === "sequence" || id === "chronicle") {
    c.globalCompositeOperation = "screen";
    flare(c, w * (p - 0.5) * 2, 0, h * 1.18, a + "c4");
    sheen(c, w * (p - 0.5) * 2, w * 0.31, h, 0.68);
  } else if (id === "tiles" || id === "house" || id === "bulletin") {
    const n = id === "tiles" ? 4 : id === "house" ? 2 : 8;
    for (let i = 0; i < n; i++) {
      const ww = w / n;
      const y = (p - 0.5) * h * 2.85 * (i % 2 ? 1 : -1);
      rect(c, -w / 2 + i * ww - 1, y - h * 0.51, ww + 2, h * 1.02, 0, i % 2 ? a : black);
    }
  } else if (id === "commentator" || id === "tour") {
    circle(c, 0, 0, Math.hypot(w, h) * 0.53 * smooth(impact), a);
    circle(c, 0, 0, Math.hypot(w, h) * 0.46 * smooth(impact), black);
  } else {
    c.transform(1, 0, -0.22, 1, (p - 0.5) * (w + h * 0.25) * 2.6, 0);
    rect(c, -w * 0.83, -h / 2, w * 1.66, h, 0, id === "vox" ? paper : a);
    rect(c, -w * 0.8, -h / 2, w * 1.6, h, 0, black);
  }
  c.restore();
}

// Measure complete shaped runs. No character slicing, including Hindi matras,
// conjuncts and emoji. Each line can scale independently inside the safe area.
export function editorialTitle(
  c: Pen,
  id: EditorialId,
  s: Pick<
    Stage,
    "width" | "height" | "label" | "labelTime" | "closing" | "spoken" | "accent" | "second" | "kick"
  >,
  captionY?: number,
) {
  const { label, labelTime: u, width: w, height: h, accent, second } = s;
  const exit = s.closing || s.spoken ? 0 : smooth((u - 0.76) / 0.23);
  const soft = id === "cozy" || id === "sequence" || id === "chronicle" || id === "house";
  const editorial = id === "vox" || id === "strategist" || id === "bulletin";
  const rows = captionRows(
    (soft || id === "vox" ? label : label.toUpperCase()).trim().split(/\s+/),
    true,
  );
  const center =
    captionY !== undefined
      ? captionY < 0.54
        ? 0.74
        : 0.3
      : id === "bulletin"
        ? 0.64
        : id === "tour"
          ? 0.32
          : id === "sequence"
            ? 0.58
            : 0.46;
  const unit = Math.min(w / 720, h / 1080);
  c.save();
  c.translate(w / 2, h * center - 50 * exit);
  c.scale(unit, unit);
  if (id === "cozy" || id === "commentator") c.rotate(-0.06);
  if (id === "vox") c.rotate(-0.026);
  c.globalAlpha = 1 - exit;
  c.textAlign = "center";
  c.textBaseline = "middle";
  shadow(c, 24, "#0009", 5);
  const lineHeight = id === "aura" ? 128 : 101;
  rows.forEach((row, i) => {
    const enter = out((u - i * 0.065) / 0.24);
    const last = i === rows.length - 1;
    const text = row.join(" ");
    c.save();
    c.globalAlpha *= enter;
    const side = (i % 2 ? -1 : 1) * (1 - enter);
    c.translate(
      soft ? 0 : side * 134,
      (i - (rows.length - 1) / 2) * lineHeight + (soft ? 36 : 7) * (1 - enter),
    );
    const scale = soft ? 0.94 + enter * 0.06 : 0.81 + 0.19 * bounce((u - i * 0.065) / 0.35);
    c.scale(scale, scale);
    c.font = face[id];
    if (!last && (id === "tour" || soft || editorial))
      c.font = id === "tour" ? "italic 700 81px " + serif : "800 59px " + sans;
    const width = Math.min(558, c.measureText(text).width);
    let color = last ? accent : white;
    if (editorial || id === "tiles" || id === "commentator") {
      const box = id === "vox" ? !last : id === "strategist" ? !last : id === "tiles" ? last : true;
      if (box) {
        const back =
          id === "strategist"
            ? accent
            : id === "commentator" && !last
              ? black
              : last && id === "bulletin"
                ? black
                : accent;
        const hh = last ? 113 : 80;
        rect(c, -width / 2 - 24, -hh / 2, width + 48, hh, id === "tiles" ? 20 : 3, back);
        color = back === black || id === "strategist" ? white : black;
        shadow(c, 0, "transparent");
      } else color = white;
    }
    if (id === "tour" && last) {
      c.lineWidth = 10;
      c.lineJoin = "round";
      c.strokeStyle = "#171205";
      c.strokeText(text, 0, 0, 558);
      rect(c, -width * 0.5, 65, width * enter, 8, 4, accent);
    } else if (id === "cozy" && last) {
      sparkle(c, -width / 2 - 33, -43, 24, second, u);
      sparkle(c, width / 2 + 26, 33, 16, accent, u + 0.6);
    } else if (id === "aura" && last) {
      c.lineWidth = 2;
      c.strokeStyle = white;
      c.strokeText(text, 2, 18 + 6 * s.kick, 558);
    } else if (id === "chronicle" && last) {
      rect(c, -110, 74, 220 * enter, 2, 0, accent);
      circle(c, 0, 74, 7, accent);
    } else if (id === "house" && last) {
      c.beginPath();
      c.rect(-width / 2 - 18, -57, width + 36, 114);
      line(c, accent, 2);
    }
    c.fillStyle = color;
    c.fillText(text, 0, 1, 558);
    c.restore();
  });
  c.restore();
}

export function editorialCaption(c: Pen, id: EditorialId, cue: Cue, t: number, a: string) {
  const words = cue.text.split(/\s+/);
  const soft = ["cozy", "sequence", "house", "chronicle", "vox"].includes(id);
  const rows = captionRows(soft ? words : words.map((word) => word.toUpperCase()));
  let current = 0;
  for (let i = 1; i < cue.words.length; i++) if (cue.words[i] <= t) current = i;
  const punch = 1 - out((t - cue.words[current]) / 0.16);
  const plate = ["tiles", "bulletin", "strategist", "vox"].includes(id);
  const pop = ["commentator", "tour", "tiles"].includes(id);
  c.save();
  c.translate(0, 18 * (1 - out((t - cue.start) / 0.15)));
  c.textBaseline = "middle";
  c.font = soft ? "italic 700 64px " + serif : "900 60px " + sans;
  c.lineJoin = "round";
  let index = 0;
  rows.forEach((row, i) => {
    const widths = row.map((word) => c.measureText(word).width);
    const width = widths.reduce((x, y) => x + y, 0) + 22 * (row.length - 1);
    const scale = Math.min(1, 550 / Math.max(width, 1));
    c.save();
    c.translate(0, (i - (rows.length - 1) / 2) * 81);
    c.scale(scale, Math.max(scale, 0.67));
    if (plate) rect(c, -width / 2 - 24, -40, width + 48, 80, id === "tiles" ? 20 : 4, "#0c0c12ea");
    let x = -width / 2;
    row.forEach((word, j) => {
      const active = index++ === current;
      c.save();
      c.translate(x + widths[j] / 2, active ? -punch * (pop ? 10 : 4) : 0);
      c.textAlign = "center";
      if (active && pop) {
        rect(c, -widths[j] / 2 - 9, -36, widths[j] + 18, 72, 12, a);
        c.fillStyle = black;
      } else {
        shadow(c, 8, "#000b", 3);
        c.lineWidth = soft ? 4 : 7;
        c.strokeStyle = "#101019c9";
        c.strokeText(word, 0, 1);
        c.fillStyle = active ? a : white;
      }
      c.fillText(word, 0, 1);
      if (active && soft) rect(c, -widths[j] / 2, 34, widths[j] * (1 - 0.4 * punch), 4, 2, a);
      c.restore();
      x += widths[j] + 22;
    });
    c.restore();
  });
  c.restore();
}
