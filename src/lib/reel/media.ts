import {
  MP4,
  MP3,
  WAVE,
  OGG,
  ADTS,
  FLAC,
  type InputVideoTrack,
  WEBM,
  QTFF,
  MATROSKA,
  MPEG_TS,
  BlobSource,
  Input,
  AudioBufferSink,
  type InputAudioTrack,
  CanvasSink,
  CanvasSource,
  AudioBufferSource,
  Output,
  BufferTarget,
  Mp4OutputFormat,
  WebMOutputFormat,
  canEncodeAudio,
  getFirstEncodableVideoCodec,
} from "mediabunny";
import { lengthOf, type Sample } from "./timeline";
import { detectBeat } from "./tempo";
import { sizeFor, clamp, FPS, SAMPLE_RATE, MAX_SECONDS, type Options, type Cue } from "./plan";
import { paint } from "./paint";

export type Clip = {
  file: File;
  start: number;
  duration: number;
  total: number;
  audio: AudioBuffer | null;
  audioUnavailable: boolean;
  audioBase: number;
  thumb: string;
  focus: number;
  photo?: boolean;
};
const inputFor = (file: File) =>
  new Input({
    source: new BlobSource(file),
    formats: [MP4, QTFF, WEBM, MATROSKA, MPEG_TS, OGG],
  });

// Read only the chosen time window. Respect audio offsets, gaps and file sample rate.
async function readAudio(
  track: InputAudioTrack,
  start: number,
  duration: number,
  signal: AbortSignal,
) {
  const rate = await track.getSampleRate();
  const channels = Math.min(2, await track.getNumberOfChannels());
  if (rate < 8000 || rate > 192000 || !(await track.canDecode())) throw Error("Unsupported audio");
  const raw = new AudioBuffer({
    sampleRate: rate,
    numberOfChannels: channels,
    length: Math.ceil(duration * rate),
  });
  let found = false;
  for await (const { buffer, timestamp } of new AudioBufferSink(track).buffers(
    start,
    start + duration,
  )) {
    signal.throwIfAborted();
    const offset = Math.round((timestamp - start) * rate);
    if (offset >= raw.length || offset + buffer.length <= 0) continue;
    for (let c = 0; c < channels; c++) {
      const data = buffer.getChannelData(c);
      raw.copyToChannel(data.subarray(Math.max(0, -offset)), c, Math.max(0, offset));
    }
    found = true;
  }
  if (!found) return null;
  if (rate === SAMPLE_RATE) return raw;
  const ctx = new OfflineAudioContext(channels, Math.round(duration * SAMPLE_RATE), SAMPLE_RATE);
  const source = ctx.createBufferSource();
  source.buffer = raw;
  source.connect(ctx.destination);
  source.start();
  return ctx.startRendering();
}

export const isPhoto = (file: File) =>
  /^image\/(jpeg|png|webp|avif)$/i.test(file.type) || /\.(jpe?g|png|webp|avif)$/i.test(file.name);

export async function importClip(
  file: File,
  signal: AbortSignal,
  seconds: number,
  converting: (percent: number) => void,
) {
  if (import.meta.env.SSR) throw Error("Media import needs a browser");
  let native: Clip | undefined;
  try {
    native = await openClip(file, signal, 0, seconds);
    if (!native.audioUnavailable) return native;
  } catch (error) {
    signal.throwIfAborted();
    if (
      isPhoto(file) ||
      !file.size ||
      typeof VideoDecoder === "undefined" ||
      !(
        /^video\//i.test(file.type) ||
        /\.(mp4|m4v|mov|webm|mkv|avi|wmv|3gp|3g2|flv|mpe?g|ts|m2ts|mts|ogv|hevc|h26[45])$/i.test(
          file.name,
        )
      )
    )
      throw error;
  }
  signal.throwIfAborted();
  try {
    converting(0);
    const { convertClip } = await import("./convert");
    const copy = await convertClip(file, signal, converting);
    const clip = await openClip(copy, signal, 0, seconds);
    return native && (!clip.audio || clip.audioUnavailable) ? native : clip;
  } catch (error) {
    signal.throwIfAborted();
    // Keep playable video and the editor's missing-audio warning if only
    // the audio track was incompatible and it could not be recovered.
    if (native) return native;
    throw error;
  }
}

async function photoFrame(file: File, height: number, signal: AbortSignal) {
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  try {
    signal.throwIfAborted();
    const scale = Math.min(1, height / bitmap.height, 4096 / bitmap.width);
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const ctx = canvas.getContext("2d", { alpha: false });
    if (!ctx) throw Error("No canvas");
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    return canvas;
  } finally {
    bitmap.close();
  }
}

