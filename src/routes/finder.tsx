import { createFileRoute, Link, useHydrated, useLocation } from "@tanstack/react-router";
import { useState, useEffect, useRef } from "react";
import {
  ArrowLeft,
  ArrowUpRight,
  Sparkles,
  SlidersHorizontal,
  ScanLine,
  MessageCircle,
  BookOpen,
  ImagePlus,
  ShieldCheck,
  RotateCcw,
  LoaderCircle,
  Play,
} from "lucide-react";
import { PackArt } from "@/components/PackArt";
import { FinderPreview } from "@/components/FinderPreview";
import { EditorChat, InstallationCoach } from "@/components/EditingAssistant";
import { findPresets, readIntent } from "@/lib/preset-finder";
import { grades, lookAsset, type Grade } from "@/lib/color-presets";
import { freePacks, listingPack } from "@/lib/free-packs";
import { requestStudio } from "@/lib/studio-api";
import { money } from "@/lib/studio";
import { software, type Tool, type Pack } from "@/lib/store";
import { inspectFile, type Footage } from "@/lib/footage";
import { formatFor } from "@/lib/install-guide";
import type { ChatMemory } from "@/lib/editing-chat";
import "../finder.css";
import { SmartMatch } from "@/components/SmartMatch";
import { usePreferences } from "@/lib/app-preferences";
import { useCreatorProfile } from "@/lib/use-creator-profile";

