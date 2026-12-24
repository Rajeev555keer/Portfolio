import { paintTemplate } from "./templatePaint";
import { hasMotion, motionAt } from "./motion";
import { bufferFor, type Stage } from "./motionGraphics";
import { drawScene } from "./motionScenes";
import { motionTitle } from "./motionTitles";
import { templates } from "./templates";
import { beatAt, clamp, framing, styles, type Cue, type Options } from "./plan";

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
  const palette = options.template ? templates[options.template] : styles[options.style];
  color.addColorStop(0, options.accent ?? palette.accent);
  color.addColorStop(1, palette.end);
  return color;
}

const mattes = new WeakMap<Pen, HTMLCanvasElement>();
function backdrop(
  ctx: Pen,
  image: Image,
  options: Options,
  time: number,
  W: number,
  H: number,
  focus: number,
  cut?: number,
) {
  const { index, local, bar } = beatAt(time, options.style, options);
  const w = "videoWidth" in image ? image.videoWidth : image.width;
  const h = "videoHeight" in image ? image.videoHeight : image.height;
  const fit = options.fit === "fit";
  const scale = fit ? Math.min(W / w, H / h) : Math.max(W / w, H / h);
  const distance = cut ?? (local < bar / 2 ? (index ? local : 1) : local - bar);
  const hit = options.transitions ? (1 - clamp(Math.abs(distance) / 0.19)) ** 2 : 0;
  const push = options.transition === "push";
  const fade = options.transition === "fade";
  const energy =
    options.template === "mic"
      ? 0.18
      : options.template === "golden"
        ? 0.42
        : options.template === "diary"
          ? 0.65
          : 1;
  const zoom =
    1 +
    (fade || fit ? 0 : energy * hit * (push ? 0.4 : 0.18)) +
    (options.motion && !fit ? (energy * (0.035 * local)) / bar : 0);
  const width = w * scale * zoom,
    height = h * scale * zoom;
  const anchor = fit ? 0.5 : focus / 100;
  const x = (W - width) * anchor,
    y = (H - height) * anchor;
  if (fit) {
    // A small, soft backdrop mirrors the current movie without running a
    // full-frame blur on every 1080p output frame.
    let matte = mattes.get(ctx);
    if (!matte) {
      matte = document.createElement("canvas");
      matte.width = 32;
      matte.height = 32;
      mattes.set(ctx, matte);
    }
    const b = matte.getContext("2d");
    if (b) {
      const cover = Math.max(32 / w, 32 / h);
      b.drawImage(image, (32 - w * cover) / 2, (32 - h * cover) / 2, w * cover, h * cover);
      ctx.save();
      ctx.imageSmoothingEnabled = true;
      ctx.drawImage(matte, 0, 0, W, H);
      ctx.restore();
    }
    ctx.fillStyle = "#080a19a3";
    ctx.fillRect(0, 0, W, H);
  }
  ctx.save();
  if (options.look !== "natural")
    ctx.filter = {
      film: "contrast(1.1) saturate(1.16) sepia(0.2)",
      cool: "saturate(1.14) contrast(1.06) hue-rotate(350deg)",
      mono: "grayscale(1) contrast(1.15)",
    }[options.look];
  ctx.drawImage(image, x, y, width, height);
  if (hit && !fit && !push && !fade) {
    const pos = W * (0.5 + distance / 0.2);
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(pos, 0);
    ctx.lineTo(pos + W * 0.23, 0);
    ctx.lineTo(pos - W * 0.08, H);
    ctx.lineTo(pos - W * 0.31, H);
    ctx.closePath();
    ctx.clip();
    ctx.drawImage(image, x - width * 0.08, y - height * 0.08, width * 1.16, height * 1.16);
    ctx.filter = "none";
    ctx.globalAlpha = 0.6 * hit;
    ctx.fillStyle = gradient(ctx, options, 0, W);
    ctx.fillRect(0, 0, W, H);
    ctx.restore();
  }
  ctx.restore();
  if (hit && fade) {
    ctx.save();
    ctx.globalAlpha = hit;
    ctx.fillStyle = "#0b0914";
    ctx.fillRect(0, 0, W, H);
    ctx.restore();
  }
}

