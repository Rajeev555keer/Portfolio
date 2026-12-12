import { Box, BriefcaseBusiness, Building2, Youtube } from "lucide-react";
import { motion, useReducedMotion, useScroll, useSpring } from "motion/react";
import { useRef } from "react";
import { cn } from "@/lib/utils";
import { MagneticButton } from "./MagneticButton";
import { Reveal } from "./Reveal";

const experience = [
  {
    Icon: Youtube,
    period: "2023",
    title: "My first YouTube videos",
    body: "I learned to edit and launched my own YouTube channel. I cut gameplay footage and designed thumbnails for my Farming Simulator videos.",
  },
  {
    Icon: BriefcaseBusiness,
    period: "Two years",
    title: "Freelance editing",
    body: "I began taking on client projects. I learned to match the pace of each cut to the way a creator spoke to their audience.",
  },
  {
    Icon: Building2,
    period: "January 2025",
    title: "Prep-Guide Edusurve Pvt Ltd",
    body: "I joined Prep-Guide as a video editor and spent a year working in-house with the team.",
  },
  {
    Icon: Box,
    period: "A year later",
    title: "VR3D Private Limited",
    body: "I moved from Prep-Guide to VR3D Private Limited to continue my work as a video editor.",
  },
];

export function Experience({ compact = false, timelineOnly = false }: { compact?: boolean; timelineOnly?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const reduced = useReducedMotion();
  const { scrollYProgress } = useScroll({
    target: ref,
    offset: ["start 85%", "end 75%"],
  });
  const scaleY = useSpring(scrollYProgress, { stiffness: 110, damping: 26 });
  const Heading = compact ? "h3" : "h2";

  const timeline = (
    <div ref={ref} className="relative isolate">
      <div
        aria-hidden="true"
        className="absolute inset-y-6 left-5 -z-10 w-px bg-primary/20 sm:left-6"
      >
        <motion.span
          style={{ scaleY: reduced ? 1 : scaleY }}
          className="block size-full origin-top bg-primary shadow-[0_0_10px_var(--color-primary)]"
        />
      </div>
      <ol aria-label="Editing career timeline">
        {experience.map((item, index) => {
          const Icon = item.Icon;
          return (
            <li
              key={item.title}
              className={cn(
                "group relative pl-14 sm:pl-20",
                compact ? "pb-7" : "pb-12 sm:pb-14",
                "last:pb-0",
              )}
            >
              <span
                aria-hidden="true"
                className="absolute top-0 left-0 grid size-10 place-items-center rounded-full border border-primary/45 bg-background text-primary transition-all duration-300 group-hover:border-primary group-hover:shadow-[var(--glow-cyan)] sm:size-12"
              >
                <Icon className="size-5" />
              </span>
              <Reveal delay={index * 0.06} immediate={index === 0 && !compact} y={12}>
                <div className="flex items-center gap-4 pt-0.5">
                  <span className="font-mono text-sm tracking-wider text-primary uppercase">
                    {item.period}
                  </span>
                  <span
                    aria-hidden="true"
                    className="h-px flex-1 bg-gradient-to-r from-primary/30 to-transparent"
                  />
                </div>
                <Heading
                  className={cn(
                    "mt-2 font-semibold text-balance",
                    compact ? "text-xl" : "text-2xl sm:text-3xl",
                  )}
                >
                  {item.title}
                </Heading>
                {!compact && (
                  <p className="mt-3 max-w-lg leading-relaxed text-muted-foreground">{item.body}</p>
                )}
              </Reveal>
            </li>
          );
        })}
      </ol>
    </div>
  );

  if (!compact || timelineOnly) return timeline;

  return (
    <section id="experience" className="px-4 py-24" aria-labelledby="experience-title">
      <div className="mx-auto grid max-w-6xl gap-10 md:grid-cols-[2fr_3fr]">
        <div>
          <h2 id="experience-title" className="text-3xl font-semibold sm:text-5xl">
            My <span className="text-gradient">Experience</span>
          </h2>
          <div className="mt-6">
            <MagneticButton to="/journey" variant="outline">
              Read my journey
            </MagneticButton>
          </div>
        </div>
        {timeline}
      </div>
    </section>
  );
}
