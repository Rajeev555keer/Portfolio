import { createFileRoute, Link } from "@tanstack/react-router";
import { useState, useEffect, useRef } from "react";
import { ArrowLeft, ArrowUpRight, ImagePlus, Sparkles, X } from "lucide-react";
import { PackArt } from "@/components/PackArt";
import { findPresets, referenceTone, type Tone } from "@/lib/preset-finder";
import { freePacks, listingPack } from "@/lib/free-packs";
import { requestStudio } from "@/lib/studio-api";
import { money } from "@/lib/studio";
import { software, type Tool, type Pack } from "@/lib/store";
export const Route = createFileRoute("/finder")({
  head: () => ({ meta: [{ title: "AI Preset Finder — Rajeev Keer" }] }),
  component: Finder,
});
const suggestions = [
  "Golden shaadi reel",
  "Blue city nights",
  "Soft pink portrait",
  "Black & white",
];
function Finder() {
  const [packs, setPacks] = useState<Pack[]>(freePacks);
  const [prompt, setPrompt] = useState("");
  const [mounted, setMounted] = useState(false);
  const [loading, setLoading] = useState(true);
  const [offline, setOffline] = useState(false);
  const [tool, setTool] = useState<Tool | "">("");
  const [free, setFree] = useState(false);
  const [tone, setTone] = useState<Tone>();
  const [error, setError] = useState("");
  const [reading, setReading] = useState(false);
  const [searched, setSearched] = useState(false);
  const output = useRef<HTMLDivElement>(null);
  const file = useRef<HTMLInputElement>(null);
  useEffect(() => {
    let active = true;
    setMounted(true);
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
    };
  }, []);
  async function sample(image: File) {
    setTone(undefined);
    setReading(true);
    setError("");
    setSearched(false);
    try {
      if (!/^image\/(webp|png|jpeg)$/.test(image.type) || image.size > 12 * 1024 * 1024)
        throw Error();
      const bitmap = await createImageBitmap(image, { resizeWidth: 64, resizeHeight: 64 });
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = 64;
      const ctx = canvas.getContext("2d");
      try {
        ctx?.drawImage(bitmap, 0, 0, 64, 64);
      } finally {
        bitmap.close();
      }
      const match = ctx && referenceTone(ctx.getImageData(0, 0, 64, 64).data);
      if (!match) throw Error();
      setTone(match);
    } catch {
      setError("Choose a JPG, PNG or WebP photo under 12 MB, or describe the look instead.");
    } finally {
      setReading(false);
    }
  }
  const results = searched ? findPresets(packs, prompt, tool, free, tone) : [];
  function find() {
    if (!tone && !prompt.trim()) return;
    setSearched(true);
    requestAnimationFrame(() => output.current?.scrollIntoView({ block: "nearest" }));
  }
  return (
    <section className="app-page rk-hub growth">
      <div className="hub-line">
        <Link to="/store" className="hub-plain">
          <ArrowLeft /> Store
        </Link>
        <span className="hub-badge">On-device AI</span>
      </div>
      <header className="hub-hero">
        <span>
          <Sparkles /> AI Preset Finder
        </span>
        <h1>What’s the mood?</h1>
        <p>Describe your edit in English or Hinglish. Match a look from the store.</p>
      </header>
      <form
        className="hub-card hub-form"
        onSubmit={(e) => {
          e.preventDefault();
          find();
        }}
      >
        <label>
          Describe your shot
          <textarea
            rows={2}
            maxLength={300}
            placeholder="Shaadi ki reel ke liye warm golden look…"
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
              disabled={!mounted}
              aria-pressed={prompt === s}
              key={s}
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
        <input
          ref={file}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          aria-label="Reference photo"
          style={{ display: "none" }}
          onChange={(e) => {
            const item = e.target.files?.[0];
            if (item) void sample(item);
            e.target.value = "";
          }}
        />
        <div className="look-photo">
          <button
            type="button"
            disabled={!mounted || reading}
            onClick={() => file.current?.click()}
          >
            {tone ? (
              <>
                <i style={{ background: tone.color }} />
                {tone.name}
              </>
            ) : (
              <>
                <ImagePlus />
                {reading ? "Reading colours…" : "Add a reference photo"}
              </>
            )}
          </button>
          {tone && (
            <button
              aria-label="Remove reference"
              type="button"
              onClick={() => {
                setTone(undefined);
                setSearched(false);
              }}
            >
              <X />
            </button>
          )}
        </div>
        <p className="fineprint">
          Photos stay on your device. The finder compares colours and text with available presets.
        </p>
        {error && <p role="alert">{error}</p>}
        <div className="look-filters">
          <label>
            Editing software
            <select value={tool} onChange={(e) => setTool(e.target.value as Tool | "")}>
              <option value="">Any software</option>
              {Object.entries(software).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </label>
          <label className="hub-check">
            <input type="checkbox" checked={free} onChange={(e) => setFree(e.target.checked)} />{" "}
            Free only
          </label>
        </div>
        {offline && <p role="status">Online listings unavailable. Showing free presets.</p>}
        <button
          type="submit"
          className="hub-primary"
          disabled={loading || reading || (!tone && !prompt.trim())}
        >
          <Sparkles />
          {loading ? "Checking presets…" : "Find my preset"}
        </button>
      </form>
      <div className="hub-stack" ref={output} aria-live="polite">
        {searched &&
          (results.length ? (
            <>
              <h2>Best matches</h2>
              {results.map(({ pack: p }, i) => (
                <Link
                  className="hub-card look-result"
                  key={p.id}
                  to="/product/$productId"
                  params={{ productId: p.id }}
                >
                  <PackArt pack={p} />
                  <div>
                    <small>
                      {i ? "Also try" : "Top match"} · {p.price ? money(p.price) : "Free"}
                    </small>
                    <h3>{p.name}</h3>
                    <p>{p.grade?.detail ?? p.description}</p>
                    <small>{p.tools.map((t) => software[t]).join(" · ")}</small>
                  </div>
                  <ArrowUpRight />
                </Link>
              ))}
            </>
          ) : (
            <article className="hub-card">
              <h2>No close matches</h2>
              <p>
                Try a colour, a different mood or another editor. Only available products are
                included.
              </p>
              <button
                className="hub-secondary"
                onClick={() => {
                  setFree(false);
                  setTool("");
                  setTone(undefined);
                  setPrompt("");
                  setSearched(false);
                }}
              >
                Reset finder
              </button>
            </article>
          ))}
      </div>
    </section>
  );
}
