import { useCallback, useEffect, useRef, useState } from "react";
import { Pause, Play, RotateCcw, Scissors, Plus } from "lucide-react";
import { usePreferences } from "@/lib/app-preferences";
import { clamp, clock, sizeFor, beatAt, FPS } from "@/lib/reel/plan";
import { paint } from "@/lib/reel/paint";
import { hasMotion } from "@/lib/reel/motion";
import { lengthOf, uncut, MAX_CLIPS } from "@/lib/reel/timeline";
import type { Reel } from "@/hooks/useReel";

type Props = { reel: Reel; select: (index: number) => void; add: () => void };
const nextFrame = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

export function ReelPreview({ reel, select, add }: Props) {
  const hi = usePreferences().language === "hi";
  const { clips, options, cues, duration, jump, peaks } = reel;
  const canvas = useRef<HTMLCanvasElement>(null);
  const audio = useRef<AudioContext | null>(null);
  const player = useRef<AudioBufferSourceNode | null>(null);
  const request = useRef<AbortController | null>(null);
  const position = useRef(0);
  const [running, setRunning] = useState(false);
  const [cover, setCover] = useState(true);
  const untouched = useRef(true);
  const [time, setTime] = useState(0);
  const [error, setError] = useState(false);
  const disabled = !!reel.busy;
  const size = sizeFor(options.format, 540);
  function shotAt(t: number) {
    const index = clips.findIndex((_, i) => lengthOf(clips, i + 1) > t + 1e-7);
    return index < 0 ? clips.length - 1 : index;
  }
  const active = shotAt(time);
  const strip = useRef<HTMLDivElement>(null);
  useEffect(() => {
    select(active);
    const row = strip.current;
    const item = row?.children[active] as HTMLElement | undefined;
    if (!item || !row) return;
    const delta = item.getBoundingClientRect().left - row.getBoundingClientRect().left;
    if (delta < 0 || delta + item.offsetWidth > row.clientWidth)
      row.scrollLeft += delta - (row.clientWidth - item.offsetWidth) / 2;
  }, [active, select]);
  const splitAt = time - lengthOf(clips, active);
  const { beat } = beatAt(0, options.style, options);

  const stop = useCallback(() => {
    request.current?.abort();
    const node = player.current;
    if (node) {
      node.disconnect();
      if (node.context.state === "running" && node.buffer) node.stop();
    }
    player.current = null;
    setRunning(false);
  }, []);

  useEffect(() => {
    const hide = () => {
      if (document.hidden) stop();
    };
    document.addEventListener("visibilitychange", hide);
    return () => {
      stop();
      document.removeEventListener("visibilitychange", hide);
      void audio.current?.close();
      audio.current = null;
    };
  }, [stop]);

  const render = useCallback(
    async (from: number, playback?: { context: AudioContext; buffer: AudioBuffer }) => {
      stop();
      const controller = (request.current = new AbortController());
      const { signal } = controller;
      const setPosition = (t: number) => {
        position.current = t;
        setTime(t);
      };
      setPosition(from);
      setError(false);
      setRunning(!!playback);
      try {
        const { reelFrames } = await import("@/lib/reel/media");
        signal.throwIfAborted();
        const ctx = canvas.current?.getContext("2d", { alpha: false });
        if (!ctx) throw Error("No canvas");
        let started = 0;
        // Before the first interaction, show a legible frame of the opening
        // animation like a video poster. Playback still starts at frame zero.
        if (playback || from > 0) untouched.current = false;
        const poster = untouched.current && hasMotion(options);
        setCover(poster);
        const coverTime = Math.min(
          beatAt(0, options.style, options).bar * 0.42,
          clips[0].duration * 0.42,
        );
        const seek = Math.min(poster ? coverTime : from, duration - 0.001);
        for await (const frame of reelFrames(clips, ctx.canvas.height, signal, seek, !playback)) {
          signal.throwIfAborted();
          if (playback) {
            const { context, buffer } = playback;
            if (!player.current) {
              const src = context.createBufferSource();
              src.buffer = buffer;
              src.connect(context.destination);
              started = context.currentTime - seek;
              src.start(0, seek);
              player.current = src;
            }
            while (!signal.aborted && context.currentTime - started < frame.t - 0.008)
              await nextFrame();
            signal.throwIfAborted();
            if (context.currentTime - started - frame.t > 0.1 && frame.t < duration - 1 / FPS)
              continue;
            setPosition(frame.t);
          }
          paint(ctx, frame.canvas, frame.t, duration, options, cues, frame.focus, frame.cut);
        }
        if (playback && !signal.aborted) {
          while (!signal.aborted && playback.context.currentTime - started < duration)
            await nextFrame();
          if (!signal.aborted) {
            stop();
            setPosition(duration);
          }
        }
      } catch {
        if (!signal.aborted) {
          stop();
          setError(true);
        }
      }
    },
    [stop, clips, options, cues, duration],
  );

  const lastJump = useRef<typeof jump | null>(null);
  useEffect(() => {
    if (disabled) {
      stop();
      return;
    }
    const t = lastJump.current === jump ? position.current : jump.time;
    lastJump.current = jump;
    void render(clamp(t, 0, duration));
    return stop;
  }, [disabled, duration, render, jump, stop]);

  function play() {
    try {
      const context = (audio.current ??= new AudioContext());
      void context.resume().catch(() => {
        stop();
        setError(true);
      });
      void render(time >= duration - 0.025 ? 0 : time, { buffer: reel.soundtrack(), context });
    } catch {
      stop();
      setError(true);
    }
  }

  function split() {
    const cuts = uncut(clips);
    cuts.splice(
      active,
      1,
      { index: active, from: 0, duration: splitAt },
      { index: active, from: splitAt, duration: clips[active].duration - splitAt },
    );
    reel.recut(cuts, active + 1);
    select(active + 1);
  }
  return (
    <>
      <div className="rc-monitor">
        <div className="rc-screen">
          <canvas
            ref={canvas}
            width={size.width}
            height={size.height}
            style={{
              aspectRatio: size.width + "/" + size.height,
              width: options.format === "9:16" ? undefined : "100%",
              height: options.format === "9:16" ? undefined : "auto",
            }}
            aria-label={hi ? "रील का प्रीव्यू" : "Reel preview"}
          />
          {cover && hasMotion(options) && !error && (
            <button type="button" className="rc-play-cover" onClick={play} disabled={disabled}>
              <Play aria-hidden="true" fill="currentColor" /> {hi ? "रील चलाएँ" : "Play reel"}
            </button>
          )}
        </div>
        {error && (
          <p role="alert">
            {hi
              ? "प्रीव्यू नहीं चला। दूसरा वीडियो आज़माएँ।"
              : "Preview unavailable. Try another video."}
          </p>
        )}
        <div className="rc-transport">
          <button
            type="button"
            aria-label={running ? "Pause" : "Play"}
            onClick={running ? stop : play}
            disabled={disabled}
          >
            {running ? <Pause /> : time >= duration ? <RotateCcw /> : <Play />}
          </button>
          <div className="rc-waveform">
            <div aria-hidden="true">
              {peaks.map((height, i) => (
                <i
                  key={i}
                  style={{
                    height: height * 100 + "%",
                    background: i / peaks.length <= time / duration ? "#b69bff" : undefined,
                  }}
                />
              ))}
            </div>
            <b style={{ left: (time / duration) * 100 + "%" }} />
            <input
              aria-label={hi ? "समय" : "Playhead"}
              type="range"
              min="0"
              max={duration}
              step="0.01"
              value={time}
              disabled={disabled}
              onChange={(e) => {
                const t = +e.target.value;
                untouched.current = false;
                void render(t);
                select(shotAt(t));
              }}
            />
          </div>
          <output>
            {clock(time)} / {clock(Math.ceil(duration - 1e-6))}
          </output>
        </div>
        <div className="rc-strip" ref={strip}>
          {clips.map((clip, i) => (
            <button
              key={i}
              aria-pressed={active === i}
              aria-label={(hi ? "क्लिप " : "Clip ") + (i + 1)}
              disabled={disabled}
              style={{
                backgroundImage:
                  "linear-gradient(0deg,#0a071ecc,transparent 72%),url(" + clip.thumb + ")",
                flexGrow: clip.duration / duration,
                flexBasis: clamp((clip.duration / beat) * 16, 54, 104),
              }}
              onClick={() => {
                select(i);
                reel.seek(lengthOf(clips, i));
              }}
            >
              <small>{i + 1}</small>
              <span>{clip.duration.toFixed(1)}s</span>
            </button>
          ))}
          <button
            disabled={disabled || reel.transcribing || clips.length >= MAX_CLIPS}
            aria-label={hi ? "क्लिप जोड़ें" : "Add clips"}
            onClick={add}
          >
            <Plus />
          </button>
        </div>
        <div className="rc-time">
          <span>
            {time.toFixed(2)}s / {duration.toFixed(2)}s
          </span>
          <button
            onClick={split}
            disabled={
              disabled ||
              reel.transcribing ||
              clips.length >= MAX_CLIPS ||
              splitAt < 0.2 ||
              clips[active].duration - splitAt < 0.2
            }
          >
            <Scissors />
            {hi ? "यहाँ काटें" : "Split here"}
          </button>
        </div>
      </div>
    </>
  );
}
