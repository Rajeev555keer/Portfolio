import { env, pipeline, Tensor } from "@huggingface/transformers";
import wasm from "../../../node_modules/@huggingface/transformers/dist/ort-wasm-simd-threaded.jsep.wasm?url";
import { scriptCues, speechCues, speechWindows, timedPhrase, type Cue } from "./plan";

// Only public model weights come from Hugging Face. Audio never leaves this worker.
env.allowLocalModels = false;
if (env.backends.onnx.wasm) {
  env.backends.onnx.wasm.numThreads = 1;
  env.backends.onnx.wasm.wasmPaths = { wasm: new URL(wasm, self.location.href).href };
}

self.onmessage = async ({ data }: MessageEvent<{ pcm: Float32Array; language: string }>) => {
  try {
    const load = (hindi: boolean) =>
      pipeline(
        "automatic-speech-recognition",
        hindi ? "MaybeSomeone19/whisper-tiny-hinglish-onnx" : "Xenova/whisper-tiny",
        {
          revision: hindi
            ? "3a5b29845725c773eed1f7e04f4dcf69bddc79c4"
            : "5332fcc35e32a33b86612b9a57a89be7906102b1",
          dtype: "q8",
          device: "wasm",
          progress_callback: (event) => {
            if (event.status === "progress" && event.file.endsWith(".onnx")) {
              self.postMessage({ progress: Math.round(event.progress), file: event.file });
            }
          },
        },
      );
    let engine = await load(data.language === "hindi");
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
      if (language === "hindi") {
        await engine.dispose();
        self.postMessage({ switching: true });
        engine = await load(true);
        self.postMessage({ ready: true });
      }
    }
    if (language === "hindi") {
      // This model keeps Hindi in Latin script instead of translating to English.
      // It does not expose alignment heads, so distribute words within speech windows.
      const lines: Cue[] = [];
      for (const { start, end } of speechWindows(data.pcm)) {
        const out = await engine(data.pcm.subarray(start, end), {
          language,
          task: "transcribe",
          return_timestamps: true,
          max_new_tokens: 160,
        });
        const phrase = (Array.isArray(out) ? out[0] : out).text.trim();
        if (phrase) lines.push(...timedPhrase(phrase, start / 16000, end / 16000));
        self.postMessage({ ready: true });
      }
      self.postMessage({ cues: lines });
      return;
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
