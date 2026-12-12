import { useEffect, useRef, useState } from "react";
import { useInView, useReducedMotion } from "motion/react";
import {
  AudioLines,
  Clapperboard,
  Film,
  Maximize,
  Pause,
  Play,
  Volume2,
  VolumeX,
} from "lucide-react";
import theAlarm from "@/assets/video-the-alarm.mp4";
import poster from "@/assets/poster-video-the-alarm.jpg";
import frames from "@/assets/alarm-timeline.jpg";

// RMS amplitude of The Alarm, binned into 142 equal segments.
// prettier-ignore
const levels = [2,12,16,15,16,15,16,16,15,15,16,16,17,17,18,20,18,15,13,2,2,2,2,2,2,2,2,2,2,6,4,3,8,9,9,11,11,12,13,12,12,16,15,17,18,19,19,19,19,18,19,20,20,19,6,5,7,8,8,7,7,9,4,4,5,4,4,5,8,7,8,9,8,8,4,5,6,6,5,8,9,9,8,8,9,6,6,9,8,8,7,8,7,8,8,7,8,2,2,2,2,2,4,8,8,7,8,8,5,2,2,2,2,2,8,7,9,8,7,8,2,2,2,2,2,2,9,8,7,8,8,6,2,2,2,2,2,2,2,2,2,2];
const waveform = levels
  .map((h, i) => `M${i * 3 + 1} ${12 - h / 2}v${h}`)
  .join(" ");

function stamp(s: number) {
  return [Math.floor(s / 60), Math.floor(s) % 60, Math.floor((s % 1) * 30)]
    .map((n) => String(n).padStart(2, "0"))
    .join(":");
}

export function EditingLab() {
  const player = useRef<HTMLVideoElement>(null);
  const reduced = useReducedMotion();
  const inView = useInView(player, { amount: 0.15 });
  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(true);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [failed, setFailed] = useState(false);
  const pausedManually = useRef(false);

  // A cached video may have loaded its metadata before React attached listeners.
  useEffect(() => {
    const video = player.current!;
    const readDuration = () => {
      setDuration(Number.isFinite(video.duration) ? video.duration : 0);
      setFailed(Boolean(video.error));
    };
    readDuration();
    video.addEventListener("durationchange", readDuration);
    return () => video.removeEventListener("durationchange", readDuration);
  }, []);

  // Don't keep decoding a hidden clip, or resume a clip the visitor paused.
  useEffect(() => {
    const video = player.current!;
    function sync() {
      if (document.hidden || !inView || reduced) video.pause();
      else if (!pausedManually.current && video.muted)
        video.play().catch(() => {});
    }
    sync();
    document.addEventListener("visibilitychange", sync);
    return () => document.removeEventListener("visibilitychange", sync);
  }, [inView, reduced]);

  function togglePlayback() {
    const video = player.current!;
    pausedManually.current = !video.paused;
    if (video.paused) {
      if (failed) {
        setFailed(false);
        video.load();
      }
      video.play().catch(() => {});
    } else video.pause();
  }

  async function expand() {
    const video = player.current! as HTMLVideoElement & {
      webkitEnterFullscreen?: () => void;
    };
    try {
      if (document.fullscreenEnabled && video.requestFullscreen)
        await video.requestFullscreen();
      else if (video.webkitEnterFullscreen) video.webkitEnterFullscreen();
      else video.controls = true;
    } catch {
      video.controls = true;
    }
  }

  return (
    <div className="studio-stage">
      <section className="studio-console" aria-label="The Alarm video editor">
        <div className="studio-chrome">
          <div aria-hidden="true" className="flex gap-1.5">
            <i />
            <i />
            <i />
          </div>
          <span className="inline-flex items-center gap-2">
            <Clapperboard size={15} />
            The Alarm
          </span>
          <button type="button" aria-label="Full screen" onClick={expand}>
            <Maximize size={16} />
          </button>
        </div>
        <div className="studio-monitor">
          <video
            ref={player}
            poster={poster}
            src={theAlarm}
            muted={muted}
            loop
            playsInline
            preload="metadata"
            aria-label="The Alarm, a cinematic teaser edited by Rajeev Keer"
            onTimeUpdate={(e) => setTime(e.currentTarget.currentTime)}
            onPlay={() => setPlaying(true)}
            onVolumeChange={(e) => setMuted(e.currentTarget.muted)}
            onPause={() => setPlaying(false)}
            onError={() => setFailed(true)}
          />
          {!playing && (
            <button
              type="button"
              onClick={togglePlayback}
              aria-label={failed ? "Retry video" : "Play The Alarm"}
            >
              <Play fill="currentColor" size={19} />
              {failed && "Retry"}
            </button>
          )}
        </div>
        <div className="studio-controls">
          <button
            onClick={togglePlayback}
            type="button"
            aria-label={playing ? "Pause preview" : "Play preview"}
          >
            {playing ? (
              <Pause size={16} fill="currentColor" />
            ) : (
              <Play size={16} fill="currentColor" />
            )}
          </button>
          <span>
            {stamp(time)}{" "}
            <span className="text-muted-foreground">
              / {stamp(duration || 12.285)}
            </span>
          </span>
          <button
            type="button"
            className="ml-auto"
            aria-label={muted ? "Unmute preview" : "Mute preview"}
            onClick={() => {
              player.current!.muted = !muted;
              setMuted(!muted);
            }}
          >
            {muted ? <VolumeX size={18} /> : <Volume2 size={18} />}
          </button>
        </div>
        <div className="studio-tracks">
          <div aria-hidden="true" className="studio-channels">
            <Film size={15} />
            <AudioLines size={16} />
          </div>
          <div className="studio-sequence">
            <img src={frames} alt="" width="1344" height="64" />
            <svg
              aria-hidden="true"
              viewBox="0 0 426 24"
              preserveAspectRatio="none"
            >
              <path
                d={waveform}
                stroke="currentColor"
                strokeWidth="1.7"
                strokeLinecap="round"
              />
            </svg>
            <span
              className="studio-playhead"
              style={{ left: `${duration ? (time / duration) * 100 : 0}%` }}
            />
            <input
              type="range"
              aria-label="Seek in The Alarm"
              min={0}
              max={duration || 1}
              step={0.01}
              disabled={!duration}
              value={time}
              aria-valuetext={`${time.toFixed(1)} seconds`}
              onChange={(e) => {
                const next = e.currentTarget.valueAsNumber;
                player.current!.currentTime = next;
                setTime(next);
              }}
            />
          </div>
        </div>
      </section>
      <div aria-hidden="true" className="studio-key key-pr">
        Pr
      </div>
      <div aria-hidden="true" className="studio-key key-ae">
        Ae
      </div>
    </div>
  );
}
