import { useEffect, useMemo, useRef, useState } from "react";
import type { Clip } from "@/lib/reel/media";
import { defaults, MAX_SECONDS, scriptCues, type Cue, type Options } from "@/lib/reel/plan";
import { score, mix } from "@/lib/reel/audio";
import { transcribe, type Language, type SpeechStatus } from "@/lib/reel/transcribe";

export function useReel() {
  const [clip, setClip] = useState<Clip | null>(null);
  const [options, setOptions] = useState(defaults);
  const [auto, setAuto] = useState(true);
  const [language, setLanguage] = useState<Language>("auto");
  const [status, setStatus] = useState<SpeechStatus>("idle");
  const [transcript, setTranscript] = useState<Cue[]>([]);
  const [script, setScript] = useState("");
  const [progress, setProgress] = useState(0);
  const [busy, setBusy] = useState<"opening" | "encoding" | null>(null);
  const [error, setError] = useState<"open" | "encode" | null>(null);
  const [resolution, setResolution] = useState<720 | 1080>(720);
  const [result, setResult] = useState<{ url: string; file: File } | null>(null);
  const job = useRef<AbortController | null>(null);
  const speech = useRef<AbortController | null>(null);

  const duration = clip?.duration ?? 0;
  const tracks = useMemo(
    () => (duration ? score(options.style, duration) : null),
    [duration, options.style],
  );
  const cues = useMemo(
    () => scriptCues(script, transcript, duration),
    [script, transcript, duration],
  );
  const transcribing = status === "loading" || status === "listening";

  useEffect(
    () => () => {
      job.current?.abort();
      speech.current?.abort();
    },
    [],
  );
  useEffect(
    () => () => {
      if (result) URL.revokeObjectURL(result.url);
    },
    [result],
  );

  function edit(settings: Partial<Options>) {
    setResult(null);
    setOptions((current) => ({ ...current, ...settings }));
  }

  function stopSpeech() {
    speech.current?.abort();
    setStatus("idle");
  }

  async function recognize(audio: AudioBuffer) {
    stopSpeech();
    const controller = (speech.current = new AbortController());
    const { signal } = controller;
    setResult(null);
    setStatus("loading");
    setProgress(0);
    try {
      const lines = await transcribe(audio, language, signal, (step, value) => {
        if (!signal.aborted) {
          setStatus(step);
          setProgress(value ?? 0);
        }
      });
      if (signal.aborted || !lines.length) return;
      setTranscript(lines);
      setScript(lines.map((cue) => cue.text).join("\n"));
      edit({ captions: true });
    } catch {
      if (!signal.aborted) setStatus("failed");
    }
  }

  async function load(file: File | null, from = 0, seconds = MAX_SECONDS, trim = false) {
    job.current?.abort();
    const controller = (job.current = new AbortController());
    const { signal } = controller;
    if (transcribing) stopSpeech();
    setBusy("opening");
    setError(null);
    try {
      const { openClip } = await import("@/lib/reel/media");
      if (signal.aborted) return;
      const demo = !file;
      if (!file) {
        const response = await fetch("/looks/rose-dusk.mp4", { signal });
        if (!response.ok) throw Error("Demo unavailable");
        file = new File([await response.blob()], "Golden hour.mp4", { type: "video/mp4" });
      }
      const next = await openClip(file, signal, from, seconds);
      if (signal.aborted) return;
      setClip(next);
      setResult(null);
      setTranscript([]);
      setScript(demo ? "Chase the light\nWatch the sunset\nBreathe it in" : "");
      if (!trim) setOptions({ ...defaults, title: demo ? "Golden hour" : "", captions: auto });
      setStatus(demo ? "demo" : next.audio ? "idle" : "silent");
      const withCaptions = trim ? auto && options.captions : auto;
      if (withCaptions && next.audio) void recognize(next.audio);
    } catch {
      if (!signal.aborted) setError("open");
    } finally {
      if (job.current === controller) setBusy(null);
    }
  }

  function soundtrack() {
    if (!tracks || !clip) throw Error("Missing video");
    return mix(clip.audio, tracks, options);
  }

  async function encode() {
    if (!clip || busy || transcribing) return;
    const controller = (job.current = new AbortController());
    const { signal } = controller;
    setBusy("encoding");
    setError(null);
    setProgress(0);
    setResult(null);
    try {
      const { encodeReel } = await import("@/lib/reel/media");
      signal.throwIfAborted();
      const file = await encodeReel(
        clip,
        options,
        cues,
        soundtrack(),
        resolution,
        signal,
        (percent) => {
          if (!signal.aborted) setProgress(percent);
        },
      );
      if (!signal.aborted) setResult({ url: URL.createObjectURL(file), file });
    } catch {
      if (!signal.aborted) setError("encode");
    } finally {
      if (job.current === controller) setBusy(null);
    }
  }
  return {
    clip,
    options,
    edit,
    auto,
    setAuto,
    language,
    setLanguage,
    status,
    progress,
    recognize,
    stopSpeech,
    transcribing,
    script,
    changeScript: (value: string) => {
      setResult(null);
      setScript(value);
    },
    cues,
    load,
    soundtrack,
    busy,
    error,
    encode,
    cancel: () => job.current?.abort(),
    result,
    resolution,
    resize: (value: 720 | 1080) => {
      setResult(null);
      setResolution(value);
    },
  };
}

export type Reel = ReturnType<typeof useReel>;
