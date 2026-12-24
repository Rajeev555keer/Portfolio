import { createFileRoute, Link } from "@tanstack/react-router";
import {
  BookOpen,
  Camera,
  ChevronRight,
  Clapperboard,
  MessageCircle,
  Play,
  ShieldCheck,
  Sparkles,
  WandSparkles,
} from "lucide-react";
import { templateIds } from "@/lib/reel/templates";
import { usePreferences } from "@/lib/app-preferences";
export const Route = createFileRoute("/ai-studio")({
  head: () => ({
    meta: [
      { title: "AI Studio | PreStore" },
      { name: "description", content: "Your AI video editing workspace in PreStore." },
    ],
  }),
  component: AIStudio,
});
const sections = [
  {
    title: "Find the right preset",
    caption: "Describe your look in Hindi, English or Hinglish.",
    icon: WandSparkles,
    to: "/finder" as const,
    search: {},
  },
  {
    title: "Photo & video analysis",
    caption: "Upload footage and inspect colours on your device.",
    icon: Camera,
    to: "/finder" as const,
    search: {},
  },
  {
    title: "Before / After",
    caption: "Compare available sample LUTs on your own clip.",
    icon: Play,
    to: "/finder" as const,
    search: {},
  },
  {
    title: "Editing AI Chat",
    caption: "Ask about editing, colour and common errors.",
    icon: MessageCircle,
    to: "/finder" as const,
    search: { tab: "chat" as const },
  },
];
function AIStudio() {
  const hi = usePreferences().language === "hi";
  return (
    <section className="app-page store-home ps-studio">
      <header className="ps-studio-head">
        <span className="ps-kicker">
          <Sparkles aria-hidden="true" /> YOUR WORKSPACE
        </span>
        <h1>AI Studio</h1>
        <p>
          {hi
            ? "रील बनाएँ, रंग चुनें और एडिटिंग सीखें।"
            : "Create reels, find looks and learn editing."}
        </p>
      </header>
      <Link className="ps-studio-hero" to="/reel-creator">
        <div>
          <strong>
            <Clapperboard aria-hidden="true" /> AI Reel Creator
          </strong>
          <p>
            {hi
              ? templateIds.length +
                " मुफ़्त टेम्पलेट, एनिमेटेड कैप्शन और स्मार्ट कट। कोई क्रेडिट नहीं।"
              : templateIds.length +
                " free templates, animated captions and smart cuts. No credits or watermark."}
          </p>
          <small>
            <ShieldCheck aria-hidden="true" />{" "}
            {hi ? "वीडियो आपके डिवाइस पर रहता है" : "Video stays on your device"}
          </small>
        </div>
        <ChevronRight aria-hidden="true" />
      </Link>
      <Link className="ps-studio-hero" to="/finder">
        <div>
          <strong>
            <Camera aria-hidden="true" /> Try a look on my footage
          </strong>
          <p>Pick a photo or video. Preview available colour LUTs before you choose.</p>
          <small>
            <ShieldCheck aria-hidden="true" /> Media stays on your device
          </small>
        </div>
        <ChevronRight aria-hidden="true" />
      </Link>
      <div className="ps-studio-grid">
        {sections.map(({ title, caption, icon: Icon, to, search }) => (
          <Link key={title} className="ps-studio-card" to={to} search={search}>
            <Icon aria-hidden="true" />
            <strong>{title}</strong>
            <p>{caption}</p>
            <ChevronRight aria-hidden="true" className="ps-studio-arrow" />
          </Link>
        ))}
      </div>
      <section className="ps-tutorials">
        <h2>
          <BookOpen aria-hidden="true" /> Easy installation guides
        </h2>
        <p>Step-by-step help for your favourite editor.</p>
        <div className="ps-guide-list">
          <Link to="/finder" search={{ tab: "install", editor: "cc", format: "pack" }}>
            CapCut{" "}
            <span>
              Pack & template setup <ChevronRight />
            </span>
          </Link>
          <Link to="/finder" search={{ tab: "install", editor: "pr", format: "cube" }}>
            Premiere Pro{" "}
            <span>
              LUTs and presets <ChevronRight />
            </span>
          </Link>
          <Link to="/finder" search={{ tab: "install", editor: "dr", format: "cube" }}>
            DaVinci Resolve{" "}
            <span>
              LUTs and effects <ChevronRight />
            </span>
          </Link>
        </div>
      </section>
      <p className="ps-quiet">
        Paid products need an actual supplier-provided preview file for an exact look. Sample LUT
        previews are clearly identified.
      </p>
    </section>
  );
}
