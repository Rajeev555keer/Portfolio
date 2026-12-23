import { useCallback, useEffect, useRef, useState } from "react";
import { Pause, Play, RotateCcw } from "lucide-react";
import { usePreferences } from "@/lib/app-preferences";
import { clamp, clock, type Cue, type Options } from "@/lib/reel/plan";
import { paint } from "@/lib/reel/paint";
import type { Clip } from "@/lib/reel/media";

type Props = {
  clip: Clip;
  options: Options;
  cues: Cue[];
  soundtrack: () => AudioBuffer;
  disabled: boolean;
};

export function ReelPreview({ clip, options, cues, soundtrack, disabled }: Props) {
  const hi = usePreferences().language === "hi";
  const canvas = useRef<HTMLCanvasElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const audio = useRef<AudioContext | null>(null);
  const playing = useRef<AudioBufferSourceNode | null>(null);
  const animation = useRef(0);
  const [time, setTime] = useState(0);
  const [loaded, setLoaded] = useState(false);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState(false);
  const stop = useCallback(() => {
    cancelAnimationFrame(animation.current);
    video.current?.pause();
    if (playing.current) {
      playing.current.disconnect();
      if (playing.current.context.state === "running") {
        try {
          playing.current.stop();
        } catch {
          /* Play can be cancelled before audio starts. */
        }
      }
    }
    playing.current = null;
    setRunning(false);
  }, []);

  const draw = useCallback(
    (time: number) => {
      const ctx = canvas.current?.getContext("2d", { alpha: false });
      const media = video.current;
      if (!media || !ctx || media.readyState < 2) return;
      paint(ctx, media, time, clip.duration, options, cues);
    },
    [clip, cues, options],
  );

  useEffect(() => {
    const media = video.current!;
    const url = URL.createObjectURL(clip.file);
    setTime(0);
    setLoaded(false);
    setError(false);
    media.src = url;
    const hide = () => {
      if (document.hidden) stop();
    };
    document.addEventListener("visibilitychange", hide);
    return () => {
      stop();
      document.removeEventListener("visibilitychange", hide);
      media.removeAttribute("src");
      media.load();
      URL.revokeObjectURL(url);
      void audio.current?.close();
      audio.current = null;
    };
  }, [clip, stop]);

  useEffect(() => {
    stop();
    draw(clamp((video.current?.currentTime ?? 0) - clip.start, 0, clip.duration));
  }, [disabled, draw, clip, stop]);

  function seek(t: number) {
    stop();
    setTime(t);
    const media = video.current!;
    media.currentTime = clip.start + Math.min(t, clip.duration - 0.01);
  }

  async function play() {
    const media = video.current!;
    const ctx = (audio.current ??= new AudioContext());
    const position = time >= clip.duration - 0.025 ? 0 : time;
    const buffer = soundtrack();
    const node = ctx.createBufferSource();
    node.buffer = buffer;
    node.connect(ctx.destination);
    playing.current = node;
    setRunning(true);
    try {
      if (Math.abs(media.currentTime - clip.start - position) > 0.02)
        media.currentTime = clip.start + position;
      await Promise.all([ctx.resume(), media.play()]);
      if (playing.current !== node) return;
      const offset = clamp(media.currentTime - clip.start, 0, clip.duration);
      node.start(0, offset);
      const tick = () => {
        if (playing.current !== node) return;
        const t = clamp(media.currentTime - clip.start, 0, clip.duration);
        draw(t);
        setTime(t);
        if (t >= clip.duration || media.ended) {
          stop();
          setTime(clip.duration);
          return;
        }
        animation.current = requestAnimationFrame(tick);
      };
      tick();
    } catch {
      if (playing.current === node) {
        stop();
        setError(true);
      }
    }
  }

  return (
    <div className="rc-monitor">
      <video
        ref={video}
        playsInline
        muted
        preload="auto"
        aria-hidden="true"
        onLoadedMetadata={(e) => {
          e.currentTarget.currentTime = clip.start;
        }}
        onLoadedData={() => {
          setLoaded(true);
          draw(0);
        }}
        onSeeked={(e) => draw(Math.max(0, e.currentTarget.currentTime - clip.start))}
        onError={(e) => {
          if (e.currentTarget.hasAttribute("src")) setError(true);
        }}
      />
      <canvas
        ref={canvas}
        width={540}
        height={960}
        aria-label={hi ? "रील का प्रीव्यू" : "Reel preview"}
      />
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
          disabled={!loaded || disabled || error}
        >
          {running ? <Pause /> : time >= clip.duration ? <RotateCcw /> : <Play />}
        </button>
        <input
          aria-label={hi ? "समय" : "Playhead"}
          type="range"
          min={0}
          max={clip.duration}
          value={time}
          disabled={!loaded || disabled}
          step="0.01"
          onChange={(e) => seek(+e.target.value)}
        />
        <output>
          {clock(time)} / {clock(clip.duration)}
        </output>
      </div>
    </div>
  );
}
