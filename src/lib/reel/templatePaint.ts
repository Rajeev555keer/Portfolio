import { isEditorial } from "./collection";
import { editorialCaption, editorialTitle } from "./editorial";
import { beatAt, clamp, type Cue, type Options } from "./plan";
import { captionRows, templates, type TemplateId } from "./templates";
import { bounce as springIn, out } from "./motion";
import type { Stage } from "./motionGraphics";

type Pen = CanvasRenderingContext2D;
type Visual = { id: TemplateId; accent: string; secondary: string };
const sans = '"RK Inter","Noto Sans Devanagari",system-ui,sans-serif';
const serif = 'Georgia,"Times New Roman","Noto Serif Devanagari",serif';
const ease = (n: number) => 1 - (1 - clamp(n)) ** 3;
const spring = (n: number) => 1 - Math.exp(-7 * clamp(n)) * Math.cos(10 * clamp(n));
const tau = 2 * Math.PI;
const white = "#fffdf6";
const ink = "#110f1b";

function box(
  ctx: Pen,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
  fill: string | CanvasGradient,
) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fillStyle = fill;
  ctx.fill();
}
function stroke(ctx: Pen, color: string, width: number) {
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.stroke();
}
function star(ctx: Pen, x: number, y: number, r: number, color: string, turn = 0) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(turn);
  ctx.beginPath();
  ctx.moveTo(0, -r);
  for (let i = 0; i < 4; i++) {
    ctx.quadraticCurveTo(r * 0.09, -r * 0.09, r, 0);
    ctx.rotate(Math.PI / 2);
  }
  ctx.fillStyle = color;
  ctx.fill();
  ctx.restore();
}
function shadow(ctx: Pen, blur: number) {
  // Canvas shadows are in device pixels, unlike the rest of the drawing.
  ctx.shadowColor = "#060312aa";
  ctx.shadowBlur = blur * ctx.getTransform().a;
  ctx.shadowOffsetY = ctx.shadowBlur * 0.3;
}
function underline(
  ctx: Pen,
  half: number,
  y: number,
  amount: number,
  color: string,
  weight: number,
) {
  ctx.save();
  ctx.translate(-half, y);
  ctx.scale(Math.max(0.001, amount), 1);
  ctx.beginPath();
  ctx.moveTo(0, 5);
  ctx.quadraticCurveTo(half * 0.85, -12, 2 * half, 2);
  ctx.quadraticCurveTo(half * 0.7, -6 + weight, 0, 5 + weight * 0.5);
  ctx.fillStyle = color;
  ctx.fill();
  ctx.restore();
}

