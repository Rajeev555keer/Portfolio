import { BookOpen, ChevronLeft, ChevronRight, Maximize2 } from "lucide-react";
import { useReducedMotion } from "motion/react";
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import type { CSSProperties, ReactNode } from "react";
import type { Project } from "@/data/projects";

const pageClass =
  "thumbnail-book-page rounded-l-sm rounded-r-2xl p-3 pl-5 text-slate-950 sm:p-5 sm:pl-8";
const stripCount = 24;
const turnDuration = 760;

type BookPosition = {
  index: number;
  requested: number;
  turningTo: number | null;
};

export function ThumbnailBook({
  items,
  onOpen,
}: {
  items: Project[];
  onOpen: (index: number) => void;
}) {
  const headingId = useId();
  const reducedMotion = useReducedMotion();
  const [page, setPage] = useState<BookPosition>({ index: 0, requested: 0, turningTo: null });
  const lastIndex = items.length - 1;
  const index = Math.min(page.index, lastIndex);
  const project = items[index];
  const destination = page.turningTo === null ? undefined : items[page.turningTo];
  const forward = page.turningTo !== null && page.turningTo > index;
  const sheet = destination && (forward ? project : destination);
  const underneath = (forward && destination) || project;
  const previousImage = items[index - 1]?.image;
  const nextImage = items[index + 1]?.image;

  useEffect(() => {
    for (const source of [previousImage, nextImage]) {
      if (source) new Image().src = source;
    }
  }, [previousImage, nextImage]);

  const turnPage = (step: -1 | 1) => {
    setPage((current) => {
      const requested = Math.max(0, Math.min(current.requested + step, lastIndex));
      if (requested === current.requested) return current;
      if (reducedMotion) return { index: requested, requested, turningTo: null };
      return { ...current, requested, turningTo: current.turningTo ?? requested };
    });
  };

  const finishTurn = useCallback(() => {
    setPage(({ index, requested, turningTo }) => {
      const turnedTo = turningTo ?? index;
      const remaining = Math.sign(requested - turnedTo);
      return { index: turnedTo, requested, turningTo: remaining ? turnedTo + remaining : null };
    });
  }, []);

  if (!project || !underneath) return null;

  return (
    <section
      id="thumbnail-book"
      aria-labelledby={headingId}
      className="thumbnail-book mt-10 grid gap-5 rounded-3xl border border-primary/20 p-4 pb-6 sm:gap-6 sm:p-6 sm:pb-8 lg:grid-cols-[minmax(12rem,1fr)_3fr] lg:gap-8"
    >
      <header className="flex flex-wrap items-center justify-between gap-4 sm:px-2 lg:flex-col lg:items-start lg:justify-center lg:gap-7 lg:px-3">
        <div>
          <BookOpen aria-hidden="true" className="mb-3 hidden size-7 text-primary lg:block" />
          <h3
            id={headingId}
            className="text-xl leading-tight font-semibold sm:text-2xl lg:text-4xl"
          >
            Thumbnail Portfolio
          </h3>
        </div>
        <div
          role="group"
          aria-label="Turn thumbnail pages"
          className="flex items-center gap-2"
          onKeyDown={(event) => {
            if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
              event.preventDefault();
              turnPage(event.key === "ArrowLeft" ? -1 : 1);
            }
          }}
        >
          <button
            type="button"
            aria-label="Previous page"
            aria-disabled={page.requested <= 0}
            onClick={() => turnPage(-1)}
            className="glass grid size-11 shrink-0 place-items-center rounded-full transition-colors hover:border-primary/50 hover:text-primary aria-disabled:opacity-40 aria-disabled:hover:border-border aria-disabled:hover:text-foreground"
          >
            <ChevronLeft aria-hidden="true" className="size-5" />
          </button>
          <span
            aria-hidden="true"
            className="px-1 font-mono text-sm whitespace-nowrap text-muted-foreground tabular-nums"
          >
            {index + 1} / {items.length}
          </span>
          <button
            type="button"
            aria-label="Next page"
            aria-disabled={page.requested >= lastIndex}
            onClick={() => turnPage(1)}
            className="glass grid size-11 shrink-0 place-items-center rounded-full transition-colors hover:border-primary/50 hover:text-primary aria-disabled:opacity-40 aria-disabled:hover:border-border aria-disabled:hover:text-foreground"
          >
            <ChevronRight aria-hidden="true" className="size-5" />
          </button>
          <span role="status" className="sr-only">
            Page {index + 1} of {items.length}, {project.title}
          </span>
        </div>
      </header>

      <div className="thumbnail-book-pages relative grid min-w-0">
        <article className={pageClass} inert={Boolean(sheet)}>
          <ThumbnailPage project={underneath} onOpen={() => onOpen(index)} />
        </article>
        {sheet ? (
          <PaperTurn
            key={`${index}-${page.turningTo}`}
            project={sheet}
            forward={forward}
            onEnd={finishTurn}
          />
        ) : null}
      </div>
    </section>
  );
}

