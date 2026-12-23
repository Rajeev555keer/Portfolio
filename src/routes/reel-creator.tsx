import { createFileRoute, Link } from "@tanstack/react-router";
import { useRef, useState } from "react";
import {
  ArrowLeft,
  AudioLines,
  Check,
  ChevronDown,
  Clapperboard,
  Download,
  Film,
  FileVideo,
  LoaderCircle,
  Music2,
  Play,
  Scissors,
  ShieldCheck,
  Sparkles,
  Subtitles,
  Upload,
  WandSparkles,
} from "lucide-react";
import { usePreferences } from "@/lib/app-preferences";
import { ReelPreview } from "@/components/ReelPreview";
import { useReel, type Reel } from "@/hooks/useReel";
import { styles, clock, MAX_SECONDS, type Style } from "@/lib/reel/plan";
import type { Clip } from "@/lib/reel/media";
import type { Language } from "@/lib/reel/transcribe";
import css from "../reel-creator.css?url";

export const Route = createFileRoute("/reel-creator")({
  head: () => ({
    meta: [{ title: "AI Reel Creator | PreStore" }],
    links: [{ rel: "stylesheet", href: css }],
  }),
  component: ReelCreator,
});

function RangeEditor({ clip, reel, hi }: { clip: Clip; reel: Reel; hi: boolean }) {
  const [from, setFrom] = useState(String(+clip.start.toFixed(2)));
  const [length, setLength] = useState(String(+clip.duration.toFixed(2)));
  const valid =
    !!from &&
    +from >= 0 &&
    +length >= 0.2 &&
    +length <= MAX_SECONDS &&
    +length + +from <= clip.total + 0.01;
  return (
    <details className="rc-section">
      <summary>
        <Scissors /> {hi ? "क्लिप काटें" : "Trim clip"}{" "}
        <small>
          {clock(clip.start)} – {clock(clip.start + clip.duration)}
        </small>
        <ChevronDown />
      </summary>
      <div className="rc-inline">
        <label>
          {hi ? "शुरू (सेकंड)" : "Start (s)"}
          <input
            type="number"
            min="0"
            max={clip.total}
            step=".1"
            value={from}
            onChange={(e) => setFrom(e.target.value)}
          />
        </label>
        <label>
          {hi ? "लंबाई (सेकंड)" : "Length (s)"}
          <input
            type="number"
            min=".2"
            max={MAX_SECONDS}
            step=".1"
            value={length}
            onChange={(e) => setLength(e.target.value)}
          />
        </label>
        <button disabled={!valid} onClick={() => reel.load(clip.file, +from, +length, true)}>
          {hi ? "लागू करें" : "Apply"}
        </button>
      </div>
      <p>
        {hi ? "कुल समय" : "Source length"} {clip.total.toFixed(1)}s ·{" "}
        {hi ? "नया हिस्सा चुनने पर सबटाइटल रीसेट होंगे।" : "Applying a new range resets subtitles."}
      </p>
    </details>
  );
}

function LanguagePicker({ reel, hi }: { reel: Reel; hi: boolean }) {
  return (
    <select
      aria-label={hi ? "आवाज़ की भाषा" : "Spoken language"}
      disabled={reel.transcribing}
      value={reel.language}
      onChange={(e) => reel.setLanguage(e.target.value as Language)}
    >
      <option value="auto">{hi ? "हिन्दी या अंग्रेज़ी" : "Auto · Hindi / English"}</option>
      <option value="hindi">{hi ? "हिन्दी · रोमन लिपि" : "Hindi · Hinglish"}</option>
      <option value="english">English</option>
    </select>
  );
}