// All five treatments read the same source word boundaries. Fit using actual
// glyph metrics, so long names and Hindi text stay clear of the frame edges.
function drawCaption(ctx: Pen, cue: Cue, t: number, visual: Visual, stage?: Stage) {
  const { id, accent, secondary } = visual;
  const punch = id === "punch",
    golden = id === "golden",
    tech = id === "tech",
    mic = id === "mic",
    diary = id === "diary";
  const tokens = cue.text.trim().split(/\s+/);
  if (!tokens[0]) return;
  const rows = captionRows(tokens, golden || punch);
  let active = 0;
  for (let i = 1; i < tokens.length; i++) if (t >= cue.words[i]) active = i;
  const elapsed = Math.max(0, t - cue.start);
  const since = Math.max(0, t - (cue.words[active] ?? cue.start));
  const entry = ease(elapsed / 0.21);
  const pop = spring(since / 0.32);
  const two = rows.length === 2;
  const height = tech ? 73 : mic ? 76 : golden ? 83 : diary ? 94 : 97;
  const total = rows.length * height;
  ctx.save();
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.lineJoin = "round";
  ctx.translate(mic ? -36 * (1 - entry) : 0, (1 - entry) * (golden ? 26 : 13));
  if (punch) ctx.rotate(-0.052);
  if (diary) ctx.rotate(-0.035);
  const reveal = diary || punch ? 0.85 + 0.15 * spring(elapsed / 0.34) : 1;
  ctx.scale(reveal, reveal);

  if (tech) {
    const g = ctx.createLinearGradient(-255, -120, 250, 110);
    g.addColorStop(0, "#172543ed");
    g.addColorStop(1, "#090d21ea");
    shadow(ctx, 18);
    box(ctx, -297, -total / 2 - 30, 594, total + 60, 31, g);
    shadow(ctx, 0);
    stroke(ctx, "#ddfaff85", 1.7);
    for (let i = 0; i < 3; i++)
      box(ctx, -274 + 15 * i, -total / 2 - 14, 8, 8, 4, i === 0 ? accent : "#ffffff70");
    box(ctx, 210, -total / 2 - 13, 59, 5, 3, "#ffffff28");
    box(ctx, 210, -total / 2 - 13, 59 * clamp(elapsed / (cue.end - cue.start)), 5, 3, accent);
  }
  if (mic) {
    const g = ctx.createLinearGradient(-360, 0, 360, 0);
    g.addColorStop(0, "#060609e6");
    g.addColorStop(0.82, "#07070a88");
    g.addColorStop(1, "#08080c00");
    ctx.fillStyle = g;
    ctx.fillRect(-360, -total / 2 - 42, 720, total + 84);
    box(ctx, -295, -total / 2, 5, total, 2.5, accent);
    ctx.save();
    ctx.translate(-248, -total / 2 - 36);
    for (let i = 0; i < 2; i++) {
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.quadraticCurveTo(1, -25, 26, -33);
      ctx.lineTo(29, -24);
      ctx.quadraticCurveTo(15, -19, 15, -8);
      ctx.lineTo(25, -8);
      ctx.lineTo(25, 15);
      ctx.lineTo(0, 15);
      ctx.closePath();
      ctx.fillStyle = accent;
      ctx.fill();
      ctx.translate(34, 0);
    }
    ctx.restore();
  }

  let counter = 0;
  for (const [rowIndex, parts] of rows.entries()) {
    const hero = golden && rowIndex === rows.length - 1;
    const words = punch || (golden && !hero) ? parts.map((s) => s.toUpperCase()) : parts;
    const px = punch
      ? two && rowIndex === 0
        ? 79
        : 107
      : golden
        ? hero
          ? 100
          : 42
        : diary
          ? 62
          : mic
            ? 66
            : 52;
    ctx.font = hero
      ? "italic 600 " + px + "px " + serif
      : (punch ? 900 : golden ? 650 : diary ? 900 : 800) + " " + px + "px " + sans;
    if ("letterSpacing" in ctx)
      ctx.letterSpacing =
        golden && !hero ? "4px" : tech ? "-1.5px" : mic ? "-2px" : punch ? "-3px" : "-1px";
    const widths = words.map((w) => ctx.measureText(w).width);
    const gap = tech ? 30 : diary ? 43 : golden ? 18 : 20;
    const totalWidth = widths.reduce((a, b) => a + b, 0) + gap * (words.length - 1);
    const max = tech ? 506 : mic ? 505 : diary ? 487 : 553;
    const sx = Math.min(punch ? 0.87 : 1, max / Math.max(1, totalWidth));
    const y = (rowIndex - (rows.length - 1) / 2) * height;
    ctx.save();
    ctx.translate(mic ? -253 : 0, y + (golden && !hero ? 7 : 0));
    ctx.scale(sx, Math.max(sx, 0.74));
    let x = mic ? 0 : -totalWidth / 2;
    for (const [i, word] of words.entries()) {
      const lit = counter === active;
      const width = widths[i];
      ctx.save();
      ctx.translate(x + width / 2, 0);
      if (stage) {
        const duration = cue.end - cue.start;
        const progress =
          (elapsed - Math.min(duration * 0.12, counter * 0.033)) / Math.min(0.33, duration * 0.44);
        const shift = 1 - out(progress);
        const jump = 1 - springIn(progress);
        const peak = lit ? 1 - springIn(since / 0.28) : 0;
        const side = counter % 2 ? 1 : -1;
        const intensity = stage.max ? 1 : 0.66;
        ctx.globalAlpha *= 0.38 + 0.62 * out(progress + 0.08);
        if (punch) {
          ctx.translate(side * 56 * shift * intensity, (42 * jump - 9 * peak) * intensity);
          ctx.rotate(0.095 * jump * side);
          ctx.scale(1, 1 + intensity * (peak * 0.13 - shift * 0.36));
        } else if (golden) {
          ctx.translate(0, shift * 55 - 6 * peak);
          ctx.scale(1, 1 - 0.26 * shift);
        } else if (tech) {
          ctx.translate(26 * shift, 14 * jump);
          ctx.scale(1, 1 - 0.62 * shift);
        } else if (mic) {
          ctx.translate(-67 * shift, 14 * jump);
        } else {
          ctx.translate(19 * shift * side, 60 * jump);
          ctx.rotate(0.42 * jump * side);
        }
      }
      if (punch) {
        const bounce = 0.025 + 0.13 * (1 - pop);
        const size = lit
          ? 1 + Math.min(bounce, (words.length > 1 ? 14 : 60) / Math.max(width, 1))
          : 1;
        ctx.scale(size, size);
        ctx.strokeStyle = "#121015";
        ctx.lineWidth = 13;
        ctx.strokeText(word, 0, 6);
        ctx.strokeText(word, 0, 0);
        ctx.fillStyle = lit ? accent : white;
        ctx.fillText(word, 0, 0);
      } else if (golden) {
        shadow(ctx, 12);
        ctx.fillStyle = lit ? accent : white;
        ctx.globalAlpha *= lit || hero ? 1 : 0.83;
        ctx.fillText(word, 0, 0);
      } else if (tech) {
        if (lit) {
          const g = ctx.createLinearGradient(-width / 2, 0, width / 2, 0);
          g.addColorStop(0, accent);
          g.addColorStop(1, secondary);
          box(ctx, -width / 2 - 11, -31, width + 22, 65, 14, g);
          box(ctx, -width / 2 - 6, 29, (width + 12) * ease(since / 0.25), 3, 2, white);
        }
        ctx.fillStyle = lit ? ink : white;
        ctx.fillText(word, 0, 2);
      } else if (mic) {
        shadow(ctx, 9);
        ctx.translate(0, lit ? -4 * (1 - pop) : 0);
        ctx.fillStyle = lit ? accent : white;
        ctx.fillText(word, 0, 1);
      } else {
        ctx.rotate((counter % 2 ? 1 : -1) * (lit ? 0.062 : 0.018));
        const scale = lit
          ? 1 + Math.min(0.04 + 0.12 * (1 - pop), (words.length > 1 ? 15 : 45) / Math.max(width, 1))
          : 1;
        ctx.scale(scale, scale);
        box(ctx, -width / 2 - 17, -35, width + 34, 79, 22, ink);
        box(ctx, -width / 2 - 17, -40, width + 34, 77, 21, lit ? accent : white);
        stroke(ctx, ink, 4);
        ctx.fillStyle = ink;
        ctx.fillText(word, 0, -1);
      }
      ctx.restore();
      x += width + gap;
      counter++;
    }
    if (hero) {
      const half = Math.min(totalWidth / 2 + 12, 218);
      underline(ctx, half, 55, ease(elapsed / 0.48), accent, 5);
      star(ctx, half + 19, 49, 14 + 5 * Math.sin(t * 6), white, 0.22);
    }
    if (punch && rowIndex === rows.length - 1) {
      underline(ctx, Math.min(totalWidth / 2, 202), px * 0.49, ease(elapsed / 0.21), accent, 13);
    }
    ctx.restore();
  }
  if (diary) {
    star(ctx, -278, -total / 2 + 17, 27 + 7 * Math.sin(t * 8), secondary, t * 0.6);
    star(ctx, -295, -total / 2 - 14, 11, white);
    ctx.save();
    ctx.translate(268, total / 2 - 12);
    ctx.rotate(0.22);
    const s = 0.95 + 0.12 * Math.sin(t * 6);
    ctx.scale(s, s);
    ctx.beginPath();
    ctx.moveTo(0, 21);
    ctx.bezierCurveTo(-62, -21, -18, -48, 0, -22);
    ctx.bezierCurveTo(24, -50, 56, -13, 0, 21);
    ctx.fillStyle = accent;
    ctx.fill();
    stroke(ctx, white, 5);
    ctx.restore();
  }
  if (tech && elapsed < 0.75) {
    ctx.save();
    ctx.globalAlpha = 1 - ease((elapsed - 0.51) / 0.24);
    ctx.translate(233 + 48 * (1 - entry), total / 2 + 14 + 35 * (1 - entry));
    ctx.rotate(-0.22);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(28, 23);
    ctx.lineTo(14, 24);
    ctx.lineTo(7, 34);
    ctx.closePath();
    ctx.fillStyle = white;
    ctx.fill();
    stroke(ctx, ink, 2.5);
    ctx.restore();
  }
  ctx.restore();
}

