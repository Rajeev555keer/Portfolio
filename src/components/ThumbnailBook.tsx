import { BookOpen, ChevronLeft, ChevronRight, Maximize2 } from "lucide-react";
import { useId, useState } from "react";
import { TiltCard } from "./TiltCard";
import { HorrorLayerReveal } from "./HorrorLayerReveal";
import type { Project } from "@/data/projects";

export function ThumbnailBook({
  items,
  onOpen,
}: {
  items: Project[];
  onOpen: (index: number) => void;
}) {
  const headingId = useId();
  const [page, setPage] = useState<{
    index: number;
    direction?: "next" | "previous";
  }>({ index: 0 });
  const lastIndex = items.length - 1;
  const index = Math.min(page.index, lastIndex);
  const project = items[index];

  if (!project) return null;

  const turnPage = (step: -1 | 1) => {
    setPage((current) => {
      const currentIndex = Math.min(current.index, lastIndex);
      const nextIndex = Math.max(0, Math.min(currentIndex + step, lastIndex));
      if (nextIndex === currentIndex) return current;
      return { index: nextIndex, direction: step === 1 ? "next" : "previous" };
    });
  };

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
            aria-disabled={index === 0}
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
            aria-disabled={index === lastIndex}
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

      <div className="thumbnail-book-pages relative min-w-0">
        <article
          key={project.id}
          data-turn={page.direction}
          className="thumbnail-book-page rounded-l-sm rounded-r-2xl p-3 pl-5 text-slate-950 sm:p-5 sm:pl-8"
        >
          <TiltCard angle={4} className="rounded-lg">
            <button
              type="button"
              aria-label={`View full-size thumbnail: ${project.title}`}
              onClick={() => onOpen(index)}
              className="group relative block aspect-video w-full overflow-hidden rounded-lg bg-slate-950 focus-visible:outline-teal-800"
            >
              <img src={project.image} alt={project.title} className="size-full object-contain" />
              <span
                className="absolute right-2 bottom-2 grid size-10 place-items-center rounded-full border border-white/20 bg-slate-950/85 text-white transition-colors group-hover:bg-teal-900 sm:right-3 sm:bottom-3"
                aria-hidden="true"
              >
                <Maximize2 className="size-4" />
              </span>
            </button>
          </TiltCard>
          <div className="px-1 pt-3 pb-1 sm:pt-5 sm:pb-2">
            <p className="font-mono text-xs text-teal-800">{project.format}</p>
            <div className="mt-1 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
              <h4 className="text-lg leading-tight font-semibold sm:text-2xl">{project.title}</h4>
              {project.id === "horror-edit" && project.image ? (
                <HorrorLayerReveal image={project.image} />
              ) : null}
            </div>
            <p className="mt-2 max-w-2xl text-sm text-slate-700">{project.description}</p>
          </div>
        </article>
      </div>
    </section>
  );
}
