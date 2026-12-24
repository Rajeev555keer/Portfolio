import { useEffect, useMemo, useReducer, useRef, useState } from "react";
import type { Clip, Song } from "@/lib/reel/media";
import {
  beatAt,
  defaults,
  MAX_SECONDS,
  SAMPLE_RATE,
  scriptCues,
  type Cue,
  type Options,
} from "@/lib/reel/plan";
import type { readBrief } from "@/lib/reel/brief";
import { mix, loopLength } from "@/lib/reel/audio";
import { transcribe, type Language, type SpeechStatus } from "@/lib/reel/transcribe";
import {
  joinAudio,
  cutClips,
  highlights,
  lengthOf,
  MAX_CLIPS,
  recutCues,
  speechCuts,
  uncut,
  type Cut,
} from "@/lib/reel/timeline";
import { clearDraft, hasDraft, readDraft, saveDraft, type Project } from "@/lib/reel/draft";
import {
  firstTemplate,
  templates,
  withTemplate,
  sampleFor,
  type TemplateId,
} from "@/lib/reel/templates";
import { waveform } from "@/lib/reel/tempo";
import type { MotionLevel } from "@/lib/reel/motion";

type History = { past: Project[]; now: Project; future: Project[]; group?: string };
type Mutation =
  "undo" | "redo" | { change: (p: Project) => Project; group?: string; reset?: boolean };
const initial: Project = { options: defaults, clips: [], cues: [] };

function history(h: History, m: Mutation): History {
  if (m === "undo")
    return h.past.length
      ? { past: h.past.slice(0, -1), now: h.past.at(-1)!, future: [h.now, ...h.future] }
      : h;
  if (m === "redo")
    return h.future.length
      ? { past: [...h.past, h.now], now: h.future[0], future: h.future.slice(1) }
      : h;
  const now = m.change(h.now);
  const past = m.reset
    ? []
    : m.group && h.group === m.group
      ? h.past
      : [...h.past, h.now].slice(-25);
  // History items share their source buffers. Evict old revisions if repeated
  // replacements/trims would retain too much decoded audio on a phone.
  const buffers = new Set<AudioBuffer>();
  let bytes = 0;
  for (let i = past.length; i >= 0; i--) {
    const p = past[i] ?? now;
    for (const b of [...p.clips.map((c) => c.audio), p.song?.audio]) {
      if (!b || buffers.has(b)) continue;
      buffers.add(b);
      bytes += b.length * b.numberOfChannels * 4;
    }
    if (bytes > 115 * 1024 * 1024)
      return { past: past.slice(i + 1), now, future: [], group: m.group };
  }
  return { past, now, future: [], group: m.group };
}

type Task = "opening" | "encoding" | "music" | "highlights" | "saving" | "restoring";
type Problem = Task | "limit" | "quiet" | "uncut";

