import type { Project } from "@/data/projects";
import { ProjectCard } from "./ProjectCard";
import {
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
  return (
    <Carousel
      id="shorts-carousel"
      aria-labelledby="shorts-title"
      opts={{
        align: "start",
        breakpoints: { "(prefers-reduced-motion: reduce)": { duration: 0 } },
      }}
      className="mt-10 scroll-mt-24"
    >
      <div className="mb-5 flex items-center justify-between gap-4">
        <h3 id="shorts-title" className="text-2xl font-semibold sm:text-3xl">
          Reels &amp; Shorts
        </h3>
        <div className="flex shrink-0 gap-2">
          <CarouselPrevious
            aria-label="Previous shorts"
            className="static h-11 w-11 translate-y-0"
          />
          <CarouselNext aria-label="Next shorts" className="static h-11 w-11 translate-y-0" />
        </div>
      </div>
      <CarouselContent className="[touch-action:pan-y_pinch-zoom] py-1">
        {items.map((project, index) => (
          <CarouselItem
            key={project.id}
            aria-label={`${index + 1} of ${items.length}: ${project.title}`}
            className="basis-[80%] sm:basis-[43%] lg:basis-[30%]"
          >
            <ProjectCard project={project} onOpen={() => onOpen(index)} />
          </CarouselItem>
        ))}
      </CarouselContent>
    </Carousel>
  );
}