function ThumbnailPage({ project, onOpen }: { project: Project; onOpen?: () => void }) {
  const frameClass =
    "group relative block aspect-video w-full overflow-hidden rounded-lg bg-slate-950 focus-visible:outline-teal-800";
  const artwork = (
    <>
      <img
        src={project.image}
        alt={onOpen ? project.title : ""}
        className="size-full object-contain"
      />
      <span
        className="absolute right-2 bottom-2 grid size-10 place-items-center rounded-full border border-white/20 bg-slate-950/85 text-white transition-colors group-hover:bg-teal-900 sm:right-3 sm:bottom-3"
        aria-hidden="true"
      >
        <Maximize2 className="size-4" />
      </span>
    </>
  );

  return (
    <>
      {onOpen ? (
        <button
          type="button"
          aria-label={`View full-size thumbnail: ${project.title}`}
          onClick={onOpen}
          className={frameClass}
        >
          {artwork}
        </button>
      ) : (
        <div className={frameClass}>{artwork}</div>
      )}
      <div className="px-1 pt-3 pb-1 sm:pt-5 sm:pb-2">
        <p className="font-mono text-xs text-teal-800">{project.format}</p>
        <h4 className="mt-1 text-lg leading-tight font-semibold sm:text-2xl">{project.title}</h4>
        <p className="mt-2 max-w-2xl text-sm text-slate-700">{project.description}</p>
      </div>
    </>
  );
}

function PaperTurn({
  project,
  forward,
  onEnd,
}: {
  project: Project;
  forward: boolean;
  onEnd: () => void;
}) {
  const strips = useRef<(HTMLDivElement | null)[]>([]);
  const shadow = useRef<HTMLDivElement>(null);
  const scene = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    let start: number | undefined;
    let frame: number;

    const paint = (progress: number) => {
      const foldStart = 1.02 - progress * 1.47;
      const foldWidth = 0.43;
      const bendAt = (position: number) =>
        Math.max(0, Math.min(1, (position - foldStart) / foldWidth));
      const shadeAt = (bend: number) => (Math.sin(bend * Math.PI) * 0.36).toFixed(3);
      let previousAngle = 0;
      let shadeLeft = shadeAt(bendAt(0));

      // Each strip bends relative to its neighbor so the sheet stays connected at the fold.
      for (const [index, strip] of strips.current.entries()) {
        const angle = bendAt((index + 0.5) / stripCount) * 178;
        const shadeRight = shadeAt(bendAt((index + 1) / stripCount));
        if (strip) {
          strip.style.transform = `rotateY(${(previousAngle - angle).toFixed(3)}deg)`;
          strip.style.setProperty("--shade-left", shadeLeft);
          strip.style.setProperty("--shade-right", shadeRight);
        }
        previousAngle = angle;
        shadeLeft = shadeRight;
      }

      const lift = Math.sin(progress * Math.PI);
      scene.current?.style.setProperty("--paper-skew", `${-1.8 * lift}deg`);
      shadow.current?.style.setProperty("--shadow-position", `${(foldStart + 0.07) * 100}%`);
      shadow.current?.style.setProperty("opacity", `${0.85 * lift}`);
    };

    const animate = (time: number) => {
      start ??= time;
      const elapsed = Math.min(1, (time - start) / turnDuration);
      const progress = elapsed * elapsed * (3 - 2 * elapsed);
      paint(forward ? progress : 1 - progress);
      if (elapsed < 1) frame = requestAnimationFrame(animate);
      else onEnd();
    };

    paint(forward ? 0 : 1);
    frame = requestAnimationFrame(animate);
    return () => cancelAnimationFrame(frame);
  }, [forward, onEnd]);

  const sheet = Array.from({ length: stripCount }, (_, index) => index).reduceRight<ReactNode>(
    (next, index) => (
      <div
        className="thumbnail-paper-strip"
        style={{ "--strip-offset": `${-100 * index}%` } as CSSProperties}
        ref={(strip) => {
          strips.current[index] = strip;
        }}
      >
        <div className="thumbnail-paper-front">
          <div className={pageClass}>
            <ThumbnailPage project={project} />
          </div>
        </div>
        <div className="thumbnail-paper-back" />
        {next}
      </div>
    ),
    null,
  );

  return (
    <div className="thumbnail-paper-turn" aria-hidden="true">
      <div className={`${pageClass} invisible`}>
        <ThumbnailPage project={project} />
      </div>
      <div ref={shadow} className="thumbnail-paper-shadow" />
      <div
        ref={scene}
        className="thumbnail-paper-scene"
        style={{ "--paper-strips": stripCount } as CSSProperties}
      >
        {sheet}
      </div>
    </div>
  );
}
