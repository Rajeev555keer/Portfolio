import { useEffect, useMemo, useRef, useState } from "react";
import { Check, ChevronRight, Layers3, Pause, Play, Volume2, VolumeX, Zap } from "lucide-react";
import type { Reel } from "@/hooks/useReel";
import { score, mix } from "@/lib/reel/audio";
import { paint } from "@/lib/reel/paint";
import { styles, beatAt, scriptCues } from "@/lib/reel/plan";
import { motionLevels } from "@/lib/reel/motion";
import { sampleFor, templateIds, templates, type TemplateId } from "@/lib/reel/templates";

type Props = { reel: Reel; hi: boolean };

// The shelf uses the same caption renderer as the video. Only the selected
// example needs a decoder, the remaining four just read small local posters.
function Poster({ id }: { id: TemplateId }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const template = templates[id];
  useEffect(() => {
    const image = new Image();
    let active = true;
    const { options } = sampleFor(id, false);
    function draw() {
      const ctx = canvas.current?.getContext("2d");
      if (!ctx || !active || !image.naturalWidth) return;
      paint(
        ctx,
        image,
        beatAt(0, options.style).bar * 0.42,
        6,
        { ...options, title: template.name },
        [],
      );
    }
    image.onload = draw;
    image.src = template.poster;
    void document.fonts.ready.then(draw);
    return () => {
      active = false;
      image.onload = null;
    };
  }, [id, template]);
  return (
    <canvas
      ref={canvas}
      width="216"
      height="384"
      style={{ backgroundImage: "url(" + template.poster + ")" }}
      aria-hidden="true"
    />
  );
}

export function TemplateShelf({ reel, hi }: Props) {
  const editing = !!reel.clips.length;
  const selected = editing ? reel.options.template : reel.choice;
  const active = selected && templates[selected];
  const swatches = active
    ? [active.accent, "#ffe079", "#b7ff70", "#82edff", "#ff9cc9", "#c1a2ff"]
    : [];
  return (
    <section className="rc-shelf">
      <div className="rc-row">
        <h2>
          <Layers3 />
          {hi ? "टेम्पलेट चुनें" : "Choose a template"}
        </h2>
        {editing ? (
          <button
            className="rc-classic"
            aria-pressed={!selected}
            disabled={!selected}
            onClick={() => reel.applyTemplate(undefined)}
          >
            {hi ? "क्लासिक" : "Classic"}
          </button>
        ) : (
          <small>{hi ? "5 स्टाइल" : "5 styles"}</small>
        )}
      </div>
      <div className="rc-templates" role="group" aria-label={hi ? "टेम्पलेट" : "Templates"}>
        {templateIds.map((id) => {
          const item = templates[id];
          return (
            <button
              key={id}
              type="button"
              aria-pressed={selected === id}
              aria-label={item.name}
              onClick={() => {
                if (editing) reel.applyTemplate(id);
                else reel.setChoice(id);
              }}
            >
              <span className="rc-swatch">
                <Poster id={id} />
                {selected === id && (
                  <i>
                    <Check strokeWidth={3.5} />
                  </i>
                )}
              </span>
              <span className="rc-swatch-name">
                {item.name.split(" ").map((word) => (
                  <span key={word}>{word}</span>
                ))}
              </span>
            </button>
          );
        })}
      </div>
      {active && (
        <div className="rc-motion-row">
          <span>{hi ? "मोशन" : "Motion"}</span>
          <div
            className="rc-motion"
            role="group"
            aria-label={hi ? "मोशन की तीव्रता" : "Motion intensity"}
          >
            {motionLevels.map((level) => (
              <button
                key={level}
                type="button"
                aria-pressed={level === reel.level && (!editing || reel.options.motion)}
                onClick={() => reel.changeLevel(level)}
              >
                {level === "max" && <Zap aria-hidden="true" />}
                {level === "clean" ? "Clean" : level === "studio" ? "Studio" : "Max"}
              </button>
            ))}
          </div>
        </div>
      )}
      {editing && active && (
        <>
          <div className="rc-row rc-tints">
            <span>{hi ? "हाइलाइट" : "Highlight"}</span>
            {swatches.map((color, i) => (
              <button
                key={i}
                type="button"
                title={i === 0 ? "Default" : color}
                aria-label={i === 0 ? "Default accent" : "Accent " + color}
                aria-pressed={(reel.options.accent ?? active.accent) === color}
                onClick={() => reel.edit({ accent: i === 0 ? undefined : color })}
                style={{ background: color }}
              >
                {(reel.options.accent ?? active.accent) === color && <Check />}
              </button>
            ))}
          </div>
          <p>
            {hi
              ? "कैप्शन और क्लिप की टाइमिंग वही रहेगी।"
              : "Switching templates keeps your clips, words and timing."}
          </p>
        </>
      )}
    </section>
  );
}

