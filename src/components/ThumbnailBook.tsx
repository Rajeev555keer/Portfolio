import { BookOpen, ChevronLeft, ChevronRight, Maximize2 } from "lucide-react";
import { useReducedMotion } from "motion/react";
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import type { Project } from "@/data/projects";

const pageClass =
  "thumbnail-book-page rounded-l-sm rounded-r-2xl p-3 pl-5 text-slate-950 sm:p-5 sm:pl-8";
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
  const id = useId();
  const windowRef = useRef<HTMLDivElement>(null);
  const pageRef = useRef<HTMLDivElement>(null);
  const foldRef = useRef<SVGSVGElement>(null);

  useLayoutEffect(() => {
    const window = windowRef.current;
    const page = pageRef.current;
    const fold = foldRef.current;
    if (!window || !page || !fold) return;

    const aspect = window.offsetWidth / Math.max(1, window.offsetHeight);
    const positions = Array.from({ length: 33 }, (_, index) => {
      const time = index / 32;
      const eased = time * time * (3 - 2 * time);
      const progress = forward ? eased : 1 - eased;
      const lift = Math.sin(progress * Math.PI);
      const top = 1 - progress + 0.14 * lift;
      const bottom = 1 - progress - 0.27 * lift;
      const offset = (top - 1) * 100;
      const angle = Math.atan((bottom - top) * aspect);

      // The page stays aligned while its moving window reveals the sheet beneath it.
      return {
        mask: { transform: `translateX(${offset}%) skewX(${angle}rad)` },
        page: { transform: `skewX(${-angle}rad) translateX(${-offset}%)` },
        fold: {
          transform: `translateX(${top * 100}%) skewX(${angle}rad) scaleX(${lift})`,
          opacity: Math.min(1, lift * 12),
        },
      };
    });

    const timing = { duration: turnDuration, fill: "both" } as const;
    const pageTurn = window.animate(
      positions.map((position) => position.mask),
      timing,
    );
    const artwork = page.animate(
      positions.map((position) => position.page),
      timing,
    );
    const curl = fold.animate(
      positions.map((position) => position.fold),
      timing,
    );
    pageTurn.onfinish = onEnd;

    return () => {
      pageTurn.onfinish = null;
      pageTurn.cancel();
      artwork.cancel();
      curl.cancel();
    };
  }, [forward, onEnd]);

  return (
    <div className="thumbnail-paper-turn" aria-hidden="true">
      <div ref={windowRef} className="thumbnail-paper-window">
        <div ref={pageRef} className={pageClass}>
          <ThumbnailPage project={project} />
        </div>
      </div>
      <svg
        ref={foldRef}
        className="thumbnail-paper-fold"
        viewBox="0 0 1 1"
        preserveAspectRatio="none"
        focusable="false"
      >
        <defs>
          <linearGradient
            id={`${id}-paper`}
            gradientUnits="userSpaceOnUse"
            x1="0"
            x2="-0.19"
            y1="0"
            y2="0"
          >
            <stop stopColor="#adbcad" />
            <stop offset="0.20" stopColor="#dce7da" />
            <stop offset="0.56" stopColor="#f8faf1" />
            <stop offset="0.80" stopColor="#ecf2e8" />
            <stop offset="1" stopColor="#b6c6b7" />
          </linearGradient>
          <linearGradient
            id={`${id}-shadow`}
            gradientUnits="userSpaceOnUse"
            x1="0"
            x2="0.25"
            y1="0"
            y2="0"
          >
            <stop stopColor="#152720" stopOpacity="0.39" />
            <stop offset="0.36" stopColor="#152720" stopOpacity="0.13" />
            <stop offset="1" stopColor="#152720" stopOpacity="0" />
          </linearGradient>
        </defs>
        <path d="M 0 0 H .25 V 1 H 0 Z" fill={`url(#${id}-shadow)`} />
        <path
          d="M 0 0 V 1 Q -.079 1.055 -.19 .92 C -.128 .67 -.228 .23 -.137 .035 Q -.068 -.036 0 0 Z"
          fill={`url(#${id}-paper)`}
        />
      </svg>
    </div>
  );
}
