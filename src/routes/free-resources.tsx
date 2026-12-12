import { useInstalled } from "@/lib/installed";
import { createFileRoute } from "@tanstack/react-router";
import { AudioLines, Clapperboard, Download, Layers } from "lucide-react";
import { MagneticButton } from "@/components/MagneticButton";
import { Reveal } from "@/components/Reveal";
import { resources } from "@/data/resources";
import { pageMeta } from "@/data/site";

export const Route = createFileRoute("/free-resources")({
  head: () =>
    pageMeta({
      title: "Free Resources — Rajeev Keer",
      description: "Free downloads for video editors from Rajeev Keer.",
      path: "/free-resources",
    }),
  component: FreeResourcesPage,
});

function FreeResourcesPage() {
  const comingSoon = resources.length === 0;
  if (useInstalled() && comingSoon) {
    return (
      <section aria-labelledby="resources-title" className="app-page text-center">
        <h1 id="resources-title" className="text-left">
          Free Resources
        </h1>
        <div className="mx-auto my-6 w-4/5 max-w-72">
          <ResourceFolder />
        </div>
        <h2>Coming soon</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          Free editing downloads will appear here.
        </p>
        <div className="mt-6">
          <MagneticButton to="/portfolio">Explore portfolio</MagneticButton>
        </div>
      </section>
    );
  }

  return (
    <section
      aria-labelledby="resources-title"
      className="mx-auto max-w-6xl px-6 pt-32 pb-20 sm:px-8 sm:pt-40 lg:pb-28"
    >
      <div className="grid items-center gap-10 lg:grid-cols-2 lg:gap-16">
        <Reveal immediate>
          {comingSoon && (
            <p className="mb-5 flex items-center gap-3 font-mono text-sm tracking-[0.2em] text-primary uppercase">
              <span aria-hidden="true" className="h-px w-9 bg-primary/70" />
              Coming soon
            </p>
          )}
          <h1
            id="resources-title"
            className="text-[clamp(2.75rem,12vw,6.5rem)] leading-[0.96] font-semibold tracking-[-0.06em] lg:text-[clamp(4rem,7.5vw,6.5rem)]"
          >
            Free <span className="text-gradient block">Resources</span>
          </h1>
          {comingSoon && (
            <>
              <p className="mt-6 max-w-sm text-lg leading-relaxed text-muted-foreground">
                I’ll share free downloads from my video editing workflow here.
              </p>
              <div className="mt-8">
                <MagneticButton to="/portfolio">Explore my portfolio</MagneticButton>
              </div>
            </>
          )}
        </Reveal>
        <Reveal immediate delay={0.12}>
          <ResourceFolder />
        </Reveal>
      </div>

      {!comingSoon && (
        <ul className="mt-14 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {resources.map((resource) => (
            <li key={resource.url} className="glass flex flex-col rounded-2xl p-6">
              <h2 className="text-xl font-semibold">{resource.title}</h2>
              {resource.description && (
                <p className="mt-2 text-muted-foreground">{resource.description}</p>
              )}
              <div className="mt-auto pt-5">
                <a
                  href={resource.url}
                  download
                  aria-label={`Download ${resource.title}`}
                  className="inline-flex min-h-11 items-center gap-2 font-medium text-primary hover:underline"
                >
                  <Download className="size-5" aria-hidden="true" />
                  Download
                </a>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function ResourceFolder() {
  return (
    <div
      aria-hidden="true"
      className="group relative mx-auto aspect-[5/4] w-full max-w-md select-none"
    >
      <div className="absolute inset-[12%] rounded-full bg-primary/15 blur-3xl" />
      <div className="absolute inset-x-[10%] top-[22%] bottom-[10%] -rotate-6">
        <div className="absolute top-0 left-0 h-1/3 w-2/5 skew-x-[20deg] rounded-t-2xl bg-[#2bb3b6]" />
        <div className="absolute inset-x-0 top-[12%] bottom-0 rounded-[8%] bg-gradient-to-br from-[#2bb3b6] to-[#043742]" />
        <div className="absolute -top-[3%] left-[10%] grid aspect-square w-[49%] -rotate-12 place-items-center rounded-[14%] border border-white/40 bg-gradient-to-br from-[#d1c3ff] via-[#916dff] to-[#392290] pb-[13%] shadow-xl motion-safe:transition-transform motion-safe:duration-500 motion-safe:group-hover:-translate-y-4 motion-safe:group-hover:-rotate-18">
          <AudioLines className="size-[56%] text-white" strokeWidth={1.6} />
        </div>
        <div className="absolute -top-[10%] right-[8%] grid aspect-square w-[49%] rotate-15 place-items-center rounded-[14%] border border-white/50 bg-gradient-to-br from-[#ffd699] via-[#ff946f] to-[#a63853] pb-[13%] shadow-xl motion-safe:transition-transform motion-safe:duration-500 motion-safe:group-hover:-translate-y-5 motion-safe:group-hover:rotate-20">
          <Clapperboard className="size-[55%] text-white" strokeWidth={1.6} />
        </div>
        <div className="absolute inset-x-0 top-[38%] -bottom-[2%] grid -skew-x-6 place-items-center rounded-[8%_8%_10%_10%/15%_15%_20%_20%] border border-cyan-100/50 bg-gradient-to-br from-[#88fff1]/80 via-[#1dcace]/80 to-[#006677]/90 shadow-[0_28px_50px_-25px_#00dfdd55,inset_0_2px_4px_#ffffff66] backdrop-blur-lg">
          <Layers strokeWidth={1.5} className="size-2/5 text-white/95 drop-shadow-md" />
        </div>
      </div>
    </div>
  );
}
