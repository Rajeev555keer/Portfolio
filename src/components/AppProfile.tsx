import { Link } from "@tanstack/react-router";
import {
  ArrowLeft,
  ArrowUpRight,
  ChevronRight,
  Instagram,
  Mail,
  MessageCircle,
  Youtube,
} from "lucide-react";
import { site } from "@/data/site";
import { software } from "@/data/pricing";
import profile from "@/assets/profile.png";
import { AppSettings } from "./AppSettings";
import { Experience } from "./Experience";

function Back({ journey = false }: { journey?: boolean }) {
  return (
    <Link
      className="mb-3 inline-flex min-h-11 items-center gap-2 text-sm font-medium text-primary"
      to={journey ? "/about" : "/"}
    >
      <ArrowLeft size={16} />
      {journey ? "About" : "Home"}
    </Link>
  );
}

export function AppProfile({ facts }: { facts: { label: string; value: string }[] }) {
  return (
    <section className="app-page">
      <Back />
      <div className="flex items-center gap-4">
        <img src={profile} alt="" className="size-20 rounded-2xl object-cover" />
        <div>
          <h1>{site.name}</h1>
          <p className="text-sm text-muted-foreground">{site.role}</p>
        </div>
      </div>
      <dl className="my-6 grid grid-cols-2 gap-3">
        {facts.map((f) => (
          <div key={f.label} className="glass rounded-2xl p-4">
            <dt className="text-xs text-muted-foreground">{f.label}</dt>
            <dd className="mt-1 text-sm font-semibold">{f.value}</dd>
          </div>
        ))}
      </dl>
      <AppSettings />
      <Link className="app-line" to="/free-resources">
        Free Resources <ChevronRight size={16} />
      </Link>
      <Link className="app-line" to="/journey">
        My journey <ChevronRight size={16} />
      </Link>
      <details className="app-disclosure">
        <summary>Editing tools</summary>
        {software.map((s) => (
          <p className="py-1.5 text-sm" key={s.name}>
            {s.name}
          </p>
        ))}
      </details>
      <Link className="app-line" to="/contact">
        Contact <ChevronRight size={16} />
      </Link>
    </section>
  );
}

export function AppJourney() {
  return (
    <section className="app-page app-journey">
      <Back journey />
      <h1 className="mb-6">My journey</h1>
      <Experience compact timelineOnly />
    </section>
  );
}

export function AppContact() {
  const channels = [
    { label: "Email", value: site.email, href: "mailto:" + site.email, Icon: Mail },
    { label: "WhatsApp", value: site.phone, href: site.whatsapp, Icon: MessageCircle },
    { label: "Instagram", value: site.instagramHandle, href: site.instagram, Icon: Instagram },
    { label: "YouTube", value: site.youtubeHandle, href: site.youtube, Icon: Youtube },
  ];
  return (
    <section className="app-page">
      <Back />
      <h1>Contact</h1>
      <div className="mt-5 space-y-3">
        {channels.map(({ label, value, href, Icon }) => (
          <a
            key={label}
            href={href}
            target={href.startsWith("https") ? "_blank" : undefined}
            rel="noreferrer"
            className="glass flex items-center gap-3 rounded-2xl p-4"
          >
            <Icon size={20} className="shrink-0 text-primary" />
            <span className="min-w-0">
              <strong className="block text-sm">{label}</strong>
              <span className="text-[13px] break-all text-muted-foreground">{value}</span>
            </span>
            <ArrowUpRight size={16} className="ml-auto shrink-0 text-muted-foreground" />
          </a>
        ))}
      </div>
    </section>
  );
}