// Small, template-specific framing marks and transitions also work on silent B-roll.
function accents(
  ctx: Pen,
  W: number,
  H: number,
  t: number,
  duration: number,
  options: Options,
  visual: Visual,
) {
  const { id, accent, secondary } = visual;
  const { pulse, bar, local } = beatAt(t, options.style, options);
  const progress = t / duration;
  const high = options.captions && options.captionY < 32;
  const low = options.captions && options.captionY > 73;
  ctx.save();
  if (id === "golden") {
    const leak = ctx.createRadialGradient(W, H * 0.21, 0, W, H * 0.21, W * 0.76);
    leak.addColorStop(0, "#ff973b48");
    leak.addColorStop(1, "#ff934100");
    ctx.globalAlpha = 0.55 + 0.35 * Math.cos((2 * Math.PI * local) / bar);
    ctx.fillStyle = leak;
    ctx.fillRect(0, 0, W, H * 0.96);
    ctx.globalAlpha = 1;
    ctx.fillStyle = "#130e12";
    ctx.fillRect(0, 0, W, H * 0.042);
    ctx.fillRect(0, H * 0.958, W, H * 0.042);
    ctx.translate(W / 2, H * (low ? 0.1 : 0.87));
    box(ctx, -120, 0, 240, 2, 1, "#fff8");
    star(ctx, -120 + 240 * progress, 0, 9, accent);
  } else if (id === "punch") {
    ctx.translate(52, H * (high ? 0.856 : 0.1));
    ctx.transform(1, 0, -0.3, 1, 0, 0);
    for (let i = 0; i < 3; i++)
      box(ctx, i * 23, 0, 15, 34 + 18 * pulse, 2, i === 2 ? white : accent);
    ctx.translate(23, 0);
    box(ctx, 60, 10, 112, 5, 2, "#ffffff7a");
    box(ctx, 60, 10, 112 * progress, 5, 2, accent);
  } else if (id === "mic") {
    ctx.translate(54, H * (high ? 0.87 : 0.107));
    const h = 36;
    for (let i = 0; i < 23; i++) {
      const a = 5 + (0.5 + 0.5 * Math.sin(i * 1.23 + t * 6.4)) * (h + 19 * pulse);
      box(ctx, i * 8, -a / 2, 4.5, a, 2, i / 23 <= progress ? accent : "#ffffffbf");
    }
  } else if (id === "diary") {
    ctx.translate(W - 94, H * (high ? 0.865 : 0.105));
    star(ctx, 0, 0, 31 + 8 * pulse, accent, t * 0.6);
    star(ctx, 32, -22, 14, secondary, -0.26);
    star(ctx, 28, 35, 10, white);
    ctx.translate(94 - W / 2, high || low ? 0 : H * 0.76);
    for (let i = 0; i < 5; i++)
      box(ctx, -67 + i * 30, 0, 14, 14, 7, i / 5 <= progress ? accent : "#ffffffc7");
  } else {
    const y = H * (low ? 0.93 : 0.865);
    box(ctx, W / 2 - 196, y, 392, 5, 2, "#03061a66");
    box(ctx, W / 2 - 196, y, 392 * progress, 5, 2, accent);
    star(ctx, W / 2 - 196 + 392 * progress, y + 2, 9 + 3 * pulse, white, Math.PI * 0.25);
  }
  ctx.restore();
}

