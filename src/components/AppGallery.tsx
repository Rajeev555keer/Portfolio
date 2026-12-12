import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { ArrowRight, ChevronRight, Mail, Play } from "lucide-react";
import { motion } from "motion/react";
import profile from "@/assets/profile.png";
import { site } from "@/data/site";
import { projects, projectFilters, type Project, type ProjectCategory } from "@/data/projects";
import { ThemeButton } from "./AppSettings";
import { EditingLab } from "./EditingLab";
import { ShowcaseModal } from "./ShowcaseModal";
import { ShortsCarousel } from "./ShortsCarousel";
import { ThumbnailBook } from "./ThumbnailBook";

const picks = projects.filter((p) => p.featured && p.id !== "the-alarm");
const categories = projectFilters.filter((c) => c !== "All");

function Cover({ item, eager }: { item: Project; eager?: boolean }) {
  return (
    <>
      <span className="app-cover" data-category={item.category}>
        <img alt="" src={item.image} loading={eager ? "eager" : "lazy"} />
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

export function AppHome() {
  return (
    <section className="app-page app-home">
      <div className="app-identity flex items-center justify-between gap-2">
        <Link
          to="/about"
          className="flex min-w-0 items-center gap-3"
          aria-label="About Rajeev Keer"
        >
          <div className="relative shrink-0">
            <img src={profile} width={48} height={48} alt="" className="studio-portrait" />
            <span className="absolute right-0 bottom-0 size-3 rounded-full border-2 border-white bg-emerald-500" />
          </div>
          <div className="min-w-0">
            <h1 className="flex items-center gap-1">
              {site.name} <ChevronRight size={16} className="text-muted-foreground" />
            </h1>
            <p className="text-xs text-muted-foreground">{site.role}</p>
          </div>
        </Link>
        <div className="flex shrink-0 items-center gap-1.5">
          <ThemeButton />
          <Link
            to="/contact"
            aria-label="Contact Rajeev"
            className="glass grid size-11 shrink-0 place-items-center rounded-full text-primary"
          >
            <Mail size={19} />
          </Link>
        </div>
      </div>
      <EditingLab />
      <div className="flex items-center justify-between gap-2">
        <h2>Featured work</h2>
        <Link
          to="/portfolio"
          className="inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-primary"
        >
          See all <ArrowRight size={15} />
        </Link>
      </div>
      <div className="app-picks">
        {picks.map((item, i) => (
          <Link
            key={item.id}
            to="/work/$projectId"
            params={{ projectId: item.id }}
            className="app-tile"
          >
            <Cover item={item} eager={i < 2} />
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
