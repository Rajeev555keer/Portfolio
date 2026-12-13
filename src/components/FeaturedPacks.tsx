import { useEffect, useRef, useState } from "react";
import { ArrowUpRight, Pause, Play, Film } from "lucide-react";
import { useReducedMotion } from "motion/react";
import { software, type Pack } from "@/lib/store";
import { PackArt } from "./PackArt";
import { LookFrame } from "./ColorPresets";

export function FeaturedPacks({
  open,
  busy,
  featured,
}: {
  open: (pack: Pack, source: HTMLElement) => void;
  busy: boolean;
  featured: Pack[];
}) {
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [visible, setVisible] = useState(true);
  const ref = useRef<HTMLElement>(null);
  const touch = useRef<{ x: number; y: number } | null>(null);
  const reduced = useReducedMotion();
  const pack = featured[index % featured.length];

  useEffect(() => {
    if (!ref.current || !("IntersectionObserver" in window)) return;
    const observer = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting));
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    if (reduced || busy || paused || !visible) return;
    const timer = window.setInterval(() => {
      if (!document.hidden) setIndex((prev) => (prev + 1) % featured.length);
    }, 6500);
    return () => window.clearInterval(timer);
  }, [paused, busy, reduced, visible, featured.length]);

  function select(next: number) {
    setPaused(true);
    setIndex((next + featured.length) % featured.length);
  }

  return (
    <section
      ref={ref}
      aria-label="Featured products"
      aria-roledescription="carousel"
      className="pack-hero"
      data-slide={pack.id}
      data-floating={!paused && visible && !busy}
      onTouchStart={(e) => {
        const p = e.touches[0];
        touch.current = { x: p.clientX, y: p.clientY };
      }}
      onTouchEnd={(e) => {
        if (!touch.current) return;
        const p = e.changedTouches[0];
        const dx = p.clientX - touch.current.x;
        if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(p.clientY - touch.current.y))
          select(index + (dx < 0 ? 1 : -1));
        touch.current = null;
      }}
    >
      <div key={pack.id} className="pack-backdrop" aria-hidden="true">
        {pack.grade && <LookFrame grade={pack.grade} priority />}
      </div>
      <button
        type="button"
        className="pack-banner"
        aria-label={"Preview " + pack.name}
        onClick={(event) => open(pack, event.currentTarget)}
        onFocus={() => setPaused(true)}
      >
        <span key={pack.id} className="banner-body">
          <span className="banner-label">
            <Film />
            {pack.grade ? "Free LUT" : pack.kind === "Plugin" ? "Featured plugin" : "Featured pack"}
          </span>
          <strong>{pack.name}</strong>
          <span className="banner-tool">
            {pack.grade ? pack.grade.detail : software[pack.tools[0]]}
          </span>
          <span className="banner-action">
            {pack.grade ? (
              <>
                <Play fill="currentColor" /> Watch demo
              </>
            ) : (
              <>
                Explore pack <ArrowUpRight />
              </>
            )}
          </span>
          <span className="box-wrap" aria-hidden="true">
            <span className="case-side">
              <span>RK</span>
              <i />
              {pack.grade?.number ?? "FX"}
            </span>
            <span className="case-lid" />
            <PackArt pack={pack} box />
          </span>
        </span>
      </button>
      <div className="banner-controls">
        {featured.map((p, i) => (
          <button
            key={p.id}
            type="button"
            aria-label={"Show " + p.name}
            aria-pressed={index % featured.length === i}
            onClick={() => select(i)}
          >
            <span />
          </button>
        ))}
        {!reduced && (
          <button
            type="button"
            aria-label={paused ? "Play banner" : "Pause banner"}
            onClick={() => setPaused(!paused)}
          >
            {paused ? <Play fill="currentColor" /> : <Pause fill="currentColor" />}
          </button>
        )}
      </div>
    </section>
  );
}
