import { useInstalled } from "@/lib/installed";
import { AppJourney } from "@/components/AppProfile";
import { createFileRoute } from "@tanstack/react-router";
import { Youtube } from "lucide-react";
import profile from "@/assets/profile.png";
import gaming from "@/assets/thumb-indian-tractors.jpg";
import promo from "@/assets/poster-video-lcube-ca-final-promo.jpg";
import { Experience } from "@/components/Experience";
import { MagneticButton } from "@/components/MagneticButton";
import { Reveal } from "@/components/Reveal";
import { pageMeta, site } from "@/data/site";

export const Route = createFileRoute("/journey")({
  head: () =>
    pageMeta({
      title: "My Journey — Rajeev Keer",
      description:
        "How I went from editing my first YouTube videos in 2023 to freelancing and working at Prep-Guide Edusurve Pvt Ltd and VR3D Private Limited.",
      path: "/journey",
    }),
  component: JourneyPage,
});

function JourneyPage() {
  if (useInstalled()) return <AppJourney />;
  return (
    <section aria-labelledby="journey-title" className="px-5 pt-32 pb-24 sm:px-8 sm:pt-40">
      <div className="mx-auto grid max-w-6xl items-start gap-14 lg:grid-cols-[0.9fr_1.1fr] lg:gap-20">
        <div className="min-w-0 lg:sticky lg:top-32">
          <Reveal immediate>
            <p className="flex items-center gap-3 font-mono text-sm tracking-[0.16em] text-primary uppercase">
              <span aria-hidden="true" className="h-px w-9 bg-primary/60" />
              Rajeev Keer
            </p>
            <h1
              id="journey-title"
              className="mt-4 text-[clamp(2.7rem,12vw,5.75rem)] leading-none font-semibold tracking-[-0.065em] lg:text-[clamp(4rem,6.6vw,5.75rem)]"
            >
              My <span className="text-gradient">Journey</span>
            </h1>
            <p className="mt-5 max-w-md text-lg leading-relaxed text-muted-foreground">
              I started out editing my own gameplay. Two years of freelance work took me from my
              YouTube channel to my first in-house editing role.
            </p>
          </Reveal>

          <Reveal immediate delay={0.12} className="my-10 max-w-lg">
            <div className="relative -rotate-3 rounded-md border border-white/15 bg-black p-1.5 shadow-[var(--shadow-elevated)] motion-safe:transition-transform motion-safe:duration-500 motion-safe:hover:rotate-0">
              <div className="my-2 grid aspect-[2.6] grid-cols-[1fr_1.55fr_1fr] gap-1.5 overflow-hidden">
                <img
                  src={gaming}
                  alt="Farming Simulator gameplay thumbnail"
                  className="size-full min-h-0 min-w-0 object-cover object-[26%_center]"
                />
                <img
                  src={profile}
                  alt="Rajeev Keer"
                  className="size-full min-h-0 min-w-0 object-cover"
                />
                <img
                  src={promo}
                  alt="L-Cube promo frame"
                  className="size-full min-h-0 min-w-0 object-cover object-[70%_center]"
                />
              </div>
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-2 top-1 bottom-1 flex flex-col justify-between"
              >
                {["top", "bottom"].map((edge) => (
                  <span
                    key={edge}
                    className="h-1.5 bg-[repeating-linear-gradient(90deg,#a5ccc9_0_8px,transparent_8px_17px)] opacity-65"
                  />
                ))}
              </div>
            </div>
          </Reveal>

          <div className="flex flex-wrap gap-3">
            <MagneticButton to="/portfolio">View portfolio</MagneticButton>
            <MagneticButton href={site.youtube} variant="outline">
              <Youtube className="size-5" aria-hidden="true" /> YouTube
            </MagneticButton>
          </div>
        </div>
        <Experience />
      </div>
    </section>
  );
}
