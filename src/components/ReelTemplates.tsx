import { useEffect, useRef } from "react";
import { Check, Layers3, Zap } from "lucide-react";
import type { Reel } from "@/hooks/useReel";
import { paint } from "@/lib/reel/paint";
import { beatAt } from "@/lib/reel/plan";
import { motionLevels, type MotionLevel } from "@/lib/reel/motion";
import { sampleFor, templateIds, templates, type TemplateId } from "@/lib/reel/templates";

type Props = { reel: Reel; hi: boolean };

// Only an active on-screen preview needs a decoder. Static cards are
// rendered with the same painter as downloaded frames, including the title.
export function ReelArt({
  id,
  playing = false,
  hi = false,
  large = false,
  level = "max",
}: {
  id: TemplateId;
  playing?: boolean;
  hi?: boolean;
  large?: boolean;
  level?: MotionLevel;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const template = templates[id];
  const held = useRef<{ id: TemplateId; time: number } | null>(null);
  useEffect(() => {
    const target = canvas.current!;
    const ctx = target.getContext("2d", { alpha: false });
    if (!ctx) return;
    if (!playing && held.current?.id === id) return;
    const image = new Image();
    const { options, cues } = sampleFor(id, hi);
    const settings = { ...options, motionLevel: level, title: cues[0].text };
    const { bar } = beatAt(0, settings.style);
    const speech = cues.slice(1).map((cue, i) => ({
      ...cue,
      start: bar + (i * bar) / 2,
      end: bar + ((i + 1) * bar) / 2,
      words: cue.words.map((w) => bar + (i * bar) / 2 + ((w - cue.start) * bar) / 4),
    }));
    const movie = playing ? document.createElement("video") : null;
    let active = true,
      frame = 0,
      last = -1;
    const poster = () => {
      if (active && image.naturalWidth && (!movie || movie.readyState < 2))
        paint(ctx, image, bar * 0.42, bar * 2, settings, []);
    };
    image.onload = poster;
    image.src = template.poster;
    void document.fonts.ready.then(poster);
    function tick(ms: number) {
      if (!active || !movie || !ctx) return;
      if (ms - last > 1000 / 25 && movie.readyState >= 2) {
        last = ms;
        if (movie.currentTime >= 2 * bar) movie.currentTime = 0;
        paint(ctx, movie, movie.currentTime, bar * 2, settings, speech);
      }
      frame = requestAnimationFrame(tick);
    }
    let observer: IntersectionObserver | undefined;
    if (movie) {
      movie.muted = true;
      movie.playsInline = true;
      movie.loop = true;
      movie.src = template.film;
      movie.currentTime = held.current?.id === id ? held.current.time : bar * 0.35;
      observer = new IntersectionObserver(([entry]) => {
        if (!active) return;
        cancelAnimationFrame(frame);
        if (!entry.isIntersecting) {
          movie.pause();
          return;
        }
        void movie.play().catch(poster);
        frame = requestAnimationFrame(tick);
      });
      observer.observe(target);
    }
    return () => {
      active = false;
      observer?.disconnect();
      image.onload = null;
      cancelAnimationFrame(frame);
      if (movie) {
        held.current = { id, time: movie.currentTime };
        movie.pause();
        movie.removeAttribute("src");
        movie.load();
      }
    };
  }, [id, hi, playing, level, template]);
  return (
    <canvas
      ref={canvas}
      width={large ? 432 : 216}
      height={large ? 768 : 384}
      style={{ backgroundImage: "url(" + template.poster + ")" }}
      aria-hidden="true"
    />
  );
}

export function MotionPicker({ reel, hi }: Props) {
  const editing = !!reel.clips.length;
  return (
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
          <small>
            {templateIds.length} {hi ? "स्टाइल" : "styles"}
          </small>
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
                <ReelArt id={id} hi={hi} />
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
      {active && <MotionPicker reel={reel} hi={hi} />}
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
