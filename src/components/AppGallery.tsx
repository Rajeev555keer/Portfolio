import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { ArrowRight, Play } from "lucide-react";
import { motion } from "motion/react";
import { projects, projectFilters, type Project, type ProjectCategory } from "@/data/projects";
import { ShowcaseModal } from "./ShowcaseModal";
import { ShortsCarousel } from "./ShortsCarousel";
import { ThumbnailBook } from "./ThumbnailBook";

const picks = projects.filter((p) => p.featured);
const categories = projectFilters.filter((c) => c !== "All");

function Cover({ item, eager }: { item: Project; eager?: boolean }) {
  const [loading, setLoading] = useState(true);
  return (
    <>
      <span
        className="app-cover"
        data-loading={!!item.image && loading}
        data-category={item.category}
      >
        <img
          alt=""
          onLoad={() => setLoading(false)}
          onError={() => setLoading(false)}
          src={item.image}
          loading={eager ? "eager" : "lazy"}
        />
        {item.video && (
          <span>
            <Play size={12} fill="currentColor" />
          </span>
        )}
      </span>
      <span className="line-clamp-2 text-sm font-semibold leading-snug">{item.title}</span>
    </>
  );
}

export function FeaturedPortfolio() {
  return (
    <section>
      <div className="store-heading">
        <h2>Featured Portfolio</h2>
        <Link
          to="/portfolio"
          className="inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-primary"
        >
          See all <ArrowRight size={15} />
        </Link>
      </div>
      <div className="store-row">
        {picks.map((item) => (
          <Link
            key={item.id}
            to="/work/$projectId"
            params={{ projectId: item.id }}
            className="app-tile"
          >
            <Cover item={item} />
          </Link>
        ))}
      </div>
    </section>
  );
}

export function AppPortfolio() {
  const [category, setCategory] = useState<ProjectCategory>("Videos");
  const [index, setIndex] = useState<number | null>(null);
  const items = projects.filter((p) => p.category === category);
  const move = (step: number) =>
    setIndex((i) => (i === null ? null : (i + items.length + step) % items.length));

  return (
    <section className="app-page app-gallery">
      <h1>Portfolio</h1>
      <div className="app-options" role="group" aria-label="Filter projects">
        {categories.map((label) => (
          <button
            key={label}
            type="button"
            aria-pressed={label === category}
            onClick={() => {
              setCategory(label);
              setIndex(null);
            }}
          >
            {label === category && (
              <motion.span
                className="app-choice"
                layoutId="app-category"
                transition={{ type: "spring", stiffness: 410, damping: 34 }}
              />
            )}
            {label}
          </button>
        ))}
      </div>
      <div key={category} inert={index !== null} className="app-category">
        {category === "Reels" ? (
          <ShortsCarousel items={items} onOpen={setIndex} />
        ) : category === "Thumbnails" ? (
          <ThumbnailBook items={items} onOpen={setIndex} />
        ) : (
          <div className="grid grid-cols-2 gap-x-3 gap-y-4 sm:grid-cols-3">
            {items.map((item, i) => (
              <button type="button" className="app-tile" key={item.id} onClick={() => setIndex(i)}>
                <Cover item={item} />
              </button>
            ))}
          </div>
        )}
      </div>
      <ShowcaseModal
        project={index === null ? null : items[index]}
        onClose={() => setIndex(null)}
        onPrev={() => move(-1)}
        onNext={() => move(1)}
      />
    </section>
  );
}
