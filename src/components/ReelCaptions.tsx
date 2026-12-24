import { useRef, useState } from "react";
import { Upload, Download, ChevronDown, Play, Subtitles, Trash2, WandSparkles } from "lucide-react";
import type { Reel } from "@/hooks/useReel";
import { scriptCues, timedPhrase, type Cue, type Options } from "@/lib/reel/plan";
import { templates } from "@/lib/reel/templates";
import { parseSubtitles } from "@/lib/reel/brief";
import { subtitleFile } from "@/lib/reel/timeline";
import type { Language } from "@/lib/reel/transcribe";

type Props = { reel: Reel; hi: boolean };
export function LanguagePicker({ reel, hi }: Props) {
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

function CueEditor({ reel, hi, cue, index }: Props & { cue: Cue; index: number }) {
  const [start, setStart] = useState(cue.start.toFixed(3));
  const [end, setEnd] = useState(cue.end.toFixed(3));
  const [text, setText] = useState(cue.text);
  const min = reel.cues[index - 1]?.end ?? 0;
  const max = reel.cues[index + 1]?.start ?? reel.duration;
  const valid =
    !!text.trim() &&
    start !== "" &&
    +start >= min - 0.00051 &&
    +end <= max + 0.00051 &&
    +end - +start >= 0.05;
  function replace(remove = false) {
    const next = reel.cues.slice();
    const a = Math.max(min, +start),
      b = Math.min(max, +end);
    const replacement =
      text === cue.text
        ? [
            {
              text,
              start: a,
              end: b,
              words: cue.words.map((t) => a + ((t - cue.start) * (b - a)) / (cue.end - cue.start)),
            },
          ]
        : timedPhrase(text, a, b);
    next.splice(index, 1, ...(remove ? [] : replacement));
    reel.setCues(next);
    reel.seek(a);
  }
  return (
    <details className="rc-cue">
      <summary>
        <time>{cue.start.toFixed(2)}s</time>
        <span>{cue.text}</span>
        <ChevronDown />
      </summary>
      <div className="rc-inline">
        <button
          aria-label={hi ? "यहाँ देखें" : "Seek to caption"}
          onClick={() => reel.seek(cue.start)}
        >
          <Play />
        </button>
        <input
          aria-label={hi ? "सबटाइटल" : "Caption text"}
          type="text"
          maxLength={110}
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
      </div>
      <div className="rc-inline">
        <label>
          {hi ? "शुरू (सेकंड)" : "Start (s)"}
          <input
            type="number"
            min={min}
            max={max}
            step="0.01"
            value={start}
            onChange={(e) => setStart(e.target.value)}
          />
        </label>
        <label>
          {hi ? "अंत (सेकंड)" : "End (s)"}
          <input
            type="number"
            min={min}
            max={max}
            step="0.01"
            value={end}
            onChange={(e) => setEnd(e.target.value)}
          />
        </label>
        <button className="rc-chip" disabled={!valid} onClick={() => replace()}>
          {hi ? "लागू करें" : "Apply"}
        </button>
        <button aria-label={hi ? "लाइन हटाएँ" : "Delete caption"} onClick={() => replace(true)}>
          <Trash2 />
        </button>
      </div>
      {!valid && (
        <p>
          {hi ? "लाइन और समय जाँचें" : "Check the text and keep times within"} {min.toFixed(2)} –{" "}
          {max.toFixed(2)}s
        </p>
      )}
    </details>
  );
}

function Script({ reel, hi }: Props) {
  const [text, setText] = useState(reel.cues.map((c) => c.text).join("\n"));
  return (
    <details open={!reel.cues.length} className="rc-script">
      <summary>
        {hi ? "स्क्रिप्ट लिखें" : "Edit full script"}
        <ChevronDown />
      </summary>
      <textarea
        aria-label="Subtitle text"
        value={text}
        rows={4}
        maxLength={2500}
        placeholder={hi ? "हर लाइन में एक वाक्य लिखें" : "One caption per line"}
        onChange={(e) => setText(e.target.value)}
      />
      <p>
        {hi
          ? "लाइनों की संख्या बदलने पर समय बराबर बँटेगा।"
          : "Changing the line count spaces the captions evenly."}
      </p>
      <button onClick={() => reel.setCues(scriptCues(text, reel.cues, reel.duration))}>
        {hi ? "स्क्रिप्ट लगाएँ" : "Apply script"}
      </button>
    </details>
  );
}

function ImportSubtitles({ reel, hi }: Props) {
  const picker = useRef<HTMLInputElement>(null);
  const [invalid, setInvalid] = useState(false);
  return (
    <>
      <input
        hidden
        type="file"
        ref={picker}
        accept=".srt,.vtt"
        aria-label="Subtitle file"
        onChange={async (e) => {
          const input = e.currentTarget,
            file = input.files?.[0];
          input.value = "";
          if (!file) return;
          setInvalid(false);
          try {
            if (file.size > 512 * 1024) throw Error("Too large");
            const cues = parseSubtitles(await file.text(), reel.duration);
            if (!input.isConnected || input.closest("fieldset")?.disabled) return;
            reel.setCues(cues);
            reel.seek(cues[0].start);
          } catch {
            setInvalid(true);
          }
        }}
      />
      <button onClick={() => picker.current?.click()}>
        <Upload />
        {hi ? "SRT या VTT खोलें" : "Import SRT or VTT"}
      </button>
      {invalid && (
        <p role="alert">
          {hi
            ? "समय जाँचें और UTF-8 फ़ाइल चुनें।"
            : "Check for overlapping times and use a UTF-8 subtitle file up to 512 KB that matches this edit."}
        </p>
      )}
    </>
  );
}

export function ReelCaptions({ reel, hi }: Props) {
  const { options, cues, edit, original } = reel;
  const messages = {
    demo: hi ? "डेमो की लाइनों को बदलकर देखें।" : "These demo lines are editable.",
    idle: hi ? "आवाज़ पहचानें या खुद लिखें।" : "Detect speech or type your own lines.",
    loading: hi ? "मॉडल लोड हो रहा है" : "Loading speech model",
    listening: hi ? "सबटाइटल बन रहे हैं…" : "Transcribing on this device…",
    silent: hi
      ? "आवाज़ नहीं मिली। नीचे खुद लिखें।"
      : "No audio detected. Add your own lines below.",
    empty: hi ? "बोली समझ नहीं आई।" : "No speech found. Select a language or type below.",
    failed: hi
      ? "मॉडल नहीं चला। इंटरनेट जाँचें या खुद लिखें।"
      : "Auto-captions unavailable. Retry or type below.",
    done: hi ? "एक्सपोर्ट से पहले शब्द जाँचें।" : "Check the words before exporting.",
  };
  return (
    <section className="rc-section">
      <label className="rc-row">
        <b>
          <Subtitles /> {hi ? "एनिमेटेड सबटाइटल" : "Animated subtitles"}
        </b>
        <input
          type="checkbox"
          aria-label="Animated subtitles"
          checked={options.captions}
          onChange={(e) => {
            if (!e.target.checked) reel.stopSpeech();
            reel.setAuto(e.target.checked);
            edit({ captions: e.target.checked });
          }}
        />
      </label>
      {!reel.transcribing && <ImportSubtitles hi={hi} reel={reel} />}
      {options.captions && (
        <>
          <p role="status">{messages[reel.status]}</p>
          {original && (
            <div className="rc-inline">
              <LanguagePicker reel={reel} hi={hi} />
              {reel.transcribing ? (
                <button onClick={reel.stopSpeech}>{hi ? "रोकें" : "Stop"}</button>
              ) : (
                <button onClick={() => reel.recognize(original)}>
                  <WandSparkles />
                  {hi ? "फिर से बनाएँ" : "Transcribe"}
                </button>
              )}
            </div>
          )}
          {!reel.transcribing && (
            <>
              <label className="rc-row">
                {hi ? "स्टाइल" : "Style"}
                <select
                  value={options.captionStyle}
                  onChange={(e) =>
                    edit({ captionStyle: e.target.value as Options["captionStyle"] })
                  }
                >
                  {options.template && (
                    <option value="template">{templates[options.template].name}</option>
                  )}
                  <option value="pop">Karaoke</option>
                  <option value="ink">Outline</option>
                  <option value="solo">{hi ? "एक शब्द" : "One word"}</option>
                </select>
              </label>
              <label className="rc-volume">
                {hi ? "ऊँचाई" : "Position"}
                <input
                  type="range"
                  min="22"
                  max="79"
                  value={options.captionY}
                  onChange={(e) => edit({ captionY: +e.target.value }, "captionY")}
                />
                <output>{options.captionY}%</output>
              </label>
              <Script key={JSON.stringify(cues)} reel={reel} hi={hi} />
              {cues.length > 0 && (
                <>
                  <div className="rc-row">
                    <b>{hi ? "टाइमिंग बदलें" : "Edit timing"}</b>
                    <a
                      className="rc-srt"
                      download="PreStore-Reel.srt"
                      href={
                        "data:application/x-subrip;charset=utf-8," +
                        encodeURIComponent(subtitleFile(cues))
                      }
                    >
                      <Download /> SRT
                    </a>
                  </div>
                  <div className="rc-cues">
                    {cues.map((cue, i) => (
                      <CueEditor
                        key={JSON.stringify(cue) + i}
                        hi={hi}
                        reel={reel}
                        cue={cue}
                        index={i}
                      />
                    ))}
                  </div>
                </>
              )}
            </>
          )}
        </>
      )}
    </section>
  );
}
