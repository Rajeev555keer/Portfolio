import { ImageClassifier } from "@mediapipe/tasks-vision";
import wasmLoaderPath from "@mediapipe/tasks-vision/vision_wasm_internal.js?url";
import wasmBinaryPath from "@mediapipe/tasks-vision/vision_wasm_internal.wasm?url";
import { sceneFrom } from "./scenes";

// The only external request is a fixed, integrity-checked model download.
// Frames stay in local canvases. The runtime is bundled with the app.
const weights =
  "https://storage.googleapis.com/mediapipe-models/image_classifier/efficientnet_lite0/int8/1/efficientnet_lite0.tflite";
export async function detectScene(frames: HTMLCanvasElement[], abort: AbortSignal) {
  const signal = AbortSignal.any([abort, AbortSignal.timeout(45000)]);
  const response = await fetch(weights, {
    signal,
    credentials: "omit",
    referrerPolicy: "no-referrer",
    cache: "force-cache",
    integrity: "sha256-vC/+GcERjeDAwqkIiZLaVYlyJlbg+6gUIThTAKSjSxY=",
  });
  if (!response.ok) throw new Error("Cannot load scene model");
  const modelAssetBuffer = new Uint8Array(await response.arrayBuffer());
  signal.throwIfAborted();
  const model = await ImageClassifier.createFromOptions(
    { wasmBinaryPath, wasmLoaderPath },
    {
      baseOptions: { modelAssetBuffer, delegate: "CPU" },
      runningMode: "IMAGE",
      maxResults: 4,
    },
  );
  try {
    const output = [];
    for (const frame of frames) {
      await new Promise((resolve) => window.setTimeout(resolve, 0));
      signal.throwIfAborted();
      output.push(model.classify(frame).classifications[0]?.categories ?? []);
    }
    return sceneFrom(output);
  } finally {
    model.close();
  }
}