// A small expanding glass player, with an animated cursor and a beat-driven equalizer.
function player(ctx: Pen, options: Options, t: number, duration: number) {
  const { local, bar, pulse, index } = beatAt(t, options.style, options);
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

// The second card follows four actual beats and changes with the song.
function sequencer(ctx: Pen, options: Options, t: number, duration: number) {
  const { index, local, bar, pulse, beat } = beatAt(t, options.style, options);
  if (index % 4 !== 2) return;
  const open = ease(local / 0.32) * ease(Math.min(bar - local, duration - t) / 0.28);
  ctx.save();
  ctx.translate(52 - 42 * (1 - open), 158);
  ctx.globalAlpha = open;
  pill(ctx, 0, 0, 288, 80, 26, "#101326cc");
  ctx.font = font(22);
  ctx.fillStyle = "white";
  ctx.fillText(String(options.bpm ?? styles[options.style].bpm), 18, 35);
  ctx.font = font(14);
  ctx.fillStyle = styles[options.style].end;
  ctx.fillText("BPM", 19, 56);
  for (let j = 0; j < 4; j++) {
    const active = Math.floor(local / beat) === j;
    const v = active ? 5 * pulse : 0;
    pill(
      ctx,
      96 + 44 * j,
      22 - v,
      35,
      36 + 2 * v,
      10,
      active ? gradient(ctx, options, 96 + 44 * j, 35) : "#ffffff2a",
    );
    if (active) pill(ctx, 110 + 44 * j, 36, 7, 8, 4, "#18162d");
  }
  ctx.restore();
}

function outro(ctx: Pen, options: Options, t: number, duration: number) {
  const title = options.outro.trim();
  const { bar } = beatAt(t, options.style, options);
  const start = Math.max(
    duration - bar,
    options.title ? Math.min(bar * 1.2, duration * 0.56) : duration / 2,
  );
  if (!title || t < start) return;
  const open = ease((t - start) / 0.36);
  ctx.save();
  ctx.translate(360, 645 + 55 * (1 - open));
  ctx.globalAlpha = open;
  ctx.font = font(38);
  const width = clamp(ctx.measureText(title).width + 142, 230, 605);
  ctx.shadowColor = "#0a042b55";
  ctx.shadowBlur = 25;
  pill(ctx, -width / 2, -50, width, 100, 50, gradient(ctx, options, -width / 2, width));
  ctx.shadowBlur = 0;
  ctx.fillStyle = "#100e26";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(title, -30, 2, width - 122);
  ctx.translate(width / 2 - 54, 0);
  pill(ctx, -34, -34, 68, 68, 34, "#100e26");
  ctx.translate(3 * Math.sin((t - start) * 8), 0);
  ctx.beginPath();
  ctx.moveTo(-13, 0);
  ctx.lineTo(13, 0);
  ctx.moveTo(1, -12);
  ctx.lineTo(13, 0);
  ctx.lineTo(1, 12);
  ctx.lineWidth = 5;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.strokeStyle = "white";
  ctx.stroke();
  ctx.restore();
}

function kinetic(ctx: Pen, options: Options, t: number, duration: number, W: number, H: number) {
  const { bar, pulse, local } = beatAt(t, options.style, options);
  ctx.save();
  ctx.translate(0, H * 0.48 - 640);
  const intro = Math.min(duration * (options.outro ? 0.56 : 1), bar * 1.2);
  if (t < intro && options.title.trim()) {
    const enter = ease(t / 0.44);
    const exit = ease((intro - t) / 0.38);
    ctx.globalAlpha = exit;
    const shade = ctx.createLinearGradient(0, 480, 0, 900);
    shade.addColorStop(0, "#0a071000");
    shade.addColorStop(0.56, "#09061780");
    shade.addColorStop(1, "#09061700");
    ctx.fillStyle = shade;
    ctx.fillRect((720 - W) / 2, 480, W, 420);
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
  ctx.translate(0, H * 0.85 - 1060);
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
  if (options.captionStyle === "solo") {
    const pop = 1 - ease((t - cue.words[active]) / 0.18);
    ctx.font = font(82 + 12 * pop);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.shadowBlur = 18;
    ctx.shadowColor = "#0009";
    ctx.lineWidth = 9;
    ctx.strokeStyle = "#0d0d18";
    ctx.strokeText(words[active], 0, 0, 574);
    ctx.fillStyle = gradient(ctx, options, -105, 210);
    ctx.fillText(words[active], 0, 0, 574);
    ctx.restore();
    return;
  }
  const ink = options.captionStyle === "ink";
  ctx.font = font(56);
  ctx.textBaseline = "middle";
  const widths = words.map((word) => ctx.measureText(word).width);
  const full = widths.reduce((a, b) => a + b, 0) + 22 * (words.length - 1);
  const scale = Math.min(1, 566 / Math.max(1, full));
  ctx.scale(scale, Math.max(scale, 0.64));
  let x = -full / 2;
  if (!ink) pill(ctx, x - 26, -47, full + 52, 94, 24, "#090918d9");
  for (const [i, word] of words.entries()) {
    if (i === active && !ink) {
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
    if (ink) {
      ctx.strokeStyle = "#0c0b17";
      ctx.lineJoin = "round";
      ctx.lineWidth = 8;
      ctx.strokeText(word, x, 2);
    }
    ctx.fillStyle = i === active ? (ink ? styles[options.style].end : "#100f20") : "#ffffff";
    ctx.fillText(word, x, 2);
    x += widths[i] + 22;
  }
  ctx.restore();
}

// The canvas uses the same composition for preview and every export size.
export function paint(
  ctx: Pen,
  image: Image,
  time: number,
  duration: number,
  options: Options,
  cues: Cue[],
  focus = 50,
  cut?: number,
) {
  const [W, H] =
    options.format === "9:16"
      ? [720, 1280]
      : options.format === "4:5"
        ? [864, 1080]
        : options.format === "1:1"
          ? [1024, 1024]
          : [1600, 900];
  if (options.fit === "auto") {
    const aspect =
      "videoWidth" in image ? image.videoWidth / image.videoHeight : image.width / image.height;
    options = { ...options, fit: framing("auto", aspect, W / H) };
  }
  ctx.save();
  ctx.scale(ctx.canvas.width / W, ctx.canvas.height / H);
  let stage: Stage | undefined;
  if (options.template && hasMotion(options)) {
    // Grade once, then sample this immutable frame for every plane. Never
    // sample the output itself, which would feed subtitles into the effect.
    const frame = bufferFor(ctx, ctx.canvas.width, ctx.canvas.height);
    const layer = frame.getContext("2d", { alpha: false })!;
    layer.setTransform(frame.width / W, 0, 0, frame.height / H, 0, 0);
    backdrop(
      layer,
      image,
      { ...options, motion: false, transitions: options.transitions && !options.signature },
      time,
      W,
      H,
      focus,
      cut,
    );
    const template = templates[options.template];
    stage = {
      ...motionAt(options, time, duration, cut, cues[0]),
      frame,
      id: options.template,
      ink: "#0e0d19",
      width: W,
      height: H,
      accent: options.accent ?? template.accent,
      second: template.end,
      fit: options.fit === "fit",
      cards: options.cards,
    };
    ctx.save();
    ctx.translate(W / 2, H / 2);
    drawScene(ctx, stage);
    ctx.restore();
    if (stage.label) {
      const { closing, bar } = stage;
      const hasCaptions =
        !stage.spoken &&
        options.captions &&
        cues.some((c) =>
          closing ? c.end > duration - bar : c.start < bar + (options.offset ?? 0),
        );
      motionTitle(ctx, stage, hasCaptions ? options.captionY / 100 : undefined);
    }
  } else {
    backdrop(ctx, image, options, time, W, H, focus, cut);
  }
  if (
    options.cards &&
    !(stage?.id === "tech" && stage.scene > 0) &&
    (!options.template || !options.captions || options.captionY >= 36)
  ) {
    ctx.save();
    ctx.translate(0, H * 0.105 - 157);
    player(ctx, options, time, duration);
    sequencer(ctx, options, time, duration);
    ctx.restore();
  }
  const cue =
    options.captions && !stage?.spoken
      ? cues.find((item) => item.start <= time && time < item.end)
      : undefined;
  if (options.template)
    paintTemplate(ctx, options, options.template, time, duration, cue, W, H, stage);
  ctx.translate((W - 720) / 2, 0);
  if (options.motion && !options.template) {
    ctx.save();
    kinetic(ctx, options, time, duration, W, H);
    ctx.translate(0, H * 0.48 - 640);
    outro(ctx, options, time, duration);
    ctx.restore();
  }
  if (cue && (!options.template || options.captionStyle !== "template")) {
    ctx.translate(8, (H * options.captionY) / 100 - 935);
    caption(ctx, cue, time, options);
  }
  ctx.restore();
}