type Tab = "find" | "fit" | "chat" | "install";
type Search = { tab?: Tab; look?: string; editor?: Tool; format?: string };
export const Route = createFileRoute("/finder")({
  validateSearch: (s: Record<string, unknown>): Search => ({
    tab: s.tab === "fit" || s.tab === "chat" || s.tab === "install" ? s.tab : undefined,
    look: grades.find((g) => g.id === s.look)?.id,
    editor:
      typeof s.editor === "string" && Object.hasOwn(software, s.editor)
        ? (s.editor as Tool)
        : undefined,
    format: typeof s.format === "string" ? s.format.slice(0, 12) : undefined,
  }),
  head: () => ({ meta: [{ title: "AI Preset Finder — Rajeev Keer" }] }),
  component: Finder,
});
const tabs = [
  ["find", "Finder", SlidersHorizontal],
  ["fit", "Fit Check", ScanLine],
  ["chat", "Chat", MessageCircle],
  ["install", "Install", BookOpen],
] as const;
const suggestions = [
  "Golden shaadi reel",
  "Blue city nights",
  "Soft pink portrait",
  "Black & white",
];
function Finder() {
  const search = Route.useSearch();
  return <Workspace key={JSON.stringify(search)} search={search} />;
}
function Workspace({ search }: { search: Search }) {
  const hydrated = useHydrated();
  const { language } = usePreferences();
  const fromStudio = useLocation({ select: (location) => location.state.fromAIStudio });
  const hi = language === "hi";
  const [openedFit, setOpenedFit] = useState(search.tab === "fit");
  const [tab, setTab] = useState<Tab>(search.tab ?? "find");
  const [packs, setPacks] = useState<Pack[]>(freePacks);
  const [prompt, setPrompt] = useState("");
  const [loading, setLoading] = useState(true);
  const [offline, setOffline] = useState(false);
  const { filters } = useCreatorProfile();
  const intent = readIntent(prompt);
  const [selectedTool, setTool] = useState<Tool | "" | undefined>(search.editor);
  const [selectedFree, setFree] = useState<boolean>();
  const tool = selectedTool ?? intent.editor ?? filters?.editor ?? "";
  const free = selectedFree ?? filters?.free ?? false;
  const [media, setMedia] = useState<Footage>();
  const [error, setError] = useState("");
  const [vision, setVision] = useState<"ready" | "scanning" | "done" | "error">("ready");
  const [reading, setReading] = useState(false);
  const [searched, setSearched] = useState(false);
  const [look, setLook] = useState<string | undefined>(search.look);
  const [chosenGuide, setGuide] = useState<{ editor: Tool; format: string }>();
  const defaultEditor = search.editor || filters?.editor || "pr";
  const guide = chosenGuide ?? {
    editor: defaultEditor,
    format: formatFor(defaultEditor, search.format),
  };
  const [chatSeed, setChatSeed] = useState<ChatMemory>();
  const [chatKey, setChatKey] = useState(0);
  const resultRef = useRef<HTMLDivElement>(null);
  const header = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const pending = useRef<AbortController | null>(null);
  const scan = useRef<AbortController | null>(null);
  const url = useRef("");
  function clearMedia() {
    scan.current?.abort();
    scan.current = null;
    pending.current?.abort();
    pending.current = null;
    if (url.current) URL.revokeObjectURL(url.current);
    url.current = "";
  }
  useEffect(() => {
    let active = true;
    requestStudio(undefined, true)
      .then((res) => {
        if (active) setPacks([...freePacks, ...(res.products ?? []).map(listingPack)]);
      })
      .catch(() => {
        if (active) setOffline(true);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
      clearMedia();
    };
  }, []);
  const results = searched
    ? findPresets(packs, prompt, tool, free, media?.analysis.tone, media?.analysis.scene)
    : [];
  const grade =
    grades.find((g) => g.id === look) ??
    results.find((r) => r.pack.grade)?.pack.grade ??
    grades.find((g) => g.id === media?.analysis.tone.label) ??
    grades[0];
  const editor = tool || intent.editor;
  const selected = grades.find((g) => g.id === look);
  function move(next: Tab) {
    if (next === "fit") setOpenedFit(true);
    setTab(next);
    requestAnimationFrame(() => header.current?.scrollIntoView({ block: "start" }));
  }
  function reset() {
    setOpenedFit(false);
    clearMedia();
    setMedia(undefined);
    setReading(false);
    setError("");
    setFree(false);
    setTool("");
    setSearched(false);
    setPrompt("");
    setLook(undefined);
    setGuide({ editor: "pr", format: "cube" });
    setChatSeed(undefined);
    setChatKey((k) => k + 1);
    move("find");
  }
  async function classifyShot() {
    if (!media || scan.current) return;
    const controller = new AbortController();
    scan.current = controller;
    setVision("scanning");
    try {
      const { detectScene } = await import("@/lib/vision");
      if (controller.signal.aborted) return;
      const scene = await detectScene(media.stills, controller.signal);
      if (controller.signal.aborted) return;
      setMedia({ ...media, analysis: { ...media.analysis, scene } });
      setVision("done");
    } catch {
      if (!controller.signal.aborted) setVision("error");
    } finally {
      if (scan.current === controller) scan.current = null;
    }
  }
  async function sample(file: File) {
    clearMedia();
    setMedia(undefined);
    setError("");
    setReading(true);
    setVision("ready");
    setChatSeed(undefined);
    setSearched(false);
    const controller = new AbortController();
    pending.current = controller;
    try {
      const next = await inspectFile(file, controller.signal);
      if (controller.signal.aborted) {
        URL.revokeObjectURL(next.url);
        return;
      }
      url.current = next.url;
      setMedia(next);
      setSearched(true);
    } catch (err) {
      if (!controller.signal.aborted)
        setError(err instanceof Error ? err.message : "Unable to read this file.");
    } finally {
      if (pending.current === controller) {
        setReading(false);
        pending.current = null;
      }
    }
  }
  function find() {
    if (!media && !prompt.trim()) return;
    setLook(undefined);
    setChatSeed(undefined);
    setSearched(true);
    requestAnimationFrame(() => {
      if (media) header.current?.scrollIntoView({ block: "start" });
      else resultRef.current?.scrollIntoView({ block: "nearest" });
    });
  }
  function install(app?: Tool, format?: string) {
    const chosen = app || editor || "pr";
    setGuide({ editor: chosen, format: formatFor(chosen, format) });
    move("install");
  }
  function clearFilters() {
    setTool("");
    setFree(false);
    setPrompt("");
    setSearched(!!media);
    move("find");
  }
  function tryPack(pack: Pack) {
    if (pack.grade) {
      setLook(pack.grade.id);
      move("find");
    }
  }
  const seed: ChatMemory = chatSeed ?? {
    editor: editor || undefined,
    current: look ?? results[0]?.pack.id,
    brief: prompt,
    choices: results.map((r) => r.pack.id),
    free: free || intent.free,
    budget: intent.budget,
    blocked: [...intent.blocked],
  };
  return (
    <section className="app-page rk-hub growth finder" ref={header} inert={!hydrated}>
      <header className="finder-head">
        <Link
          aria-label={
            fromStudio
              ? hi
                ? "AI स्टूडियो पर लौटें"
                : "Back to AI Studio"
              : hi
                ? "स्टोर पर लौटें"
                : "Back to store"
          }
          to={fromStudio ? "/ai-studio" : "/store"}
          replace={fromStudio}
        >
          <ArrowLeft />
        </Link>
        <h1>{hi ? "AI स्टूडियो" : "AI Studio"}</h1>
        <button type="button" aria-label="Reset finder" onClick={reset}>
          <RotateCcw />
        </button>
      </header>
      <div className="finder-tabs" role="group" aria-label="AI tools">
        {tabs.map(([value, title, Icon]) => (
          <button
            type="button"
            key={value}
            aria-pressed={tab === value}
            onClick={() => move(value)}
          >
            <Icon aria-hidden="true" />
            {hi ? { find: "खोजें", fit: "फ़िट चेक", chat: "चैट", install: "सेटअप" }[value] : title}
          </button>
        ))}
      </div>
      {openedFit && (
        <div hidden={tab !== "fit"}>
          <SmartMatch
            key={media?.url ?? "sample"}
            initial={media}
            hindi={language === "hi"}
            visible={tab === "fit"}
          />
        </div>
      )}
      <div className="finder-panel" hidden={tab !== "find"}>
        <input
          ref={input}
          type="file"
          aria-label="Choose photo or video"
          accept="image/png,image/jpeg,image/webp,video/mp4,video/webm,video/quicktime,video/x-m4v"
          style={{ display: "none" }}
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (file) void sample(file);
          }}
        />
        {media ? (
          <FinderPreview
            key={media.url}
            visible={tab === "find"}
            media={media}
            vision={vision}
            classify={classifyShot}
            grade={grade}
            select={(g: Grade) => setLook(g.id)}
            remove={() => {
              clearMedia();
              setMedia(undefined);
              setLook(undefined);
              setSearched(false);
              setError("");
            }}
          />
        ) : (
          <div className="finder-upload">
            <div className="sample-frames" aria-hidden="true">
              {[grades[1], grades[3], selected ?? grades[0]].map((g, i) => (
                <img key={i} src={lookAsset(g)} alt="" style={{ objectPosition: g.focus }} />
              ))}
            </div>
            <span>
              <Sparkles /> {selected ? selected.name : "Live preview"}
            </span>
            <h2>{reading ? "Reading shot…" : selected ? "Try this look" : "Try a look"}</h2>
            <p>
              {reading
                ? "Sampling colour and light locally."
                : "Compare four colour grades on your own footage."}
            </p>
            <button
              type="button"
              onClick={() => {
                if (reading) {
                  clearMedia();
                  setReading(false);
                } else input.current?.click();
              }}
            >
              {reading ? (
                <>
                  <LoaderCircle className="animate-spin" /> Cancel
                </>
              ) : (
                <>
                  <ImagePlus /> Add photo or video
                </>
              )}
            </button>
          </div>
        )}
        <div className="privacy-caption">
          <ShieldCheck />
          Photos and videos stay on this device.
        </div>
        {media && (
          <button type="button" className="hub-primary" onClick={() => move("fit")}>
            <ScanLine /> {media.video ? "Run Fit Check on a frame" : "Run Fit Check on this shot"}
          </button>
        )}
        {error && <p role="alert">{error}</p>}
        {media && (
          <div className="shot-actions">
            <Link to="/product/$productId" params={{ productId: grade.id }} className="hub-primary">
              View free LUT <ArrowUpRight />
            </Link>
            <button type="button" className="hub-secondary" onClick={() => move("chat")}>
              <MessageCircle /> Ask about shot
            </button>
          </div>
        )}
        <form
          className="hub-card hub-form brief"
          onSubmit={(e) => {
            e.preventDefault();
            find();
          }}
        >
          <label>
            What look do you want?
            <textarea
              rows={2}
              maxLength={300}
              placeholder="e.g. Shaadi reel, soft pink but no orange…"
              value={prompt}
              onChange={(e) => {
                setPrompt(e.target.value);
                setSearched(false);
              }}
            />
          </label>
          <div className="look-chips">
            {suggestions.map((s, i) => (
              <button
                type="button"
                key={s}
                disabled={!hydrated}
                aria-pressed={s === prompt}
                onClick={() => {
                  setPrompt(s);
                  setSearched(false);
                }}
              >
                <i data-tone={i} />
                {s}
              </button>
            ))}
          </div>
          <div className="look-filters">
            <label>
              Editing software
              <select value={tool} onChange={(e) => setTool(e.target.value as Tool | "")}>
                <option value="">Any software</option>
                {Object.entries(software).map(([value, name]) => (
                  <option key={value} value={value}>
                    {name}
                  </option>
                ))}
              </select>
            </label>
            <label className="hub-check">
              <input type="checkbox" checked={free} onChange={(e) => setFree(e.target.checked)} />
              Free only
            </label>
          </div>
          {offline && <p role="status">Store listings unavailable. Showing free presets only.</p>}
          <button
            className="hub-primary"
            type="submit"
            disabled={loading || reading || (!prompt.trim() && !media)}
          >
            <Sparkles />
            {loading ? "Checking presets…" : "Find my preset"}
          </button>
        </form>
        <div ref={resultRef} className="hub-stack finder-results" aria-live="polite">
          {searched &&
            !loading &&
            (results.length ? (
              <>
                <h2>Best matches</h2>
                {results.map(({ pack, why }, i) => (
                  <article className="hub-card match-card" key={pack.id}>
                    <Link
                      className="look-result"
                      to="/product/$productId"
                      params={{ productId: pack.id }}
                    >
                      <PackArt pack={pack} />
                      <div>
                        <small>
                          {i ? "Also try" : "Top match"} · {pack.price ? money(pack.price) : "Free"}
                        </small>
                        <h3>{pack.name}</h3>
                        <p>{why}</p>
                        <small>{pack.tools.map((t) => software[t]).join(" · ")}</small>
                      </div>
                      <ArrowUpRight />
                    </Link>
                    <div className="match-actions">
                      {pack.grade ? (
                        <button type="button" onClick={() => tryPack(pack)}>
                          <Play /> Try on my shot
                        </button>
                      ) : (
                        <Link to="/product/$productId" params={{ productId: pack.id }}>
                          {pack.page?.demo ? "Watch demo" : "Product details"}
                          <ArrowUpRight />
                        </Link>
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          install(
                            editor || pack.tools[0],
                            pack.grade ? "cube" : pack.page?.format || pack.kind.toLowerCase(),
                          )
                        }
                      >
                        <BookOpen /> Setup
                      </button>
                    </div>
                  </article>
                ))}
              </>
            ) : (
              <div className="hub-card">
                <h2>No close matches</h2>
                <p>
                  No listed product matches this request{editor ? " for " + software[editor] : ""}.
                  Try another look or change your filters.
                </p>
                <button type="button" className="hub-secondary" onClick={clearFilters}>
                  Clear filters
                </button>
              </div>
            ))}
        </div>
      </div>
      <div hidden={tab !== "chat"}>
        <EditorChat
          key={chatKey}
          visible={tab === "chat"}
          packs={packs}
          seed={seed}
          analysis={media?.analysis}
          openGuide={install}
          tryPack={tryPack}
        />
      </div>
      <div hidden={tab !== "install"}>
        <InstallationCoach
          key={guide.editor + guide.format}
          editor={guide.editor}
          format={guide.format}
          change={(e, f) => setGuide({ editor: e, format: formatFor(e, f) })}
          ask={(step) => {
            setChatSeed({ editor: guide.editor, format: guide.format, installing: true, step });
            setChatKey((k) => k + 1);
            move("chat");
          }}
        />
      </div>
    </section>
  );
}
