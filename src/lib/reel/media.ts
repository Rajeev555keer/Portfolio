import {
  MP4,
  WEBM,
  QTFF,
  MATROSKA,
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
import { clamp, FPS, SAMPLE_RATE, MAX_SECONDS, type Options, type Cue } from "./plan";
import { paint } from "./paint";

export type Clip = {
  file: File;
  start: number;
  duration: number;
  total: number;
  audio: AudioBuffer | null;
  audioUnavailable: boolean;
};
const inputFor = (file: File) =>
  new Input({
    source: new BlobSource(file),
    formats: [MP4, QTFF, WEBM, MATROSKA],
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

export async function openClip(
  file: File,
  signal: AbortSignal,
  from = 0,
  seconds = MAX_SECONDS,
): Promise<Clip> {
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
    return { file, start, duration, total, audio, audioUnavailable };
  } finally {
    input.dispose();
  }
}

export async function encodeReel(
  clip: Clip,
  options: Options,
  cues: Cue[],
  mix: AudioBuffer,
  width: 720 | 1080,
  signal: AbortSignal,
  onProgress: (percent: number) => void,
) {
  const height = (width * 16) / 9;
  const bitrate = width === 720 ? 4800000 : 9000000;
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
  const input = inputFor(clip.file);
  try {
    const track = await input.getPrimaryVideoTrack();
    if (!track) throw Error("Missing track");
    const start = (await track.getFirstTimestamp()) + clip.start;
    const frames = Math.ceil(clip.duration * FPS);
    const times = Array.from({ length: frames }, (_, i) => start + i / FPS);
    const sink = new CanvasSink(track, {
      poolSize: 3,
      height: Math.min(height, await track.getDisplayHeight()),
    });
    signal.throwIfAborted();
    await output.start();

    async function writeVideo() {
      let i = 0;
      for await (const frame of sink.canvasesAtTimestamps(times)) {
        signal.throwIfAborted();
        if (!frame || !context) throw Error("Missing frame");
        const t = i / FPS;
        paint(context, frame.canvas, t, clip.duration, options, cues);
        await video.add(t, Math.min(1 / FPS, clip.duration - t));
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
    input.dispose();
    canvas.width = 0;
  }
}
