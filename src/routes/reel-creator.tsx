import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  AudioLines,
  Download,
  Film,
  LoaderCircle,
  Palette,
  Redo2,
  Save,
  Scissors,
  ShieldCheck,
  Subtitles,
  Undo2,
  X,
} from "lucide-react";
import { usePreferences } from "@/lib/app-preferences";
import { ReelStart } from "@/components/ReelStart";
import { readBrief } from "@/lib/reel/brief";
import { ReelPreview } from "@/components/ReelPreview";
import { Clips, Look, Music } from "@/components/ReelTools";
import { ReelCaptions } from "@/components/ReelCaptions";
import { useReel } from "@/hooks/useReel";
import startCss from "../reel-start.css?url";
import css from "../reel-creator.css?url";

export const Route = createFileRoute("/reel-creator")({
  head: () => ({
    meta: [
      { title: "Free AI Reel Creator | PreStore" },
      {
        name: "description",
        content:
          "Edit videos and photos with animated captions, smart cuts and free, watermark-free exports.",
      },
    ],
    links: [
      { rel: "stylesheet", href: css },
      { rel: "stylesheet", href: startCss },
    ],
  }),
  component: ReelCreator,
});

function ReelCreator() {
  const hi = usePreferences().language === "hi";
  const reel = useReel(hi);
  const { clips, busy, result, draft } = reel;
  const open = clips.length > 0;
  const [tab, setTab] = useState("clips");
  const [shot, setShot] = useState(0);
  const index = Math.min(shot, clips.length - 1);
  const [drag, setDrag] = useState(false);
  const picker = useRef<HTMLInputElement>(null);
  const select = () => picker.current?.click();
  const [pending, setPending] = useState<File[]>([]);
  useEffect(() => {
    if (open) setPending([]);
    window.scrollTo({ top: 0, behavior: "instant" });
  }, [open]);
  useEffect(() => {
    if (reel.error) document.querySelector(".rc-warning")?.scrollIntoView({ block: "nearest" });
  }, [reel.error]);
  const addFiles = (files: File[]) => {
    if (!files.length || busy || reel.transcribing) return;
    if (!open) {
      setPending((previous) => [...previous, ...files]);
      return;
    }
    setShot(clips.length);
    setTab("clips");
    void reel.load(files, open);
  };
  const actions = {
    encoding: hi ? "रील बन रही है" : "Rendering reel",
    opening: hi ? "वीडियो खुल रहा है" : "Opening video",
    converting: hi ? "इसी डिवाइस पर वीडियो बदल रहा है" : "Converting video on this device",
    music: hi ? "बीट ढूँढ रहे हैं" : "Finding beats",
    highlights: hi ? "हाइलाइट चुन रहे हैं" : "Picking highlights",
    saving: hi ? "ड्राफ़्ट सेव हो रहा है" : "Updating draft",
    restoring: hi ? "ड्राफ़्ट खुल रहा है" : "Opening draft",
  };
  const problems = {
    opening: hi
      ? "वीडियो नहीं खुला। नए Chrome में H.264 MP4 या WebM आज़माएँ।"
      : "Cannot open this clip. Try H.264 MP4 or WebM in a recent version of Chrome.",
    encoding: hi
      ? "एक्सपोर्ट नहीं हुआ। छोटा वीडियो या 720p आज़माएँ।"
      : "Export failed. Try a shorter clip at 720p in Chrome.",
    music: hi ? "गाना नहीं खुला। MP3 या WAV आज़माएँ।" : "Cannot read this song. Try MP3 or WAV.",
    highlights: hi
      ? "फ्रेम ठीक से नहीं पढ़ सके।"
      : "Could not read enough video frames. Try another clip.",
    saving: hi
      ? "ड्राफ़्ट सेव नहीं हुआ। स्टोरेज जाँचें।"
      : "Could not update the draft. Check device storage.",
    restoring: hi ? "ड्राफ़्ट नहीं खुला।" : "This device could not open the draft.",
    limit: hi
      ? "12 क्लिप और 90 सेकंड तक रखें।"
      : "Keep the timeline within 12 clips and 90 seconds. Trim or remove a clip first.",
    quiet: hi ? "लंबे विराम नहीं मिले।" : "No long pauses detected.",
    uncut: hi ? "तेज़ कट चुनें या बड़ी क्लिप जोड़ें।" : "Try a faster cut pace or a longer clip.",
  };
  const tabs = [
    ["clips", hi ? "क्लिप" : "Clips", Scissors],
    ["style", hi ? "स्टाइल" : "Style", Palette],
    ["audio", hi ? "ऑडियो" : "Audio", AudioLines],
    ["text", hi ? "कैप्शन" : "Captions", Subtitles],
  ] as const;
  const close = () => {
    if (
      !reel.saved &&
      !confirm(hi ? "बिना सेव किए एडिटर बंद करें?" : "Close this edit and discard unsaved changes?")
    )
      return;
    reel.close();
    setTab("clips");
    setShot(0);
  };

  return (
    <div
      className={open ? "app-page rc" : "app-page rc rc-start"}
      onDragOver={(e) => {
        e.preventDefault();
        if (!busy) setDrag(true);
      }}
      onDragLeave={() => setDrag(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDrag(false);
        addFiles(Array.from(e.dataTransfer.files));
      }}
    >
      {open && (
        <>
          <div className="rc-top">
            <Link
              to="/ai-studio"
              onClick={(event) => {
                if (
                  open &&
                  !reel.saved &&
                  !result &&
                  !confirm(
                    hi
                      ? "बिना सेव किए एडिटर बंद करें?"
                      : "Leave this edit and discard unsaved changes?",
                  )
                )
                  event.preventDefault();
              }}
            >
              <ArrowLeft /> AI Studio
            </Link>
            <small>
              <ShieldCheck />
              {hi ? "वीडियो आपके डिवाइस पर रहता है" : "Video stays on your device"}
            </small>
          </div>
          <header>
            <h1>AI Reel Creator</h1>
            <span>{reel.options.format}</span>
            <div className="rc-history">
              <button
                title={hi ? "वापस" : "Undo"}
                aria-label="Undo"
                disabled={!!busy || reel.transcribing || !reel.canUndo}
                onClick={() => {
                  setShot(0);
                  reel.go("undo");
                }}
              >
                <Undo2 />
              </button>
              <button
                title={hi ? "फिर लागू करें" : "Redo"}
                aria-label="Redo"
                disabled={!!busy || reel.transcribing || !reel.canRedo}
                onClick={() => {
                  setShot(0);
                  reel.go("redo");
                }}
              >
                <Redo2 />
              </button>
              <button
                title={hi ? "बंद करें" : "Close edit"}
                aria-label="Close edit"
                disabled={!!busy}
                onClick={close}
              >
                <X />
              </button>
            </div>
          </header>
        </>
      )}
      <input
        type="file"
        hidden
        multiple
        aria-label="Choose videos or photos"
        accept="video/*,.mp4,.webm,.mov,.mkv,.ts,.m4v,.mts,.m2ts,.ogv,.avi,.wmv,.flv,.3gp,.3g2,.mpg,.mpeg,.hevc,.h265,.h264,image/jpeg,image/png,image/webp,image/avif"
        ref={picker}
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []);
          e.target.value = "";
          addFiles(files);
        }}
      />
      {reel.error && (
        <div className="rc-warning rc-row" role="alert">
          <span style={{ overflowWrap: "anywhere" }}>
            {reel.error === "opening" && reel.openingFile && <bdi>{reel.openingFile} · </bdi>}
            {problems[reel.error]}
          </span>
          <button aria-label="Dismiss" onClick={reel.dismiss}>
            <X />
          </button>
        </div>
      )}
      {clips.some((c) => c.audioUnavailable) && (
        <p className="rc-warning" role="alert">
          {hi
            ? "एक क्लिप की आवाज़ नहीं पढ़ पाए। एक्सपोर्ट में वह आवाज़ नहीं होगी।"
            : "A clip has unsupported audio. Its original sound will be missing."}
        </p>
      )}
      {!open ? (
        <ReelStart
          hi={hi}
          reel={reel}
          pending={pending}
          change={setPending}
          drag={drag}
          choose={select}
          demo={(id) => {
            setTab("style");
            void reel.load(null, false, { ...readBrief(""), template: id });
          }}
        />
      ) : (
        <div className={"rc-layout" + (drag ? " rc-drag" : "")}>
          <div className="rc-stage">
            <ReelPreview reel={reel} select={setShot} add={select} />
            <div className="rc-export">
              <select
                aria-label="Resolution"
                disabled={!!busy}
                value={reel.resolution}
                onChange={(e) => reel.resize(+e.target.value === 1080 ? 1080 : 720)}
              >
                <option value="720">720p</option>
                <option value="1080">1080p</option>
              </select>
              {result ? (
                <a href={result.url} download={result.file.name} className="rc-action">
                  <Download />
                  {hi ? "डाउनलोड" : "Download"} {result.file.type.split("/")[1].toUpperCase()}
                </a>
              ) : (
                <button
                  className="rc-action"
                  disabled={!!busy || reel.transcribing}
                  onClick={reel.encode}
                >
                  <Film />
                  {hi ? "एक्सपोर्ट करें" : "Export reel"}
                </button>
              )}
            </div>
            {reel.transcribing && (
              <div className="rc-file" role="status">
                <LoaderCircle className="rc-spin" />
                <span>
                  {reel.status === "loading"
                    ? hi
                      ? "मॉडल लोड हो रहा है"
                      : "Loading model"
                    : hi
                      ? "सबटाइटल बन रहे हैं"
                      : "Transcribing"}
                  {reel.status === "loading" && reel.progress > 0 && " " + reel.progress + "%"}
                </span>
                <button onClick={reel.stopSpeech}>{hi ? "छोड़ें" : "Skip"}</button>
              </div>
            )}
            {result && (
              <p role="status">
                {hi ? "वीडियो तैयार है" : "Ready to save"} ·{" "}
                {(result.file.size / 1000000).toFixed(1)} MB
              </p>
            )}

            {reel.status === "failed" && (
              <p role="alert">
                {hi
                  ? "सबटाइटल नहीं बने। कैप्शन टैब खोलें।"
                  : "Auto-captions unavailable. Open Captions to retry or type."}
              </p>
            )}
          </div>
          <fieldset disabled={!!busy} className="rc-panel">
            <div className="rc-tabs" role="group" aria-label={hi ? "टूल" : "Editing tools"}>
              {tabs.map(([name, title, Icon]) => (
                <button key={name} aria-pressed={tab === name} onClick={() => setTab(name)}>
                  <Icon />
                  {title}
                </button>
              ))}
            </div>
            {tab === "clips" && (
              <Clips reel={reel} hi={hi} index={index} select={setShot} add={select} />
            )}
            {tab === "style" && <Look reel={reel} hi={hi} />}
            {tab === "audio" && <Music reel={reel} hi={hi} />}
            {tab === "text" && <ReelCaptions reel={reel} hi={hi} />}
            <div className="rc-save">
              <button
                disabled={reel.transcribing || reel.saved}
                onClick={() => {
                  if (
                    !draft ||
                    confirm(
                      hi
                        ? "इस ब्राउज़र का पुराना ड्राफ़्ट बदलें?"
                        : "Replace the saved draft in this browser?",
                    )
                  )
                    void reel.save();
                }}
              >
                <Save />
                {reel.saved
                  ? hi
                    ? "सेव हो गया"
                    : "Saved"
                  : hi
                    ? "ड्राफ़्ट सेव करें"
                    : "Save draft"}
              </button>
              <small>
                {hi
                  ? "वीडियो और एडिट सिर्फ़ इस ब्राउज़र में सेव होंगे।"
                  : "Saves media and edits in this browser only."}
              </small>
            </div>
          </fieldset>
        </div>
      )}
      {busy && (
        <div className="rc-busy" role="status">
          <LoaderCircle className="rc-spin" />
          <div>
            {actions[busy]} {reel.progress > 0 && reel.progress + "%"}
            <progress max={100} value={reel.progress || undefined} />
          </div>
          {busy !== "saving" && <button onClick={reel.cancel}>{hi ? "रोकें" : "Cancel"}</button>}
        </div>
      )}
    </div>
  );
}