// Reuse a single, muted video and a synthetic score. This preview never asks
// for a microphone, never transcribes, and doesn't put sample text on uploads.
export function TemplatePreview({ reel, hi, onDemo }: Props & { onDemo: () => void }) {
  const id = reel.choice;
  const template = templates[id];
  const demo = useMemo(() => {
    const sample = sampleFor(id, hi);
    const options = { ...sample.options, motionLevel: reel.level, title: templates[id].name };
    const { bar } = beatAt(0, options.style);
    const length = bar * 2;
    const cues = scriptCues(
      sample.cues
        .slice(0, 2)
        .map((c) => c.text)
        .join("\n"),
      [],
      bar,
    ).map((c) => ({
      ...c,
      start: c.start + bar,
      end: c.end + bar,
      words: c.words.map((w) => w + bar),
    }));
    return { options, cues, length };
  }, [id, hi, reel.level]);
  const { style } = demo.options;
  const video = useRef<HTMLVideoElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const poster = useRef<HTMLImageElement>(null);
  const sound = useRef<AudioContext | null>(null);
  const clock = useRef(0);
  const [playing, setPlaying] = useState(false);
  const [audible, setAudible] = useState(false);
  const [audioError, setAudioError] = useState(false);
  const running = playing && !reel.busy;

  useEffect(() => {
    clock.current = window.matchMedia("(prefers-reduced-motion: reduce)").matches
      ? demo.length * 0.2
      : 0;
    if (video.current?.readyState) video.current.currentTime = 0;
  }, [demo]);

  useEffect(() => {
    setPlaying(!window.matchMedia("(prefers-reduced-motion: reduce)").matches);
    const pause = () => {
      if (document.hidden) setPlaying(false);
    };
    document.addEventListener("visibilitychange", pause);
    return () => {
      document.removeEventListener("visibilitychange", pause);
      void sound.current?.close();
      sound.current = null;
    };
  }, []);

  useEffect(() => {
    const media = video.current!,
      still = poster.current!;
    const ctx = canvas.current!.getContext("2d", { alpha: false });
    if (!ctx) return;
    const context = sound.current;
    let node: AudioBufferSourceNode | undefined;
    if (running && audible && context) {
      const track = score(style, demo.length, undefined, 0, demo.options);
      node = context.createBufferSource();
      node.buffer = mix(null, track, { ...demo.options, music: 54 });
      node.loop = true;
      node.connect(context.destination);
      node.start(0, clock.current);
    }
    const start = performance.now() / 1000 - clock.current;
    let request = 0,
      last = -1,
      active = true;
    function draw() {
      if (!ctx || !active) return;
      const t = clock.current;
      if (media.readyState >= 2) paint(ctx, media, t, demo.length, demo.options, demo.cues);
      else if (still.naturalWidth) paint(ctx, still, t, demo.length, demo.options, demo.cues);
    }
    function tick(ms: number) {
      if (!active) return;
      if (ms - last > 1000 / 24) {
        last = ms;
        const now = Math.max(0, ms / 1000 - start) % demo.length;
        if (now < clock.current && media.readyState >= 2) media.currentTime = 0;
        clock.current = now;
        draw();
      }
      request = requestAnimationFrame(tick);
    }
    still.addEventListener("load", draw);
    media.addEventListener("loadeddata", draw);
    void document.fonts.ready.then(draw);
    draw();
    if (running) {
      void media.play().catch(() => {
        /* Continue showing animated captions on the poster. */
      });
      request = requestAnimationFrame(tick);
    }
    return () => {
      active = false;
      cancelAnimationFrame(request);
      media.pause();
      node?.stop();
      node?.disconnect();
      media.removeEventListener("loadeddata", draw);
      still.removeEventListener("load", draw);
    };
  }, [running, audible, style, demo]);

  async function toggleMusic() {
    if (audible) {
      setAudible(false);
      return;
    }
    try {
      const ctx = (sound.current ??= new AudioContext());
      await ctx.resume();
      setPlaying(true);
      setAudible(true);
    } catch {
      setAudioError(true);
    }
  }
  return (
    <div className="rc-cover">
      <img key={template.poster} className="rc-blur" ref={poster} alt="" src={template.poster} />
      <video
        key={template.film}
        ref={video}
        muted
        playsInline
        loop
        preload="metadata"
        aria-hidden="true"
        src={template.film}
      />
      <canvas
        ref={canvas}
        width={432}
        height={768}
        aria-label={template.name + (hi ? " प्रीव्यू" : " preview")}
      />
      <div className="rc-sample-info">
        <div className="rc-sample-name">
          <small>
            {hi ? template.useHi : template.use} <span>{styles[style].bpm} BPM</span>
          </small>
          <strong>{template.name}</strong>
        </div>
        <div className="rc-sample-controls">
          <button
            type="button"
            disabled={!!reel.busy}
            aria-label={
              playing
                ? hi
                  ? "प्रीव्यू रोकें"
                  : "Pause preview"
                : hi
                  ? "प्रीव्यू चलाएँ"
                  : "Play preview"
            }
            onClick={() => setPlaying(!playing)}
          >
            {playing ? <Pause /> : <Play />}
          </button>
          <button
            type="button"
            disabled={!!reel.busy || audioError}
            aria-pressed={audible}
            aria-label={hi ? "म्यूज़िक सुनें" : "Preview music"}
            onClick={toggleMusic}
          >
            {audible ? <Volume2 /> : <VolumeX />}
          </button>
        </div>
        {audioError && <small>{hi ? "म्यूज़िक उपलब्ध नहीं है" : "Audio unavailable"}</small>}
        <button className="rc-demo" disabled={!!reel.busy} onClick={onDemo} aria-label="Try demo">
          {hi ? "डेमो आज़माएँ" : "Try demo"} <ChevronRight />
        </button>
      </div>
    </div>
  );
}
