import { FaceDetector } from "@mediapipe/tasks-vision";
import faceLoader from "@mediapipe/tasks-vision/vision_wasm_internal.js?url";
import faceBinary from "@mediapipe/tasks-vision/vision_wasm_internal.wasm?url";
import { AudioClassifier } from "@mediapipe/tasks-audio";
import soundLoader from "@mediapipe/tasks-audio/audio_wasm_internal.js?url";
import soundBinary from "@mediapipe/tasks-audio/audio_wasm_internal.wasm?url";
import type { Mix } from "./quality.ts";

// These are fixed model downloads. No media, filenames or extracted features
// are sent. Failure only disables the corresponding optional AI check.
async function weights(name: string, integrity: string, abort: AbortSignal) {
  const signal = AbortSignal.any([abort, AbortSignal.timeout(18000)]);
  const response = await fetch("https://storage.googleapis.com/mediapipe-models/" + name, {
    credentials: "omit",
    referrerPolicy: "no-referrer",
    integrity,
    signal,
    cache: "force-cache",
  });
  if (!response.ok) throw Error("Model unavailable");
  return new Uint8Array(await response.arrayBuffer());
}

export async function faceModel(signal: AbortSignal) {
  const modelAssetBuffer = await weights(
    "face_detector/blaze_face_short_range/float16/1/blaze_face_short_range.tflite",
    "sha256-tFePNZQL9aGmVSFKHM5cqxPrpzwSl8144aBMI4CwFS8=",
    signal,
  );
  signal.throwIfAborted();
  return FaceDetector.createFromOptions(
    { wasmLoaderPath: faceLoader, wasmBinaryPath: faceBinary },
    {
      baseOptions: { modelAssetBuffer, delegate: "CPU" },
      runningMode: "IMAGE",
      minDetectionConfidence: 0.72,
    },
  );
}

// YAMNet consumes a 975 ms waveform at 16 kHz. Analyse short blocks, yielding
// to playback and cancellation between inferences.
export async function classifyMix(
  mono: Float32Array,
  signal: AbortSignal,
  progress: (fraction: number) => void,
) {
  const modelAssetBuffer = await weights(
    "audio_classifier/yamnet/float32/1/yamnet.tflite",
    "sha256-TYtKUygtyD7wTj59vE+8mAguNORO15jhbDoM3UxYT68=",
    signal,
  );
  signal.throwIfAborted();
  const detector = await AudioClassifier.createFromOptions(
    { wasmLoaderPath: soundLoader, wasmBinaryPath: soundBinary },
    { baseOptions: { modelAssetBuffer, delegate: "CPU" }, maxResults: 12 },
  );
  const mix: Mix[] = [];
  try {
    const size = 15600;
    for (let i = 0; i < mono.length; i += size) {
      signal.throwIfAborted();
      const block = mono.subarray(i, i + size);
      if (block.length < size * 0.5) break;
      const scores = detector.classify(block, 16000)[0]?.classifications[0]?.categories;
      if (!scores?.length) throw Error("No audio classification");
      const score = (index: number) => scores.find((s) => s.index === index)?.score ?? 0;
      mix.push({
        at: i / 16000,
        end: (i + block.length) / 16000,
        music: score(132),
        voice: Math.max(score(0), score(1), score(2), score(3), score(5)),
      });
      progress((i + block.length) / mono.length);
      await new Promise((r) => setTimeout(r, 0));
    }
    return mix;
  } finally {
    detector.close();
  }
}