function label(ctx: Pen, visual: Visual, text: string, u: number, closing: boolean) {
  const { id, accent } = visual;
  const serifTitle = id === "golden",
    punch = id === "punch",
    diary = id === "diary";
  ctx.save();
  ctx.translate(0, 23 * (1 - ease(u / 0.36)));
  ctx.textBaseline = "middle";
  ctx.textAlign = "center";
  ctx.font = serifTitle
    ? "italic 600 74px " + serif
    : (punch ? "900 " : "800 ") + (closing ? 45 : 63) + "px " + sans;
  const display = punch ? text.toUpperCase() : text;
  const width = Math.min(522, ctx.measureText(display).width);
  shadow(ctx, 18);
  if (punch || diary) ctx.rotate(-0.047);
  if (closing || diary || id === "tech") {
    const bg = diary || punch ? accent : ink + "dd";
    box(ctx, -width / 2 - 34, -52, width + 68, 104, diary ? 26 : closing ? 52 : 18, bg);
    shadow(ctx, 0);
    if (id === "tech") stroke(ctx, accent, 2);
    ctx.fillStyle = diary || punch ? ink : white;
  } else {
    if (punch) {
      ctx.lineWidth = 11;
      ctx.strokeStyle = ink;
      ctx.strokeText(display, 0, 1, 522);
    }
    ctx.fillStyle = white;
    underline(ctx, Math.min(144, width / 2), 49, ease(u / 0.45), accent, serifTitle ? 4 : 13);
  }
  ctx.fillText(display, 0, 0, 522);
  ctx.restore();
}