function Captions({ reel, hi }: { reel: Reel; hi: boolean }) {
  const messages = {
    demo: hi
      ? "डेमो के लिए लिखी गई लाइनें बदल सकते हैं।"
      : "Edit these example lines to try a different caption.",
    idle: hi ? "बोलने की भाषा चुनें या खुद लिखें।" : "Detect speech or type your own lines.",
    loading: hi ? "स्पीच मॉडल लोड हो रहा है" : "Loading speech model",
    listening: hi ? "आवाज़ से सबटाइटल बन रहे हैं…" : "Transcribing on this device…",
    silent: hi
      ? "आवाज़ नहीं मिली। नीचे खुद लिखें।"
      : "No audio detected. Add your own lines below.",
    empty: hi
      ? "बोली समझ नहीं आई। भाषा चुनें या खुद लिखें।"
      : "No speech found. Select a language or type below.",
    failed: hi
      ? "मॉडल नहीं चला। इंटरनेट जाँचें या खुद लिखें।"
      : "Auto-captions unavailable. Check your connection, retry or type below.",
    done: hi ? "एक्सपोर्ट से पहले शब्द जाँचें।" : "Check the words before exporting.",
  };
  return (
    <section className="rc-section">
      <div className="rc-row">
        <h2>
          <Subtitles /> {hi ? "एनिमेटेड सबटाइटल" : "Animated subtitles"}
        </h2>
        <input
          type="checkbox"
          aria-label="Animated subtitles"
          checked={reel.options.captions}
          onChange={(e) => {
            if (!e.target.checked) reel.stopSpeech();
            reel.setAuto(e.target.checked);
            reel.edit({ captions: e.target.checked });
          }}
        />
      </div>
      {reel.options.captions && (
        <>
          <p role="status">
            {messages[reel.status]}{" "}
            {reel.status === "loading" && reel.progress > 0 && reel.progress + "%"}
          </p>
          {reel.clip?.audio && (
            <div className="rc-inline">
              <LanguagePicker reel={reel} hi={hi} />
              {reel.transcribing ? (
                <button onClick={reel.stopSpeech}>{hi ? "रोकें" : "Stop"}</button>
              ) : (
                <button onClick={() => reel.recognize(reel.clip!.audio!)}>
                  <WandSparkles />
                  {hi ? "फिर से बनाएँ" : "Transcribe"}
                </button>
              )}
            </div>
          )}
          <textarea
            aria-label="Subtitle text"
            disabled={reel.transcribing}
            value={reel.script}
            rows={3}
            maxLength={2500}
            placeholder={hi ? "हर लाइन में एक वाक्य लिखें" : "One caption per line"}
            onChange={(e) => reel.changeScript(e.target.value)}
          />
          <p>
            {hi
              ? "लाइनें जोड़ने या हटाने पर समय बराबर बँटेगा।"
              : "Adding or removing lines redistributes the timing evenly."}
          </p>
        </>
      )}
    </section>
  );
}

