import { Link } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import {
  ArrowRight,
  ArrowLeft,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clapperboard,
  FolderOpen,
  Paperclip,
  Pause,
  Play,
  Plus,
  ShieldCheck,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import { templateIds, templates, type TemplateId } from "@/lib/reel/templates";
import { MAX_CLIPS } from "@/lib/reel/timeline";
import { MAX_SECONDS } from "@/lib/reel/plan";
import { readBrief } from "@/lib/reel/brief";
import type { Reel } from "@/hooks/useReel";
import { MotionPicker, ReelArt } from "./ReelTemplates";
import { LanguagePicker } from "./ReelCaptions";

type Props = {
  reel: Reel;
  hi: boolean;
  choose: () => void;
  pending: File[];
  change: (files: File[]) => void;
  demo: (id: TemplateId) => void;
  drag: boolean;
};
const fan: TemplateId[] = ["tiles", "cozy", "house", "tour", "sequence", "strategist", "aura"];
const examples = [
  'Travel, 9:16, warm, title "Weekend trip"',
  "Podcast, Hinglish captions, 4:5, clean",
  "Gaming, 16:9, fast cuts, no captions",
  'Cinematic, square, outro "See you soon"',
];

function jump(id: string) {
  document.getElementById(id)?.scrollIntoView({
    block: "start",
    behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth",
  });
}

export function ReelStart({ reel, hi, choose, pending, change, demo, drag }: Props) {
  const { choice, setChoice } = reel;
  const [text, updateText] = useState("");
  const [override, setOverride] = useState<TemplateId>();
  const setText = (value: string) => {
    updateText(value);
    setOverride(undefined);
  };
  const [playing, setPlaying] = useState(false);
  const [watch, setWatch] = useState<TemplateId | null>(null);
  const [paused, setPaused] = useState(false);
  const [filter, setFilter] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);
  const brief = readBrief(text);
  if (override && brief.template) {
    brief.tags = brief.tags.map((tag) =>
      tag === templates[brief.template!].name ? templates[override].name : tag,
    );
    brief.template = override;
  }
  const selected = brief.template ?? choice;
  const active = templates[selected];
  const total = templateIds.length;
  const tooMany = pending.length > MAX_CLIPS;
  const downloadSize =
    (brief.language ?? reel.language) === "auto"
      ? 130
      : (brief.language ?? reel.language) === "hindi"
        ? 87
        : 67;
  const matches = templateIds.filter((id) => {
    const item = templates[id];
    return [item.name, item.use, item.useHi]
      .join(" ")
      .toLowerCase()
      .includes(filter.trim().toLowerCase());
  });
  useEffect(() => {
    setPlaying(!matchMedia("(prefers-reduced-motion: reduce)").matches);
  }, []);
  useEffect(() => {
    if (pending.length) jump("reel-compose");
  }, [pending.length]);
  useEffect(() => {
    if (watch) {
      dialog.current?.showModal();
      setPaused(false);
    }
  }, [watch]);
  function select(id: TemplateId) {
    setOverride(id);
    setChoice(id);
    dialog.current?.close();
    jump("reel-compose");
  }
  function move(delta: number) {
    if (watch) setWatch(templateIds[(templateIds.indexOf(watch) + delta + total) % total]);
  }
  const openDemo = (id: TemplateId) => {
    setChoice(id);
    dialog.current?.close();
    demo(id);
  };
  const lower = hi ? "स्टाइल देखें" : "Editing styles";
  const how = hi ? "कैसे काम करता है" : "How it works";
  const start = hi ? "रील बनाएँ" : "Create a reel";
  const action = hi ? "आज़माएँ" : "Try it";
  const free = hi
    ? "मुफ़्त · कोई क्रेडिट या वॉटरमार्क नहीं"
    : "Free exports · No credits or watermark";
  const filesLabel = hi ? "वीडियो या फ़ोटो चुनें" : "Choose videos or photos";
  const loading = !!reel.busy;
  return (
    <div className="rs">
      <nav aria-label="Reel Creator">
        <Link to="/ai-studio" className="rs-brand" title="AI Studio">
          <ArrowLeft />
          <Clapperboard fill="currentColor" />
          PreStore
        </Link>
        <div>
          <button onClick={() => jump("reel-guide")}>{how}</button>
          <button onClick={() => jump("reel-styles")}>{lower}</button>
          <button onClick={() => jump("reel-free")}>{hi ? "कीमत" : "Pricing"}</button>
        </div>
        <button className="rs-nav-cta" onClick={() => jump("reel-compose")}>
          {hi ? "मुफ़्त बनाएँ" : "Start for free"}
        </button>
      </nav>
      <section className="rs-hero">
        <h1>
          {hi ? (
            <>
              अपने वीडियो को दें
              <br />
              अपना अंदाज़।
            </>
          ) : (
            <>
              Turn your footage
              <br />
              into a <em>finished reel.</em>
            </>
          )}
        </h1>
        <p>
          {hi
            ? "स्टाइल चुनें, कैप्शन लगाएँ और फ़ोन पर ही एक्सपोर्ट करें।"
            : "Pick a style, add animated captions and export on your device."}
        </p>
        <div className="rs-actions">
          <button
            className="rs-primary"
            disabled={loading}
            onClick={pending.length ? () => jump("reel-compose") : choose}
          >
            {start} <ArrowRight />
          </button>
          <button className="rs-alt" onClick={() => jump("reel-styles")}>
            {hi ? "सभी स्टाइल" : "Explore " + total + " styles"}
          </button>
        </div>
        <small>{free}</small>
        <div className="rs-fan" aria-label="Featured styles">
          {fan.map((id, i) => {
            const item = templates[id];
            const center = i === 3;
            return (
              <button
                key={id}
                className={"rs-card rs-card-" + i}
                aria-label={(hi ? "प्रीव्यू " : "Preview ") + item.name}
                onClick={() => setWatch(id)}
              >
                <ReelArt
                  id={id}
                  hi={hi}
                  playing={center && playing && !watch && !loading}
                  large={center}
                />
              </button>
            );
          })}
          <button
            className="rs-toggle"
            onClick={() => setPlaying(!playing)}
            aria-label={playing ? "Pause preview" : "Play preview"}
          >
            {playing ? <Pause /> : <Play />}
          </button>
          <button
            className="rs-suggestion"
            onClick={() => {
              setText(examples[0]);
              jump("reel-compose");
            }}
          >
            <Sparkles />
            {hi ? "ट्रैवल रील, वार्म लुक" : "Travel reel, warm tones"}
            <ArrowRight />
          </button>
        </div>
      </section>
      <section id="reel-compose" className={"rs-composer" + (drag ? " rs-drop" : "")}>
        <h2>
          {hi ? "चुना हुआ स्टाइल" : "Try"}{" "}
          <label>
            {active.name}
            <ChevronDown />
            <select
              value={selected}
              aria-label="Editing style"
              onChange={(e) => select(e.target.value as TemplateId)}
            >
              {templateIds.map((id) => (
                <option value={id} key={id}>
                  {templates[id].name}
                </option>
              ))}
            </select>
          </label>
          {!hi && " on your footage."}
        </h2>
        <fieldset disabled={loading} className="rs-box">
          {!pending.length ? (
            <button className="rs-import" onClick={choose}>
              <span>
                <ReelArt id={selected} hi={hi} />
                <i>
                  <Plus />
                </i>
              </span>
              <strong>{filesLabel}</strong>
              <small>{hi ? "फ़ाइल यहाँ भी छोड़ सकते हैं" : "or drop your files here"}</small>
            </button>
          ) : (
            <div className="rs-queue">
              {pending.map((file, i) => (
                <div key={i}>
                  <b>{i + 1}</b>
                  <span>{file.name}</span>
                  <small>{(file.size / 1e6).toFixed(1)} MB</small>
                  <button
                    onClick={() => change(pending.filter((_, n) => n !== i))}
                    aria-label={"Remove " + file.name}
                  >
                    <X />
                  </button>
                </div>
              ))}
            </div>
          )}
          <textarea
            value={text}
            maxLength={240}
            rows={2}
            aria-label="Editing instructions"
            onChange={(e) => setText(e.target.value)}
            placeholder={
              hi
                ? 'जैसे 9:16, warm, title "मेरी कहानी"'
                : "Try “9:16, warm, Hinglish captions” or add a title in quotes"
            }
          />
          {text.trim() && (
            <div className="rs-tags" role="status">
              {brief.tags.length ? (
                brief.tags.map((tag, i) => <span key={i}>{tag}</span>)
              ) : (
                <small>
                  {hi ? "नीचे से कोई उदाहरण चुनें।" : "No matching commands. Try an example below."}
                </small>
              )}
              <button
                className="rs-clear"
                aria-label="Clear instructions"
                onClick={() => setText("")}
              >
                <X />
              </button>
            </div>
          )}
          <div className="rs-row">
            <button aria-label="Attach media" onClick={choose}>
              <Paperclip />
            </button>
            <button className="rs-picked" onClick={() => setWatch(selected)}>
              <Play fill="currentColor" />
              {active.name}
            </button>
            <button
              className="rs-primary"
              disabled={tooMany}
              onClick={() => {
                if (!pending.length) {
                  choose();
                  return;
                }
                setChoice(selected);
                void reel.load(pending, false, brief);
              }}
            >
              {!pending.length ? (hi ? "फ़ाइल चुनें" : "Add media") : start}
              <ArrowRight />
            </button>
          </div>
          {tooMany && (
            <p role="alert">
              {hi
                ? "अधिकतम 12 फ़ाइल चुनें।"
                : "Keep up to 12 files. Remove extra files to continue."}
            </p>
          )}
        </fieldset>
        <div className="rs-settings">
          <small>
            {hi ? "अधिकतम" : "Up to"} {MAX_CLIPS} {hi ? "क्लिप" : "clips"} · {MAX_SECONDS}s · MP4,
            MOV, WebM, MKV, AVI, JPG, PNG
          </small>
          <details>
            <summary>
              {hi ? "एडिट सेटिंग और उदाहरण" : "Edit settings & examples"} <ChevronDown />
            </summary>
            <p>
              {hi
                ? "सिर्फ़ दिख रहे टैग लागू होंगे।"
                : "Only the tags shown above are applied. They override these defaults."}
            </p>
            <div className="rs-examples">
              {examples.map((example) => (
                <button key={example} onClick={() => setText(example)}>
                  {example}
                </button>
              ))}
            </div>
            <MotionPicker reel={reel} hi={hi} />
            <label className="rc-row">
              {hi ? "ऑटो कैप्शन" : "Auto subtitles"}
              <input
                type="checkbox"
                checked={reel.auto}
                onChange={(e) => reel.setAuto(e.target.checked)}
              />
            </label>
            {reel.auto && <LanguagePicker hi={hi} reel={reel} />}
            <label className="rc-row">
              {hi ? "स्मार्ट कट" : "Smart cut on import"}
              <input
                type="checkbox"
                checked={reel.quick}
                onChange={(e) => reel.setQuick(e.target.checked)}
              />
            </label>
            {reel.quick && (
              <p>
                {hi
                  ? "बीट पर हाइलाइट चुनें।"
                  : "Pick four-beat highlights. Undo to recover the full selection."}
              </p>
            )}
          </details>
          {(brief.options.captions ?? reel.auto) && (
            <small>
              {hi
                ? "ऑटो कैप्शन के लिए पहले मॉडल डाउनलोड होगा"
                : "Auto captions download a speech model the first time"}{" "}
              (~{downloadSize} MB).
            </small>
          )}
          <div className="rs-foot">
            <span>
              <ShieldCheck />
              {hi ? "फ़ाइल आपके डिवाइस पर रहेगी" : "Media stays on this device"}
            </span>
            <button disabled={loading} onClick={() => openDemo(selected)}>
              <Play />
              {hi ? "डेमो आज़माएँ" : "Try demo"}
            </button>
          </div>
          {reel.draft && (
            <div className="rs-foot">
              <button disabled={loading} onClick={reel.restore}>
                <FolderOpen />
                {hi ? "ड्राफ़्ट खोलें" : "Resume draft"}
              </button>
              <button
                disabled={loading}
                aria-label="Delete draft"
                onClick={() => {
                  if (confirm(hi ? "ड्राफ़्ट हटाएँ?" : "Delete the saved draft?"))
                    void reel.erase();
                }}
              >
                <Trash2 />
              </button>
            </div>
          )}
        </div>
      </section>
      <section className="rs-gallery" id="reel-styles">
        <h2>{hi ? "अपने वीडियो का स्टाइल चुनें।" : "Your footage. Your style."}</h2>
        <p>
          {hi
            ? "चलाकर देखें या अपनी क्लिप पर लगाएँ।"
            : "Preview a template or try it on your own clips."}
        </p>
        <input
          type="search"
          aria-label="Find a style"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          placeholder={hi ? "स्टाइल खोजें" : "Search styles, travel, gaming…"}
        />
        <div className="rs-grid">
          {matches.map((id) => (
            <article key={id}>
              <button
                className="rs-poster"
                aria-label={"Watch " + templates[id].name}
                onClick={() => setWatch(id)}
              >
                <ReelArt id={id} hi={hi} large />
                <i>
                  <Play fill="currentColor" />
                </i>
              </button>
              <div>
                <strong>{templates[id].name}</strong>
                <button aria-label={"Try " + templates[id].name} onClick={() => select(id)}>
                  {action}
                  <ArrowRight />
                </button>
              </div>
              <small>{hi ? templates[id].useHi : templates[id].use}</small>
            </article>
          ))}
        </div>
        {!matches.length && (
          <button className="rs-alt" onClick={() => setFilter("")}>
            {hi ? "सभी स्टाइल देखें" : "Show all styles"}
          </button>
        )}
      </section>
      <section id="reel-guide" className="rs-guide">
        <h2>{how}</h2>
        <details>
          <summary>
            {hi ? "कौन-सी फ़ाइल चलेगी?" : "Which files can I edit?"}
            <Plus />
          </summary>
          <p>
            {hi
              ? "वीडियो और फ़ोटो साथ लगाएँ। HEVC और AVI जैसे वीडियो सीधे न खुलें तो इसी डिवाइस पर पहले 90 सेकंड बदलने की कोशिश होगी। इसमें समय और मेमोरी लग सकती है। पुराने फ़ोन पर H.264 MP4 और 720p आज़माएँ।"
              : "Mix videos and photos. Photos start at 3 seconds. If a clip such as HEVC or AVI won't open, the editor tries to convert the first 90 seconds on your device. This needs extra time and memory. For best results use H.264 MP4 or WebM in a browser with WebCodecs."}
          </p>
        </details>
        <details>
          <summary>
            {hi ? "लंबे वीडियो की रील कैसे बनाएँ?" : "Can I use a long recording?"}
            <Plus />
          </summary>
          <p>
            {hi
              ? "पहले 90 सेकंड तक खुलेंगे। दूसरा हिस्सा चुनने के लिए क्लिप काटें।"
              : "Each project fits up to 90 seconds. Import starts at the beginning and divides available time among the clips. Use Trim clip to select a later section. Auto cut picks highlights from the selection."}
          </p>
        </details>
        <details>
          <summary>
            {hi ? "कैप्शन कैसे बदलें?" : "How do captions work?"}
            <Plus />
          </summary>
          <p>
            {hi
              ? "डिवाइस पर अंग्रेज़ी और रोमन हिन्दी कैप्शन बनते हैं। खुद लिख सकते हैं या SRT और VTT खोल सकते हैं।"
              : "Speech recognition runs on your device for English and Roman Hindi. Check the timing in Captions, import SRT or WebVTT, or type a script in your own language."}
          </p>
        </details>
        <details>
          <summary>
            {hi ? "एक्सपोर्ट और ड्राफ़्ट" : "How do I save my edit?"}
            <Plus />
          </summary>
          <p>
            {hi
              ? "इसी ब्राउज़र में ड्राफ़्ट सेव करें या 720p और 1080p में एक्सपोर्ट करें।"
              : "Save a draft in this browser or export at 720p or 1080p. Download an MP4 when H.264 encoding is available, otherwise a WebM on supported devices."}
          </p>
        </details>
      </section>
      <section className="rs-free" id="reel-free">
        <h2>{hi ? "हर रील मुफ़्त।" : "Every reel is free."}</h2>
        <p>
          {hi ? "सभी स्टाइल और एक्सपोर्ट" : "All " + total + " styles and exports"} · ₹0 ·{" "}
          {hi ? "कोई क्रेडिट नहीं" : "0 credits"}
        </p>
        <button className="rs-primary" onClick={() => jump("reel-compose")}>
          {start}
          <ArrowRight />
        </button>
      </section>
      <dialog
        ref={dialog}
        aria-label="Style preview"
        onClose={() => setWatch(null)}
        onClick={(e) => {
          if (e.target === e.currentTarget) e.currentTarget.close();
        }}
      >
        {watch && (
          <div className="rs-modal">
            <div className="rs-row">
              <strong>{templates[watch].name}</strong>
              <button aria-label="Close preview" onClick={() => dialog.current?.close()}>
                <X />
              </button>
            </div>
            <button
              className="rs-movie"
              onClick={() => setPaused(!paused)}
              aria-label={paused ? "Play style" : "Pause style"}
            >
              <ReelArt id={watch} hi={hi} large playing={!paused} level={reel.level} />
              <i>{paused ? <Play /> : <Pause />}</i>
            </button>
            <div className="rs-row">
              <button aria-label="Previous style" onClick={() => move(-1)}>
                <ChevronLeft />
              </button>
              <button className="rs-primary" onClick={() => select(watch)}>
                {hi ? "स्टाइल लगाएँ" : "Use this style"}
                <ArrowRight />
              </button>
              <button aria-label="Next style" onClick={() => move(1)}>
                <ChevronRight />
              </button>
            </div>
          </div>
        )}
      </dialog>
    </div>
  );
}
