import { ArrowUpRight, Clock3, Clapperboard, Mail } from "lucide-react";
import profile from "@/assets/profile.png";
import { site } from "@/data/site";
import { EditingLab } from "./EditingLab";
import { MagneticButton } from "./MagneticButton";

export function Hero() {
  return (
    <section id="home" className="studio-hero" aria-labelledby="hero-title">
      <div className="studio-grid mx-auto max-w-6xl">
        <div className="studio-intro">
          <div className="animate-rise inline-flex items-center gap-3">
            <span className="relative">
              <img
                src={profile}
                alt="Rajeev Keer"
                width="48"
                height="48"
                className="studio-portrait"
              />
              <span className="absolute right-0 bottom-0 size-3 rounded-full border-2 border-background bg-primary" />
            </span>
            <span className="text-sm font-medium text-muted-foreground">
              Available for freelance work
            </span>
          </div>

          <h1 id="hero-title" className="studio-name">
            <span>Rajeev</span> <span className="text-gradient">Keer</span>
          </h1>
          <p className="studio-role animate-rise">{site.role}</p>
          <p className="studio-copy animate-rise">
            I edit cinematic videos and reels, and design custom thumbnails for
            YouTube creators.
          </p>

          <div className="studio-actions animate-rise flex items-center">
            <MagneticButton to="/portfolio">
              View portfolio <ArrowUpRight className="size-4.5" />
            </MagneticButton>
            <MagneticButton to="/pricing" variant="outline">
              Pricing
            </MagneticButton>
            <MagneticButton
              href={`mailto:${site.email}`}
              variant="outline"
              ariaLabel="Email Rajeev"
              className="aspect-square px-0"
            >
              <Mail className="size-4.5" />
            </MagneticButton>
          </div>
        </div>
        <EditingLab />
        <div className="studio-facts animate-rise">
          <span>
            <Clapperboard />
            Editing since 2023
          </span>
          <span>
            <Clock3 />
            Reels in 24–48h
          </span>
        </div>
      </div>
    </section>
  );
}
