import { FFmpeg, FFFSType } from "@ffmpeg/ffmpeg";
import classWorkerURL from "@ffmpeg/ffmpeg/worker?worker&url";
import coreURL from "@ffmpeg/core?url";
import packedURL from "virtual:reel-decoder?url";
import { FPS, MAX_SECONDS, clamp } from "./plan";

// All clips in one selection share the job signal. Reuse the decoded module
// for that batch, releasing it when the job and its signal are discarded.
const modules = new WeakMap<AbortSignal, Blob>();

async function decoder(signal: AbortSignal) {
  const cached = modules.get(signal);
  if (cached) return cached;
  const response = await fetch(packedURL, { signal, cache: "force-cache" });
  if (!response.ok || !response.body) throw Error("Decoder unavailable");
  const blob = await new Response(response.body.pipeThrough(new DecompressionStream("gzip")), {
    headers: { "Content-Type": "application/wasm" },
  }).blob();
  modules.set(signal, blob);
  return blob;
}

// The expensive decoder is loaded only for imports the browser cannot read.
// No media is sent to a conversion service. WORKERFS lets the decoder seek in
// the File without first copying the entire input into WebAssembly memory.
export async function convertClip(
  file: File,
  signal: AbortSignal,
  report: (progress: number) => void,
) {
  signal.throwIfAborted();
  const bytes = await decoder(signal);
  signal.throwIfAborted();
  const wasmURL = URL.createObjectURL(bytes);
  const converter = new FFmpeg();
  const stop = () => converter.terminate();
  signal.addEventListener("abort", stop, { once: true });
  // A broken worker or a malformed input must not leave the editor stuck.
  const timeout = setTimeout(stop, 300_000);
  try {
    await converter.load({
      classWorkerURL: new URL(classWorkerURL, location.href).href,
      coreURL: new URL(coreURL, location.href).href,
      wasmURL,
    });
    signal.throwIfAborted();
    await converter.createDir("/media");
    const mounted = await converter.mount(
      FFFSType.WORKERFS,
      { blobs: [{ name: "input", data: file }] },
      "/media",
    );
    if (!mounted) throw Error("Cannot read video");
    const avc = await VideoDecoder.isConfigSupported({ codec: "avc1.42E01E" });
    // Use VP8 with uncompressed PCM in Matroska when AVC is missing.
    // This avoids requiring another audio codec for the intermediate file.
    const extension = avc.supported ? ".mp4" : ".mkv";
    const output = "clip" + extension;
    converter.on("progress", ({ progress, time }) => {
      const fraction = Math.max(progress || 0, time / (MAX_SECONDS * 1e6));
      if (Number.isFinite(fraction)) report(clamp(Math.round(fraction * 100), 0, 99));
    });
    // Fixed paths and local demuxers only. Preserve rotation, skip embedded
    // album art, cap the working copy to a reel, and don't upscale small clips.
    const result = await converter.exec([
      "-protocol_whitelist",
      "file",
      "-format_whitelist",
      "mov,mp4,m4a,3gp,3g2,mj2,matroska,webm,avi,mpeg,mpegts,ogg,asf,flv,hevc,h264",
      "-i",
      "/media/input",
      "-t",
      String(MAX_SECONDS),
      "-map",
      "0:V:0",
      "-map",
      "0:a:0?",
      "-map_metadata",
      "-1",
      "-vf",
      "scale='min(1920,iw)':'min(1920,ih)':force_original_aspect_ratio=decrease:force_divisible_by=2",
      "-r",
      String(FPS),
      "-pix_fmt",
      "yuv420p",
      ...(avc.supported
        ? ["-c:v", "libx264", "-preset", "ultrafast", "-crf", "20", "-c:a", "aac", "-b:a", "128k"]
        : [
            "-c:v",
            "libvpx",
            "-threads",
            "1",
            "-deadline",
            "realtime",
            "-cpu-used",
            "8",
            "-b:v",
            "5M",
            "-c:a",
            "pcm_s16le",
          ]),
      "-ac",
      "2",
      "-ar",
      "48000",
      output,
    ]);
    if (result !== 0) throw Error("Conversion failed");
    const data = await converter.readFile(output);
    signal.throwIfAborted();
    if (typeof data === "string" || !data.length) throw Error("No output");
    return new File([data.slice()], file.name.replace(/\.[^.]+$/, "") + extension, {
      type: avc.supported ? "video/mp4" : "video/x-matroska",
    });
  } finally {
    clearTimeout(timeout);
    signal.removeEventListener("abort", stop);
    stop();
    URL.revokeObjectURL(wasmURL);
  }
}