export function paintTemplate(
  ctx: Pen,
  options: Options,
  id: TemplateId,
  t: number,
  duration: number,
  cue: Cue | undefined,
  W: number,
  H: number,
  stage?: Stage,
) {
  const template = templates[id];
  const visual = { id, accent: options.accent ?? template.accent, secondary: template.end };
  const y = options.captionY / 100;
  if (options.motion && !stage) {
    if (!isEditorial(id)) accents(ctx, W, H, t, duration, options, visual);
    const { bar } = beatAt(t, options.style, options);
    const introEnd = Math.min(bar, duration * (options.outro.trim() ? 0.53 : 1));
    const outroStart = Math.max(options.title.trim() ? introEnd : 0, duration - bar, duration / 2);
    const closing = !!options.outro.trim() && t >= outroStart;
    const title = (closing ? options.outro : t < introEnd ? options.title : "").trim();
    if (title) {
      const start = closing ? outroStart : 0,
        end = closing ? duration : introEnd;
      if (isEditorial(id)) {
        editorialTitle(
          ctx,
          id,
          {
            label: title,
            labelTime: (t - start) / Math.max(0.001, end - start),
            closing,
            accent: visual.accent,
            second: visual.secondary,
            width: W,
            height: H,
            kick: 0,
            spoken: undefined,
          },
          cue ? y : undefined,
        );
      } else {
        ctx.save();
        ctx.translate(W / 2, H * (cue ? (y < 0.55 ? 0.77 : 0.32) : 0.49));
        ctx.globalAlpha = closing ? 1 : ease((end - t) / 0.28);
        label(ctx, visual, title, t - start, closing);
        ctx.restore();
      }
    }
  }
  if (cue && options.captionStyle === "template") {
    ctx.save();
    ctx.translate(W / 2, H * y);
    if (isEditorial(id)) editorialCaption(ctx, id, cue, t, visual.accent);
    else drawCaption(ctx, cue, t, visual, stage);
    ctx.restore();
  }
}