function Controls({ reel, clip, hi }: { reel: Reel; clip: Clip; hi: boolean }) {
  const { options, edit } = reel;
  return (
    <>
      {clip.total > MAX_SECONDS && (
        <p className="rc-warning">
          {hi ? "वीडियो का चुना हिस्सा" : "Selected range"} {clock(clip.start)} –{" "}
          {clock(clip.start + clip.duration)} / {clock(clip.total)}
        </p>
      )}
      {clip.audioUnavailable && (
        <p className="rc-warning" role="alert">
          {hi
            ? "इस फ़ाइल की आवाज़ नहीं पढ़ पाए। एक्सपोर्ट में मूल आवाज़ नहीं होगी।"
            : "This audio format could not be read. Export will omit the original sound."}
        </p>
      )}
      <RangeEditor
        key={clip.start + "-" + clip.duration + "-" + clip.file.name}
        clip={clip}
        reel={reel}
        hi={hi}
      />
      <section className="rc-section">
        <h2>
          <Sparkles /> {hi ? "रील स्टाइल" : "Reel style"}
        </h2>
        <div className="rc-styles">
          {(Object.keys(styles) as Style[]).map((id) => {
            const theme = styles[id];
            return (
              <button
                key={id}
                aria-pressed={options.style === id}
                onClick={() => edit({ style: id })}
              >
                <span
                  style={{
                    background: "linear-gradient(115deg," + theme.accent + "," + theme.end + ")",
                  }}
                >
                  {options.style === id && <Check />}
                </span>
                {theme.name}
                <small>{theme.bpm} BPM</small>
              </button>
            );
          })}
        </div>
        <input
          className="rc-title"
          type="text"
          maxLength={40}
          aria-label="Opening title"
          placeholder={hi ? "शुरुआत का टाइटल (वैकल्पिक)" : "Opening title (optional)"}
          value={options.title}
          onChange={(e) => edit({ title: e.target.value, motion: true })}
        />
        <label className="rc-row">
          {hi ? "फ्रेम" : "Framing"}
          <select
            value={options.fit}
            onChange={(e) => edit({ fit: e.target.value === "fit" ? "fit" : "fill" })}
          >
            <option value="fill">{hi ? "फुल स्क्रीन" : "Fill screen"}</option>
            <option value="fit">{hi ? "पूरा वीडियो" : "Fit entire video"}</option>
          </select>
        </label>
        {(
          [
            ["cards", hi ? "SaaS एनिमेशन" : "SaaS animations"],
            ["motion", hi ? "मोशन ग्राफ़िक्स" : "Motion graphics"],
            ["transitions", hi ? "बीट पर ट्रांज़िशन" : "Beat-sync transitions"],
          ] as const
        ).map(([key, label]) => (
          <label className="rc-row" key={key}>
            {label}
            <input
              type="checkbox"
              checked={options[key]}
              onChange={(e) => edit({ [key]: e.target.checked })}
            />
          </label>
        ))}
      </section>
      <Captions reel={reel} hi={hi} />
      <section className="rc-section">
        <h2>
          <AudioLines /> {hi ? "ऑडियो मिक्स" : "Audio mix"}
        </h2>
        {(
          [
            ["original", hi ? "मूल आवाज़" : "Original audio"],
            ["music", hi ? "बैकग्राउंड म्यूज़िक" : "Background music"],
            ["effects", hi ? "साउंड इफ़ेक्ट" : "Sound effects"],
          ] as const
        ).map(([key, label]) =>
          key === "original" && !clip.audio ? null : (
            <label className="rc-volume" key={key}>
              {label}
              <input
                type="range"
                min="0"
                max="100"
                value={options[key]}
                onChange={(e) => edit({ [key]: +e.target.value })}
              />
              <output>{options[key]}%</output>
            </label>
          ),
        )}
      </section>
    </>
  );
}