export async function openClip(
  file: File,
  signal: AbortSignal,
  from = 0,
  seconds = MAX_SECONDS,
): Promise<Clip> {
  if (isPhoto(file)) {
    const frame = await photoFrame(file, 150, signal);
    const start = clamp(from, 0, MAX_SECONDS - 0.2);
    return {
      file,
      start,
      duration: clamp(seconds, 0.2, MAX_SECONDS - start),
      total: MAX_SECONDS,
      thumb: frame.toDataURL("image/jpeg", 0.75),
      photo: true,
      focus: 50,
      audioBase: start,
      audio: null,
      audioUnavailable: false,
    };
  }
  const input = inputFor(file);
  try {
    const video = await input.getPrimaryVideoTrack();
    if (!video || !(await video.canDecode())) throw Error("Unsupported video");
    const first = await video.getFirstTimestamp();
    const total = (await video.computeDuration()) - first;
    if (!Number.isFinite(total) || total < 0.2) throw Error("Missing video duration");
    const start = clamp(from, 0, total - 0.2);
    const duration = clamp(seconds, 0.2, Math.min(MAX_SECONDS, total - start));
    const audioTrack = await input.getPrimaryAudioTrack();
    signal.throwIfAborted();
    let audio = null,
      audioUnavailable = false;
    if (audioTrack) {
      try {
        audio = await readAudio(audioTrack, first + start, duration, signal);
      } catch {
        signal.throwIfAborted();
        audioUnavailable = true;
      }
    }
    return {
      file,
      start,
      duration,
      total,
      audio,
      audioUnavailable,
      audioBase: start,
      thumb: await poster(video, first + start + Math.min(duration / 2, 0.36)),
      focus: 50,
    };
  } finally {
    input.dispose();
  }
}

export async function openSong(file: File, signal: AbortSignal, from = 0) {
  const input = new Input({
    source: new BlobSource(file),
    formats: [MP3, MP4, QTFF, WAVE, OGG, ADTS, FLAC, WEBM],
  });
  try {
    const track = await input.getPrimaryAudioTrack();
    if (!track) throw Error("No music");
    const first = await track.getFirstTimestamp();
    const total = (await track.computeDuration()) - first;
    if (!Number.isFinite(total) || total < 0.5) throw Error("Music too short");
    const start = clamp(from, 0, total - 0.5);
    const audio = await readAudio(
      track,
      first + start,
      Math.min(MAX_SECONDS, total - start),
      signal,
    );
    if (!audio) throw Error("Cannot read audio");
    signal.throwIfAborted();
    return { file, start, total, audio, grid: detectBeat(audio.getChannelData(0), SAMPLE_RATE) };
  } finally {
    input.dispose();
  }
}
export type Song = Awaited<ReturnType<typeof openSong>>;

async function poster(track: InputVideoTrack, at: number) {
  const frame = await new CanvasSink(track, { width: 180, height: 112, fit: "cover" }).getCanvas(
    at,
  );
  const thumb = document.createElement("canvas");
  thumb.width = 180;
  thumb.height = 112;
  if (frame) thumb.getContext("2d")?.drawImage(frame.canvas, 0, 0);
  return thumb.toDataURL("image/jpeg", 0.72);
}

// Rank evenly spaced frames by detail, useful exposure and change from the last
// sample. Limit the readback to 48 × 30 pixels, regardless of camera resolution.
export async function inspectClip(clip: Clip, signal: AbortSignal) {
  if (clip.photo) return [{ time: clip.duration / 2, value: 1 }];
  const input = inputFor(clip.file);
  const probe = document.createElement("canvas");
  probe.width = 48;
  probe.height = 30;
  const ctx = probe.getContext("2d", { willReadFrequently: true })!;
  try {
    const track = await input.getPrimaryVideoTrack();
    if (!track) throw Error("No video");
    const start = (await track.getFirstTimestamp()) + clip.start;
    const count = clamp(Math.ceil(clip.duration * 2.5), 4, 48);
    const times = Array.from(
      { length: count },
      (_, i) => start + (clip.duration * (i + 0.5)) / count,
    );
    const sink = new CanvasSink(track, { width: 48, height: 30, fit: "fill", poolSize: 2 });
    const samples: Sample[] = [];
    const prev = new Float32Array(48 * 30);
    for await (const frame of sink.canvasesAtTimestamps(times)) {
      signal.throwIfAborted();
      if (!frame) throw Error("Frame unavailable");
      ctx.drawImage(frame.canvas, 0, 0);
      const data = ctx.getImageData(0, 0, 48, 30).data;
      let exposure = 0,
        change = 0,
        detail = 0;
      for (let i = 0; i < prev.length; i++) {
        const luma = (data[4 * i] * 0.25 + data[4 * i + 1] * 0.65 + data[4 * i + 2] * 0.1) / 255;
        exposure += 1 - Math.abs(luma - 0.5) * 2;
        if (samples.length) change += Math.abs(luma - prev[i]);
        if (i % 48) detail += Math.abs(luma - prev[i - 1]);
        prev[i] = luma;
      }
      const value = exposure * 0.12 + detail + Math.min(change, prev.length * 0.18) * 1.4;
      samples.push({ time: times[samples.length] - start, value });
    }
    return samples;
  } finally {
    input.dispose();
  }
}