export function useReel(hi = false) {
  const [choice, setChoice] = useState<TemplateId>(firstTemplate);
  const [level, setLevel] = useState<MotionLevel>("max");
  const [state, dispatch] = useReducer(history, { past: [], now: initial, future: [] });
  const { clips, song, options, cues } = state.now;
  const [quick, setQuick] = useState(false);
  const [auto, setAuto] = useState(true);
  const [language, setLanguage] = useState<Language>("auto");
  const [status, setStatus] = useState<SpeechStatus>("idle");
  const [progress, setProgress] = useState(0);
  const [busy, setBusy] = useState<Task | "converting" | null>(null);
  const [error, setError] = useState<Problem | null>(null);
  const [openingFile, setOpeningFile] = useState("");
  const [resolution, setResolution] = useState<720 | 1080>(720);
  const [result, setResult] = useState<{ url: string; file: File } | null>(null);
  const [jump, setJump] = useState({ time: 0 });
  const [draft, setDraft] = useState(false);
  const [saved, setSaved] = useState<Project | null>(null);
  const [pace, setPace] = useState(4);
  const job = useRef<AbortController | null>(null);
  const speech = useRef<AbortController | null>(null);
  const duration = lengthOf(clips);
  const original = useMemo(() => joinAudio(clips), [clips]);
  const peaks = useMemo(() => {
    const data = song?.audio.getChannelData(0) ?? original?.getChannelData(0);
    const length = Math.round(duration * SAMPLE_RATE);
    return data
      ? waveform(
          data,
          96,
          length,
          song && data.length < length ? loopLength(data.length, options) : data.length,
        )
      : [];
  }, [song, original, duration, options]);
  const transcribing = status === "loading" || status === "listening";
  const seek = (time: number) => setJump({ time });

  useEffect(() => {
    void hasDraft()
      .then(setDraft)
      .catch(() => {});
    return () => {
      job.current?.abort();
      speech.current?.abort();
    };
  }, []);
  useEffect(
    () => () => {
      if (result) URL.revokeObjectURL(result.url);
    },
    [result],
  );

  function update(m: Mutation) {
    setResult(null);
    setError(null);
    dispatch(m);
  }
  function change(values: Partial<Project>, group?: string) {
    update({ change: (p) => ({ ...p, ...values }), group });
  }
  function edit(values: Partial<Options>, group?: string) {
    update({ change: (p) => ({ ...p, options: { ...p.options, ...values } }), group });
  }
  function stopSpeech() {
    speech.current?.abort();
    setStatus("idle");
  }

  async function recognize(audio: AudioBuffer, appendAt?: number, spoken = language) {
    stopSpeech();
    const controller = (speech.current = new AbortController());
    const { signal } = controller;
    setStatus("loading");
    setProgress(0);
    setResult(null);
    try {
      const lines = await transcribe(audio, spoken, signal, (step, percent) => {
        if (!signal.aborted) {
          setStatus(step);
          setProgress(percent ?? 0);
        }
      });
      if (signal.aborted || !lines.length) return;
      const delta = appendAt ?? 0;
      const translated = lines.map((c) => ({
        ...c,
        start: c.start + delta,
        end: c.end + delta,
        words: c.words.map((t) => t + delta),
      }));
      update({
        change: (p) => ({
          ...p,
          cues: appendAt === undefined ? lines : [...p.cues, ...translated],
          options: { ...p.options, captions: true },
        }),
      });
    } catch {
      if (!signal.aborted) setStatus("failed");
    }
  }

  async function task(type: Task, work: (signal: AbortSignal) => Promise<void>) {
    if (busy) return;
    const controller = (job.current = new AbortController());
    setBusy(type);
    setOpeningFile("");
    setError(null);
    setProgress(0);
    try {
      await work(controller.signal);
    } catch {
      if (!controller.signal.aborted) setError(type);
    } finally {
      if (job.current === controller) {
        job.current = null;
        setBusy(null);
      }
    }
  }

  function reset(project: Project) {
    stopSpeech();
    seek(0);
    update({ change: () => project, reset: true });
  }

  function load(files: File[] | null, append = false, brief?: ReturnType<typeof readBrief>) {
    if (files && !files.length) return;
    const room = MAX_SECONDS - (append ? duration : 0);
    if (
      files &&
      (files.length + (append ? clips.length : 0) > MAX_CLIPS || room < files.length * 0.2)
    ) {
      setError("limit");
      return;
    }
    stopSpeech();
    return task("opening", async (signal) => {
      const { importClip, isPhoto } = await import("@/lib/reel/media");
      const demo = !files;
      const selected = brief?.template ?? choice;
      const recipe = templates[selected];
      const setup: Options = {
        ...withTemplate(
          { ...defaults, fit: demo ? "fill" : "auto", motionLevel: level, captions: demo || auto },
          selected,
        ),
        ...brief?.options,
      };
      const spoken = brief?.language ?? language;
      if (!append && !demo) {
        setLanguage(spoken);
        setPace(brief?.pace ?? 4);
      }
      const soundtrackBar = beatAt(0, setup.style).bar;
      const films = [
        recipe.film,
        ...[
          "/looks/arctic-blue.mp4",
          "/looks/amber-film.mp4",
          "/looks/rose-dusk.mp4",
          "/looks/silver-mono.mp4",
        ].filter((f) => f !== recipe.film),
      ].slice(0, 4);
      const exampleLines = demo ? sampleFor(selected, hi).cues.map((c) => c.text) : [];
      const selection =
        files ??
        (await Promise.all(
          films.map(async (path) => {
            const response = await fetch(path, { signal });
            if (!response.ok) throw Error("Demo unavailable");
            const blob = await response.blob();
            return new File([blob], path.split("/").at(-1)!, { type: blob.type });
          }),
        ));
      const next: Clip[] = [];

      for (const [i, file] of selection.entries()) {
        signal.throwIfAborted();
        if (!demo) setOpeningFile(file.name);
        const max = (room - lengthOf(next)) / (selection.length - i);
        next.push(
          await importClip(
            file,
            signal,
            demo ? soundtrackBar : isPhoto(file) ? Math.min(3, max) : max,
            (percent) => {
              setBusy("converting");
              setProgress(percent);
            },
          ),
        );
        signal.throwIfAborted();
        setBusy("opening");
        setProgress(Math.round((100 * next.length) / selection.length));
      }
      setOpeningFile("");
      signal.throwIfAborted();
      let ready = next;
      if (!append && !demo && (quick || brief?.pace)) {
        setBusy("highlights");
        setProgress(0);
        const cuts = await findCuts(next, setup, brief?.pace ?? 4, signal);
        if (lengthOf(next) - lengthOf(cuts) > 0.01) ready = cutClips(next, cuts);
      }
      signal.throwIfAborted();
      const audio = joinAudio(ready);
      if (append) {
        change({ clips: [...clips, ...next] });
        seek(duration);
      } else {
        reset({
          clips: next,
          options: demo ? { ...setup, title: exampleLines[0] } : setup,
          cues: demo
            ? scriptCues(
                [...exampleLines, hi ? "Apni kahani likho" : "Tell your story"].join("\n"),
                [],
                lengthOf(next),
              ).slice(1)
            : [],
        });
      }
      if (ready !== next) change({ clips: ready });
      setStatus(demo ? "demo" : audio || (append && original) ? "idle" : "silent");
      if (audio && !demo && (append ? options.captions && auto : setup.captions))
        void recognize(audio, append ? duration : undefined, spoken);
    });
  }

  function recut(cuts: Cut[], focus = 0, updated?: Clip[]) {
    if (cuts.length > MAX_CLIPS || lengthOf(cuts) > MAX_SECONDS + 1e-5) {
      setError("limit");
      return;
    }
    if (!cuts.length) return;
    stopSpeech();
    change({ clips: updated ?? cutClips(clips, cuts), cues: recutCues(clips, cuts, cues) });
    seek(lengthOf(cuts, focus));
  }

  function trim(index: number, from: number, seconds: number) {
    return task("opening", async (signal) => {
      const { openClip } = await import("@/lib/reel/media");
      const clip = clips[index];
      const next = await openClip(clip.file, signal, from, seconds);
      signal.throwIfAborted();
      const cuts = uncut(clips);
      cuts[index] = { index, from: next.start - clip.start, duration: next.duration };
      const updated = clips.slice();
      updated[index] = { ...next, focus: clip.focus };
      recut(cuts, index, updated);
    });
  }

  async function findCuts(items: Clip[], settings: Options, beats: number, signal: AbortSignal) {
    const { inspectClip } = await import("@/lib/reel/media");
    const samples = [];
    for (const clip of items) {
      samples.push(await inspectClip(clip, signal));
      setProgress(Math.round((100 * samples.length) / items.length));
    }
    signal.throwIfAborted();
    return highlights(
      items,
      samples,
      beatAt(0, settings.style, settings).beat,
      settings.offset ?? 0,
      beats,
    );
  }

  function montage() {
    return task("highlights", async (signal) => {
      const cuts = await findCuts(clips, options, pace, signal);
      if (duration - lengthOf(cuts) < 0.01) setError("uncut");
      else recut(cuts);
    });
  }
  function silence() {
    const cuts = clips.flatMap((c, i) => {
      if (!c.audio) return [{ index: i, from: 0, duration: c.duration }];
      const start = Math.round((c.start - c.audioBase) * SAMPLE_RATE);
      const pcm = c.audio
        .getChannelData(0)
        .subarray(start, start + Math.round(c.duration * SAMPLE_RATE));
      const right =
        c.audio.numberOfChannels > 1
          ? c.audio.getChannelData(1).subarray(start, start + pcm.length)
          : undefined;
      return speechCuts(pcm, SAMPLE_RATE, i, c.duration, right);
    });
    if (duration - lengthOf(cuts) < 0.01) setError("quiet");
    else recut(cuts);
  }
  function music(track?: Song) {
    change({
      song: track,
      options: {
        ...options,
        bpm: track ? (track.grid?.bpm ?? 120) : undefined,
        offset: track?.grid?.offset,
      },
    });
  }
  function importMusic(file: File, from = 0) {
    return task("music", async (signal) => {
      const { openSong } = await import("@/lib/reel/media");
      const track = await openSong(file, signal, from);
      signal.throwIfAborted();
      music(track);
    });
  }
  function soundtrack() {
    return mix(original, duration, options, song?.audio);
  }

  function encode() {
    if (!clips.length || transcribing) return;
    return task("encoding", async (signal) => {
      const { encodeReel } = await import("@/lib/reel/media");
      signal.throwIfAborted();
      const file = await encodeReel(
        clips,
        options,
        cues,
        soundtrack(),
        resolution,
        signal,
        (value) => {
          if (!signal.aborted) setProgress(value);
        },
      );
      if (!signal.aborted) setResult({ url: URL.createObjectURL(file), file });
    });
  }

  return {
    clips,
    choice,
    setChoice,
    level: clips.length ? (options.motionLevel ?? "clean") : level,
    changeLevel: (value: MotionLevel) => {
      if (clips.length)
        edit({ motionLevel: value, motion: true, signature: options.signature ?? true });
      else setLevel(value);
    },
    applyTemplate: (id: TemplateId | undefined) => {
      if (!clips.length || busy) return;
      update({ change: (p) => ({ ...p, options: withTemplate(p.options, id) }) });
    },
    options,
    original,
    song,
    peaks,
    cues,
    duration,
    edit,
    auto,
    quick,
    setQuick,
    setAuto,
    language,
    setLanguage,
    status,
    progress,
    recognize,
    stopSpeech,
    transcribing,
    load,
    recut,
    trim,
    pace,
    setPace,
    montage,
    silence,
    music,
    importMusic,
    soundtrack,
    busy,
    error,
    openingFile,
    encode,
    dismiss: () => setError(null),
    cancel: () => job.current?.abort(),
    result,
    resolution,
    jump,
    seek,
    resize: (value: 720 | 1080) => {
      setResult(null);
      setResolution(value);
    },
    setCues: (value: Cue[]) => {
      setStatus("idle");
      change({ cues: value, options: { ...options, captions: true } });
    },
    focus: (index: number, focus: number) =>
      change({ clips: clips.map((c, i) => (i === index ? { ...c, focus } : c)) }, "focus" + index),
    canUndo: !!state.past.length,
    canRedo: !!state.future.length,
    go: (dir: "undo" | "redo") => {
      stopSpeech();
      update(dir);
      seek(0);
    },
    close: () => reset(initial),
    draft,
    saved: saved === state.now,
    save: () =>
      task("saving", async () => {
        await saveDraft(state.now);
        setDraft(true);
        setSaved(state.now);
      }),
    restore: () =>
      task("restoring", async (signal) => {
        const project = await readDraft(signal);
        signal.throwIfAborted();
        reset(project);
        setSaved(project);
      }),
    erase: () =>
      task("saving", async () => {
        await clearDraft();
        setDraft(false);
        setSaved(null);
      }),
  };
}

export type Reel = ReturnType<typeof useReel>;
