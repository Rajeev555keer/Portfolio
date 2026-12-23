import type { Cue } from "./plan";

export type Language = "auto" | "hindi" | "english";
export type SpeechStatus =
  "idle" | "demo" | "loading" | "listening" | "silent" | "empty" | "failed" | "done";

export async function transcribe(
  audio: AudioBuffer,
  language: Language,
  signal: AbortSignal,
  update: (status: SpeechStatus, progress?: number) => void,
): Promise<Cue[]> {
  const context = new OfflineAudioContext(1, Math.ceil(audio.duration * 16000), 16000);
  const source = context.createBufferSource();
  source.buffer = audio;
  source.connect(context.destination);
  source.start();
  const pcm = (await context.startRendering()).getChannelData(0).slice();
  signal.throwIfAborted();
  if (!pcm.some((value) => Math.abs(value) > 0.003)) {
    update("silent");
    return [];
  }

  const worker = new Worker(new URL("./speech.worker.ts", import.meta.url), { type: "module" });
  let timeout: ReturnType<typeof setTimeout>;
  try {
    return await new Promise<Cue[]>((resolve, reject) => {
      const progress = new Map<string, number>();
      const fail = () => reject(new Error("Speech recognition unavailable"));
      const watchdog = () => {
        clearTimeout(timeout);
        timeout = setTimeout(fail, 180000);
      };
      signal.addEventListener("abort", () => reject(signal.reason), { once: true });
      worker.onerror = fail;
      worker.onmessage = ({ data }) => {
        watchdog();
        if (data.failed) return fail();
        if (data.switching) {
          progress.clear();
          update("loading", 0);
        }
        if (data.ready) update("listening");
        if (data.file && Number.isFinite(data.progress)) {
          progress.set(data.file, Math.max(progress.get(data.file) ?? 0, data.progress));
          update("loading", Math.round([...progress.values()].reduce((a, b) => a + b, 0) / 2));
        }
        if (Array.isArray(data.cues)) {
          update(data.cues.length ? "done" : "empty");
          resolve(data.cues);
        }
      };
      watchdog();
      worker.postMessage({ pcm, language }, [pcm.buffer]);
    });
  } finally {
    clearTimeout(timeout!);
    worker.terminate();
  }
}
