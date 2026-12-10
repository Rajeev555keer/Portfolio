import { useEffect, useState } from "react";
import type { Project } from "@/data/projects";
import { ProjectCard } from "./ProjectCard";
import {
  type CarouselApi,
  Carousel,
  CarouselContent,
  CarouselItem,
  CarouselNext,
  CarouselPrevious,
} from "./ui/carousel";

export function ShortsCarousel({
  items,
  onOpen,
}: {
  items: Project[];
  onOpen: (index: number) => void;
}) {
  const [api, setApi] = useState<CarouselApi>();
  const [selected, setSelected] = useState(0);

  useEffect(() => {
    if (!api) return;

    const updateSelected = () => setSelected(api.selectedScrollSnap());
    updateSelected();
    api.on("select", updateSelected).on("reInit", updateSelected);

    return () => {
      api.off("select", updateSelected).off("reInit", updateSelected);
    };
  }, [api]);

  return (
    <Carousel
      id="shorts-carousel"
      aria-labelledby="shorts-title"
      setApi={setApi}
      opts={{
        align: "center",
        containScroll: false,
        loop: items.length > 1,
        duration: 34,
        breakpoints: { "(prefers-reduced-motion: reduce)": { duration: 0 } },
      }}
      className="mt-10 scroll-mt-24"
    >
      <div className="mb-4 flex items-center justify-between gap-4">
        <h3 id="shorts-title" className="text-2xl font-semibold sm:text-3xl">
          Reels &amp; Shorts
        </h3>
        {items.length > 1 && (
          <div className="flex shrink-0 gap-2">
            <CarouselPrevious
              aria-label="Previous short"
              className="glass static size-11 translate-y-0 border-primary/20 text-primary transition-colors hover:border-primary/60 hover:bg-primary/10 hover:text-primary"
            />
            <CarouselNext
              aria-label="Next short"
              className="glass static size-11 translate-y-0 border-primary/20 text-primary transition-colors hover:border-primary/60 hover:bg-primary/10 hover:text-primary"
            />
          </div>
        )}
      </div>
      <div className="overflow-hidden rounded-3xl border border-primary/15 bg-radial-[ellipse_at_top] from-primary/12 via-card/70 to-background shadow-(--shadow-elevated)">
        <CarouselContent className="touch-pan-y touch-pinch-zoom pt-6 pb-4 sm:pt-9 sm:pb-6">
          {items.map((project, index) => (
            <CarouselItem
              key={project.id}
              aria-label={`${index + 1} of ${items.length}: ${project.title}`}
              className="basis-[76%] sm:basis-[42%] lg:basis-[30%]"
            >
              <div
                data-active={index === selected}
                className="h-full rounded-2xl opacity-75 transition-[transform,opacity,box-shadow] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] focus-within:opacity-100 hover:opacity-100 motion-safe:scale-[0.94] motion-safe:translate-y-2 data-[active=true]:opacity-100 data-[active=true]:shadow-[0_0_0_1px_var(--primary),0_12px_30px_-10px_color-mix(in_oklab,var(--primary)_35%,transparent)] motion-safe:data-[active=true]:scale-100 motion-safe:data-[active=true]:translate-y-0"
              >
                <ProjectCard project={project} onOpen={() => onOpen(index)} />
              </div>
            </CarouselItem>
          ))}
        </CarouselContent>
        {items.length > 1 && (
          <div
            role="group"
            aria-label="Choose a short"
            className="flex flex-wrap justify-center px-4 pb-2"
          >
            {items.map((project, index) => (
              <button
                key={project.id}
                type="button"
                aria-label={`Go to slide ${index + 1}: ${project.title}`}
                aria-current={index === selected ? "true" : undefined}
                disabled={!api}
                onClick={() => api?.scrollTo(index)}
                className="group grid h-11 min-w-9 place-items-center px-2"
              >
                <span className="h-1 w-4 rounded-full bg-foreground/25 transition-[width,background-color,box-shadow] duration-300 group-hover:bg-primary/60 group-aria-current:w-7 group-aria-current:bg-primary group-aria-current:shadow-[0_0_10px_var(--primary)]" />
              </button>
            ))}
          </div>
        )}
      </div>
    </Carousel>
  );
}
