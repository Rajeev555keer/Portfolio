import { createWorker, OEM, PSM } from "tesseract.js";
import workerPath from "tesseract.js/dist/worker.min.js?url";
import corePath from "tesseract.js-core/tesseract-core-lstm.wasm.js?url";
import type { Cue } from "./quality.ts";

// Keep the worker, WASM and language data on this origin. Use a bounded,
// downscaled frame, skip low confidence text and never persist OCR output.
export async function textModel(signal: AbortSignal) {
  signal.throwIfAborted();
  const worker = await createWorker("eng", OEM.LSTM_ONLY, {
    langPath: "/quality/v1",
    workerPath,
    corePath,
    workerBlobURL: false,
    cacheMethod: "none",
    errorHandler: () => {
      /* Failed jobs are reported to the caller. */
    },
  });
  try {
    signal.throwIfAborted();
    await worker.setParameters({ tessedit_pageseg_mode: PSM.SPARSE_TEXT, user_defined_dpi: "110" });
    return {
      async read(
        frame: HTMLCanvasElement,
        at: number,
        end: number,
        offset: number,
        height: number,
      ) {
        const result = await worker.recognize(frame, {}, { blocks: true, text: true });
        const cues: Cue[] = [];
        for (const block of result.data.blocks ?? [])
          for (const p of block.paragraphs)
            for (const line of p.lines) {
              const text = line.text.trim().replace(/\s+/g, " ");
              const { x0, x1, y0, y1 } = line.bbox;
              if (
                line.confidence < 66 ||
                !/[a-z]{3}/i.test(text) ||
                x1 - x0 < frame.width * 0.13 ||
                y1 - y0 < height * 0.014 ||
                y1 - y0 > height * 0.17
              )
                continue;
              cues.push({ text, at, end, low: offset + y1 >= height * 0.85 });
            }
        return cues;
      },
      close() {
        void worker.terminate();
      },
    };
  } catch (e) {
    void worker.terminate();
    throw e;
  }
}
