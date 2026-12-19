import { createFileRoute, Link } from "@tanstack/react-router";
import {
  ArrowRight,
  BookOpen,
  ChevronRight,
  MessageCircle,
  ListVideo,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { usePreferences } from "@/lib/app-preferences";
import { tr } from "@/lib/prestore-i18n";
import { QualityCheck } from "@/components/QualityCheck";

declare module "@tanstack/history" {
  interface HistoryState {
    fromAIStudio?: boolean;
  }
}

export const Route = createFileRoute("/ai-studio")({
  validateSearch: (search: Record<string, unknown>): { tool?: "quality" } =>
    search.tool === "quality" ? { tool: "quality" } : {},
  head: () => ({
    meta: [
      { title: "AI Studio | PreStore" },
      {
        name: "description",
        content: "Compare looks, get editing help and install presets in PreStore.",
      },
    ],
  }),
  component: AIStudio,
});

function AIStudio() {
  const { language } = usePreferences();
  const hi = language === "hi";
  if (Route.useSearch().tool === "quality") return <QualityCheck hindi={hi} />;
  const tools = [
    {
      tab: "chat",
      icon: MessageCircle,
      title: hi ? "AI असिस्टेंट" : "AI Assistant",
      detail: hi
        ? "एडिटिंग और कलर ग्रेडिंग के बारे में पूछें।"
        : "Ask about editing, colour or presets.",
    },
    {
      tab: "install",
      icon: BookOpen,
      title: hi ? "इंस्टॉलेशन गाइड" : "Installation Guide",
      detail: hi
        ? "अपना एडिटर और फ़ाइल चुनकर स्टेप्स देखें।"
        : "Choose your editor and file type for setup steps.",
    },
  ] as const;
  return (
    <section
      className="app-page store-home ps-studio"
      lang={language}
      aria-labelledby="studio-title"
    >
      <header className="ps-studio-head">
        <h1 id="studio-title">
          {tr(language, "navAI")} <Sparkles aria-hidden="true" />
        </h1>
      </header>
      <nav className="ps-studio-tools" aria-labelledby="studio-title">
        <Link
          className="ps-studio-hero"
          to="/finder"
          search={{ tab: "fit" }}
          state={{ fromAIStudio: true }}
        >
          <strong>SmartMatch</strong>
          <p>
            {hi
              ? "प्रीसेट आज़माएँ या रेफ़रेंस फ़ोटो के रंग मिलाकर लुक सेव करें।"
              : "Compare presets, match a reference photo and save your look."}
          </p>
          <span>
            {hi ? "लुक आज़माएँ" : "Try a look"} <ArrowRight aria-hidden="true" />
          </span>
        </Link>
        <Link className="ps-studio-card" to="/ai-studio" search={{ tool: "quality" }}>
          <span className="ps-studio-icon">
            <ListVideo aria-hidden="true" />
          </span>
          <div>
            <strong>{hi ? "AI क्वालिटी चेक" : "AI Quality Check"}</strong>
            <p>
              {hi
                ? "रील में आवाज़, रंग और कैप्शन की जाँच करें।"
                : "Review sound, colour and captions before delivery."}
            </p>
          </div>
          <ChevronRight aria-hidden="true" className="ps-studio-arrow" />
        </Link>
        {tools.map(({ tab, icon: Icon, title, detail }) => (
          <Link
            key={tab}
            className="ps-studio-card"
            to="/finder"
            search={{ tab }}
            state={{ fromAIStudio: true }}
          >
            <span className="ps-studio-icon">
              <Icon aria-hidden="true" />
            </span>
            <div>
              <strong>{title}</strong>
              <p>{detail}</p>
            </div>
            <ChevronRight aria-hidden="true" className="ps-studio-arrow" />
          </Link>
        ))}
      </nav>
      <div className="ps-studio-note">
        <ShieldCheck aria-hidden="true" />
        <p>
          {hi
            ? "फ़ोटो, वीडियो और LUT इसी डिवाइस पर रहते हैं। पेड लुक का प्रीव्यू क्रिएटर की दी गई फ़ाइल से ही मिलता है।"
            : "Photos, videos and LUTs stay on this device. Paid looks need a preview file from the creator."}
        </p>
      </div>
    </section>
  );
}