function ReelCreator() {
  const reel = useReel();
  const hi = usePreferences().language === "hi";
  const { clip, busy, result } = reel;
  const downloadSize = reel.language === "hindi" ? 87 : reel.language === "english" ? 67 : 130;
  const picker = useRef<HTMLInputElement>(null);
  const select = () => picker.current?.click();
  const [drag, setDrag] = useState(false);
  const buttonText =
    busy === "encoding"
      ? hi
        ? "रील बन रही है"
        : "Rendering reel"
      : hi
        ? "वीडियो खुल रहा है"
        : "Opening video";
  return (
    <div
      className="app-page rc"
      onDragOver={(e) => {
        e.preventDefault();
        if (!busy) setDrag(true);
      }}
      onDragLeave={() => setDrag(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDrag(false);
        const file = e.dataTransfer.files[0];
        if (!busy && file) void reel.load(file);
      }}
    >
      <div className="rc-top">
        <Link to="/ai-studio">
          <ArrowLeft /> AI Studio
        </Link>
        <small>
          <ShieldCheck />
          {hi ? "वीडियो आपके डिवाइस पर रहता है" : "Video stays on your device"}
        </small>
      </div>
      <header>
        <h1>AI Reel Creator</h1>
        <span>9:16</span>
      </header>
      <input
        type="file"
        hidden
        accept="video/*,.mp4,.webm,.mov"
        ref={picker}
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) void reel.load(file);
        }}
      />
      {reel.error && (
        <p className="rc-warning" role="alert">
          {reel.error === "open"
            ? hi
              ? "वीडियो नहीं खुला। नए Chrome में H.264 MP4 या WebM आज़माएँ।"
              : "Cannot open this clip. Try an H.264 MP4 or WebM in a recent version of Chrome."
            : hi
              ? "एक्सपोर्ट नहीं हुआ। Chrome में छोटा वीडियो और 720p आज़माएँ।"
              : "Export failed. Try a shorter clip at 720p in a recent version of Chrome."}
        </p>
      )}
      <div className={"rc-layout" + (drag ? " rc-drag" : "")}>
        {clip ? (
          <div className="rc-stage">
            <ReelPreview
              clip={clip}
              options={reel.options}
              cues={reel.cues}
              soundtrack={reel.soundtrack}
              disabled={!!busy}
            />
            <div className="rc-file">
              <FileVideo />
              <span>{clip.file.name}</span>
              <button disabled={!!busy} onClick={select}>
                {hi ? "बदलें" : "Replace"}
              </button>
            </div>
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
          </div>
        ) : (
          <button
            className="rc-cover"
            disabled={!!busy}
            onClick={() => reel.load(null)}
            aria-label="Try demo"
          >
            <span className="rc-demo">
              <Play /> {hi ? "डेमो आज़माएँ" : "Try demo"} · 0:06
            </span>
            <span className="rc-word">
              Golden
              <br />
              <em>hour.</em>
            </span>
            <span className="rc-wave" aria-hidden="true">
              {Array.from({ length: 36 }, (_, i) => (
                <i
                  key={i}
                  style={{
                    height: 6 + Math.round(Math.abs(Math.sin(i * 1.9) * Math.cos(i * 0.24)) * 23),
                  }}
                />
              ))}
            </span>
          </button>
        )}
        <fieldset disabled={!!busy} className="rc-panel">
          {!clip ? (
            <div className="rc-intro">
              <div className="rc-symbol">
                <Clapperboard />
              </div>
              <h2>{hi ? "अपने वीडियो से रील बनाएँ" : "Turn a clip into a reel"}</h2>
              <p>
                {hi
                  ? "वीडियो चुनें। पहले 60 सेकंड से शुरुआत करें या अपना हिस्सा चुनें।"
                  : "Start with the first 60 seconds or trim to a different moment."}
              </p>
              <ul>
                <li>
                  <Sparkles />
                  {hi ? "SaaS एनिमेशन और मोशन ग्राफ़िक्स" : "SaaS animations and motion graphics"}
                </li>
                <li>
                  <Music2 />
                  {hi
                    ? "बीट पर ट्रांज़िशन, म्यूज़िक और इफ़ेक्ट"
                    : "Beat-sync transitions, music and effects"}
                </li>
              </ul>
              <div className="rc-auto">
                <label className="rc-row">
                  {hi ? "ऑटो सबटाइटल" : "Auto subtitles"}
                  <input
                    type="checkbox"
                    checked={reel.auto}
                    onChange={(e) => reel.setAuto(e.target.checked)}
                  />
                </label>
                {reel.auto && (
                  <>
                    <LanguagePicker reel={reel} hi={hi} />
                    <p>
                      {hi
                        ? `पहली बार करीब ${downloadSize} MB तक डाउनलोड होगा। हिन्दी कैप्शन रोमन लिपि में बनेंगे।`
                        : `First download up to ~${downloadSize} MB for speech recognition. Hindi captions use Roman letters.`}
                    </p>
                  </>
                )}
              </div>
              <button onClick={select} className="rc-action">
                <Upload />
                {hi ? "वीडियो चुनें" : "Choose video"}
              </button>
              <small>{hi ? "MP4, MOV या WebM" : "or drop an MP4, MOV or WebM here"}</small>
            </div>
          ) : (
            <Controls reel={reel} clip={clip} hi={hi} />
          )}
        </fieldset>
      </div>
      {busy && (
        <div className="rc-busy" role="status">
          <LoaderCircle className="rc-spin" />
          <div>
            {buttonText} {busy === "encoding" && reel.progress + "%"}
            {busy === "encoding" && <progress max={100} value={reel.progress} />}
          </div>
          <button onClick={reel.cancel}>{hi ? "रोकें" : "Cancel"}</button>
        </div>
      )}
    </div>
  );
}
