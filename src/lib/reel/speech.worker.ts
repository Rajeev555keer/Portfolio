import { env, pipeline, Tensor } from "@huggingface/transformers";
import wasm from "../../../node_modules/@huggingface/transformers/dist/ort-wasm-simd-threaded.jsep.wasm?url";
import { scriptCues, speechCues } from "./plan";

// Only public model weights come from Hugging Face. Audio never leaves this worker.
env.allowLocalModels = false;
if (env.backends.onnx.wasm) {
  env.backends.onnx.wasm.numThreads = 1;
  env.backends.onnx.wasm.wasmPaths = { wasm: new URL(wasm, self.location.href).href };
}

self.onmessage = async ({ data }: MessageEvent<{ pcm: Float32Array; language: string }>) => {
  try {
    const engine = await pipeline("automatic-speech-recognition", "Xenova/whisper-tiny", {
      dtype: "q8",
      device: "wasm",
      progress_callback: (event) => {
        if (event.status === "progress" && event.file.endsWith(".onnx")) {
          self.postMessage({ progress: Math.round(event.progress), file: event.file });
        }
      },
    });
    self.postMessage({ ready: true });
    // The multilingual pipeline otherwise defaults to English. Compare Whisper's
    // language token scores after the single start-of-transcript token.
    let language = data.language;
    if (language === "auto") {
      const [start, hi, en] = engine.tokenizer.model.convert_tokens_to_ids([
        "<|startoftranscript|>",
        "<|hi|>",
        "<|en|>",
      ]);
      const { input_features } = await engine.processor(data.pcm.subarray(0, 30 * 16000));
      const { logits } = await engine.model.forward({
        input_features,
        decoder_input_ids: new Tensor("int64", [BigInt(start)], [1, 1]),
      });
      language = logits.data[hi] > logits.data[en] ? "hindi" : "english";
    }
    const output = await engine(data.pcm, {
      language,
      task: "transcribe",
      chunk_length_s: 25,
      stride_length_s: 4,
      return_timestamps: "word",
    });
    const result = Array.isArray(output) ? output[0] : output;
    const duration = data.pcm.length / 16000;
    const cues = speechCues(result.chunks ?? [], duration);
    self.postMessage({ cues: cues.length ? cues : scriptCues(result.text, [], duration) });
  } catch {
    self.postMessage({ failed: true });
  }
};