// Use one global frame clock. Rounding each clip independently would accumulate
// audio drift at non-integer frame boundaries, especially on faster songs.
export async function* reelFrames(
  clips: Clip[],
  height: number,
  signal: AbortSignal,
  from = 0,
  still = false,
) {
  let i = 0,
    offset = 0;
  for (const [index, clip] of clips.entries()) {
    const end = offset + clip.duration;
    const begin = offset;
    offset = end;
    if (from >= end - 1e-8) continue;
    const count = still ? 1 : Math.ceil((end - from) * FPS - 1e-7) - i;
    const next = (canvas: HTMLCanvasElement | OffscreenCanvas) => {
      const t = from + i++ / FPS;
      const fromCut = index > 0 ? t - begin : Infinity;
      const toCut = index + 1 < clips.length ? end - t : Infinity;
      const cut =
        Math.min(fromCut, toCut) < 0.3 ? (fromCut <= toCut ? fromCut : -toCut) : undefined;
      return { canvas, t, focus: clip.focus, cut };
    };
    if (clip.photo) {
      const frame = await photoFrame(clip.file, height, signal);
      for (let n = 0; n < count; n++) {
        signal.throwIfAborted();
        yield next(frame);
      }
      if (still) return;
      continue;
    }
    const input = inputFor(clip.file);
    try {
      signal.throwIfAborted();
      const track = await input.getPrimaryVideoTrack();
      if (!track) throw Error("Missing track");
      const first = (await track.getFirstTimestamp()) + clip.start;
      const times = Array.from(
        { length: count },
        (_, n) => first + Math.max(0, from + (n + i) / FPS - begin),
      );
      const sink = new CanvasSink(track, {
        poolSize: 3,
        height: Math.min(height, await track.getDisplayHeight()),
      });
      for await (const frame of sink.canvasesAtTimestamps(times)) {
        signal.throwIfAborted();
        if (!frame) throw Error("Missing frame");
        yield next(frame.canvas);
        if (still) return;
      }
    } finally {
      input.dispose();
    }
  }
}

export async function encodeReel(
  clips: Clip[],
  options: Options,
  cues: Cue[],
  mix: AudioBuffer,
  size: 720 | 1080,
  signal: AbortSignal,
  onProgress: (percent: number) => void,
) {
  const duration = lengthOf(clips);
  const { width, height } = sizeFor(options.format, size);
  const bitrate = size === 720 ? 4800000 : 9000000;
  const codec = await getFirstEncodableVideoCodec(["avc", "vp9", "vp8"], {
    width,
    height,
    bitrate,
    frameRate: FPS,
  });
  if (!codec) throw Error("Video encoding unavailable");
  const mp4 = codec === "avc";
  if (
    mp4 &&
    !(await canEncodeAudio("aac", {
      numberOfChannels: 2,
      sampleRate: SAMPLE_RATE,
      bitrate: 160000,
    }))
  ) {
    const { registerAacEncoder } = await import("@mediabunny/aac-encoder");
    registerAacEncoder();
  }
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d", { alpha: false });
  if (!context) throw Error("Canvas unavailable");
  const output = new Output({
    target: new BufferTarget(),
    format: mp4 ? new Mp4OutputFormat({ fastStart: "in-memory" }) : new WebMOutputFormat(),
  });
  const audio = new AudioBufferSource({ codec: mp4 ? "aac" : "opus", bitrate: 160000 });
  const video = new CanvasSource(canvas, { codec, bitrate, keyFrameInterval: 2 });
  output.addVideoTrack(video, { frameRate: FPS });
  output.addAudioTrack(audio);
  try {
    const frames = Math.ceil(duration * FPS - 1e-7);
    signal.throwIfAborted();
    await output.start();

    async function writeVideo() {
      let i = 0;
      for await (const { canvas, t, focus, cut } of reelFrames(clips, height, signal)) {
        if (!context) throw Error("Canvas unavailable");
        paint(context, canvas, t, duration, options, cues, focus, cut);
        await video.add(t, Math.min(1 / FPS, duration - t));
        if (++i % 4 === 0) onProgress(Math.floor((i / frames) * 98));
      }
      if (i !== frames) throw Error("Incomplete video");
      video.close();
    }
    await Promise.all([writeVideo(), audio.add(mix).then(() => audio.close())]);
    signal.throwIfAborted();
    await output.finalize();
    if (!output.target.buffer?.byteLength) throw Error("Empty export");
    const extension = mp4 ? "mp4" : "webm";
    return new File([output.target.buffer], "PreStore-Reel." + extension, {
      type: "video/" + extension,
    });
  } catch (error) {
    if (output.state === "started") await output.cancel().catch(() => {});
    throw error;
  } finally {
    canvas.width = 0;
  }
}
