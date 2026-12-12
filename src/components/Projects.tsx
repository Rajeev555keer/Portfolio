import { AnimatePresence, motion } from "motion/react";
import { ArrowRight } from "lucide-react";
import { useMemo, useState } from "react";
import { projects, projectFilters, type Project } from "@/data/projects";
import { MagneticButton } from "./MagneticButton";
import { ProjectCard } from "./ProjectCard";
import { ShowcaseModal } from "./ShowcaseModal";
import { SectionHeading } from "./SectionHeading";
import { ShortsCarousel } from "./ShortsCarousel";
import { ThumbnailBook } from "./ThumbnailBook";
import { cn } from "@/lib/utils";

export function Projects({
  items = projects,
  withFilters = false,
  withPortfolioLink = false,
  withThumbnailBook = false,
  withShortsCarousel = false,
  eyebrow = "Selected work",
  title = "Featured",
  highlight = "Work",
  description = "Explore the edits, reels and thumbnails. Select a project to open it in full.",
}: {
  items?: Project[];
  withFilters?: boolean;
  withPortfolioLink?: boolean;
  withThumbnailBook?: boolean;
  withShortsCarousel?: boolean;
  eyebrow?: string;
  title?: string;
  highlight?: string;
  description?: string;
}) {
  const [filter, setFilter] = useState<string>("All");
  const [selection, setSelection] = useState<{
    index: number;
    gallery?: "thumbnails" | "shorts" | "posters";
  } | null>(null);

  const filtered = useMemo(
    () => (filter === "All" ? items : items.filter((p) => p.category === filter)),
    [filter, items],
  );

  const thumbnails = withThumbnailBook ? filtered.filter((p) => p.category === "Thumbnails") : [];
  const shorts = withShortsCarousel
    ? filtered.filter((p) => p.category === "Reels" && p.vertical && p.video)
    : [];
  const posters = filtered.filter((p) => p.category === "Posters");
  const cards = filtered.filter(
    (p) => p.category !== "Posters" && !thumbnails.includes(p) && !shorts.includes(p),
  );
  const galleries = { all: filtered, thumbnails, shorts, posters };
  const gallery = galleries[selection?.gallery ?? "all"];
  const active = selection ? (gallery[selection.index] ?? null) : null;

  const moveSelection = (step: -1 | 1) => {
    setSelection((current) =>
      current && gallery.length > 0
        ? {
            ...current,
            index: (current.index + step + gallery.length) % gallery.length,
          }
        : null,
    );
  };

  return (
    <section id="projects" className="px-4 py-24" aria-labelledby="projects-title">
      <div className="mx-auto max-w-6xl">
        <div className="flex flex-wrap items-end justify-between gap-6">
          <SectionHeading
            id="projects-title"
            eyebrow={eyebrow}
            title={title}
            highlight={highlight}
            description={description}
          />
          {withPortfolioLink ? (
            <MagneticButton to="/portfolio" variant="outline">
              Full portfolio <ArrowRight className="size-4" />
            </MagneticButton>
          ) : null}
        </div>

        {withFilters ? (
          <div role="tablist" aria-label="Filter projects" className="mt-10 flex flex-wrap gap-2">
            {projectFilters.map((f) => (
              <button
                key={f}
                type="button"
                role="tab"
                aria-selected={filter === f}
                onClick={() => {
                  setFilter(f);
                  setSelection(null);
                }}
                className={cn(
                  "relative isolate min-h-10 rounded-full px-4 text-sm font-medium transition-colors duration-300",
                  filter === f
                    ? "text-primary-foreground"
                    : "glass text-muted-foreground hover:text-primary",
                )}
              >
                {filter === f && (
                  <motion.span
                    aria-hidden="true"
                    layoutId="portfolio-filter"
                    className="absolute inset-0 -z-10 rounded-full bg-primary"
                    transition={{ type: "spring", stiffness: 430, damping: 34 }}
                  />
                )}
                {f}
                <span className="ml-1.5 opacity-80">
                  {f === "All" ? items.length : items.filter((p) => p.category === f).length}
                </span>
              </button>
            ))}
          </div>
        ) : null}

        {/* Landscape cards take half a row, portrait reels a third (half on phones). */}
        <motion.div
          layout
          className={cn(cards.length > 0 && "mt-10 grid grid-cols-2 gap-4 sm:gap-6 md:grid-cols-6")}
        >
          <AnimatePresence mode="popLayout">
            {cards.map((p, i) => (
              <motion.div
                key={p.id}
                layout
                className={p.vertical ? "col-span-1 md:col-span-2" : "col-span-2 md:col-span-3"}
                initial={{ opacity: 0, y: 24 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, margin: "0px 0px 60px" }}
                exit={{ opacity: 0, scale: 0.96 }}
                transition={{
                  duration: 0.45,
                  delay: (i % 3) * 0.06,
                  ease: [0.22, 1, 0.36, 1],
                }}
              >
                <ProjectCard
                  project={p}
                  onOpen={() => setSelection({ index: filtered.indexOf(p) })}
                />
              </motion.div>
            ))}
          </AnimatePresence>
        </motion.div>
        {shorts.length > 0 ? (
          <div inert={selection !== null}>
            <ShortsCarousel
              items={shorts}
              onOpen={(index) => setSelection({ index, gallery: "shorts" })}
            />
          </div>
        ) : null}
        {thumbnails.length > 0 ? (
          <ThumbnailBook
            items={thumbnails}
            onOpen={(index) => setSelection({ index, gallery: "thumbnails" })}
          />
        ) : null}
        {posters.length > 0 ? (
          <section id="posters" aria-labelledby="posters-title" className="mt-12 scroll-mt-24">
            <div className="mb-6 flex items-center gap-5">
              <h3 id="posters-title" className="text-2xl font-semibold sm:text-3xl">
                Posters
              </h3>
              <span
                aria-hidden="true"
                className="h-px flex-1 bg-gradient-to-r from-primary/45 to-transparent"
              />
            </div>
            <div className="grid grid-cols-1 gap-5 min-[480px]:grid-cols-2 xl:grid-cols-4">
              {posters.map((poster, index) => (
                <ProjectCard
                  key={poster.id}
                  project={poster}
                  onOpen={() => setSelection({ index, gallery: "posters" })}
                />
              ))}
            </div>
          </section>
        ) : null}
      </div>

      <ShowcaseModal
        project={active}
        onClose={() => setSelection(null)}
        onPrev={() => moveSelection(-1)}
        onNext={() => moveSelection(1)}
      />
    </section>
  );
}
