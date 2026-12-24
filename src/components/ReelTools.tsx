import { TemplateShelf } from "./ReelTemplates";
import { useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  AudioLines,
  Check,
  ChevronDown,
  FileVideo,
  Music2,
  Plus,
  Scissors,
  Sparkles,
  Trash2,
  Upload,
  WandSparkles,
} from "lucide-react";
import type { Reel } from "@/hooks/useReel";
import { MAX_SECONDS, styles, clamp, type Style, type Options } from "@/lib/reel/plan";
import { lengthOf, MAX_CLIPS, uncut } from "@/lib/reel/timeline";
import { hasMotion } from "@/lib/reel/motion";

type Props = { reel: Reel; hi: boolean };
type Selection = Props & { index: number };

function Trim({ reel, hi, index }: Selection) {
  const clip = reel.clips[index];
  const [from, setFrom] = useState(String(+clip.start.toFixed(3)));
  const [length, setLength] = useState(String(+clip.duration.toFixed(3)));
  const max = Math.min(clip.total - Number(from), MAX_SECONDS - reel.duration + clip.duration);
  const valid = from !== "" && +from >= 0 && +length >= 0.2 && +length <= max + 0.00051;
  return (
    <details>
      <summary>
        <Scissors />
        {clip.photo ? (hi ? "फ़ोटो की अवधि" : "Photo duration") : hi ? "क्लिप काटें" : "Trim clip"}
        <small>
          {clip.start.toFixed(1)} – {(clip.start + clip.duration).toFixed(1)}s
        </small>
        <ChevronDown />
      </summary>
      <div className="rc-inline">
        {!clip.photo && (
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
        )}
        <label>
          {hi ? "लंबाई (सेकंड)" : "Length (s)"}
          <input
            type="number"
            min=".2"
            max={max}
            step=".1"
            value={length}
            onChange={(e) => setLength(e.target.value)}
          />
        </label>
        <button
          disabled={!valid || reel.transcribing}
          onClick={() => reel.trim(index, +from, Math.min(max, +length))}
        >
          {hi ? "लागू करें" : "Apply"}
        </button>
      </div>
      <p>
        {!clip.photo && (
          <>
            {hi ? "मूल वीडियो" : "Source"} {clip.total.toFixed(2)}s ·{" "}
          </>
        )}{" "}
        {hi ? "उपलब्ध" : "Available"} {Math.max(0, max).toFixed(2)}s
      </p>
      {clip.audio && (
        <p>
          {hi
            ? "नए हिस्से के लिए सबटाइटल फिर से बनाएँ।"
            : "Transcribe again to caption newly included audio."}
        </p>
      )}
    </details>
  );
}

export function Clips({
  reel,
  hi,
  index,
  select,
  add,
}: Selection & { select: (i: number) => void; add: () => void }) {
  const { clips, duration, options } = reel;
  const clip = clips[index];
  function move(to?: number) {
    const cuts = uncut(clips);
    const [removed] = cuts.splice(index, 1);
    if (to !== undefined) cuts.splice(to, 0, removed);
    const next = to ?? Math.min(index, cuts.length - 1);
    select(next);
    reel.recut(cuts, next);
  }
  return (
    <>
      <section className="rc-section">
        <div className="rc-row">
          <h2>
            <WandSparkles />
            {hi ? "स्मार्ट कट" : "Smart cut"}
          </h2>
          <small>{options.bpm ?? styles[options.style].bpm} BPM</small>
        </div>
        <p>
          {hi
            ? "हर क्लिप में मूवमेंट और रोशनी देखकर हाइलाइट चुनें। गाना बदलने पर फिर से कट लगाएँ।"
            : "Pick highlights by motion and contrast, then cut to the beat. Choose your music first."}
        </p>
        <div className="rc-inline">
          <select
            aria-label={hi ? "कट की गति" : "Cut pace"}
            value={reel.pace}
            onChange={(e) => reel.setPace(+e.target.value)}
          >
            <option value="2">
              {hi ? "तेज़" : "Fast"} · 2 {hi ? "बीट" : "beats"}
            </option>
            <option value="4">
              {hi ? "सामान्य" : "Flow"} · 4 {hi ? "बीट" : "beats"}
            </option>
            <option value="8">
              {hi ? "धीमा" : "Slow"} · 8 {hi ? "बीट" : "beats"}
            </option>
          </select>
          <button
            className="rc-chip"
            disabled={reel.transcribing}
            onClick={() => {
              select(0);
              void reel.montage();
            }}
          >
            <Sparkles />
            {hi ? "कट लगाएँ" : "Auto cut"}
          </button>
        </div>
        {reel.original && (
          <button
            disabled={reel.transcribing}
            onClick={() => {
              select(0);
              reel.silence();
            }}
          >
            <AudioLines />
            {hi ? "लंबे विराम हटाएँ" : "Remove long pauses"}
          </button>
        )}
      </section>
      <section className="rc-section">
        <div className="rc-row">
          <h2>
            <FileVideo />
            {hi ? "क्लिप" : "Clips"} · {clips.length}/{MAX_CLIPS}
          </h2>
          <button
            onClick={add}
            disabled={
              clips.length >= MAX_CLIPS || duration > MAX_SECONDS - 0.2 || reel.transcribing
            }
          >
            <Plus />
            {hi ? "जोड़ें" : "Add clips"}
          </button>
        </div>
        <div className="rc-list">
          {clips.map((c, i) => (
            <button
              key={i}
              aria-pressed={index === i}
              onClick={() => {
                select(i);
                reel.seek(lengthOf(clips, i));
              }}
            >
              <img width={52} height={32} src={c.thumb} alt="" />
              <span>
                {i + 1}. {c.file.name}
              </span>
              <small>{c.duration.toFixed(2)}s</small>
            </button>
          ))}
        </div>
        <div className="rc-inline">
          <button disabled={!index || reel.transcribing} onClick={() => move(index - 1)}>
            <ArrowLeft />
            {hi ? "पहले" : "Earlier"}
          </button>
          <button
            disabled={index === clips.length - 1 || reel.transcribing}
            onClick={() => move(index + 1)}
          >
            {hi ? "बाद में" : "Later"}
            <ArrowRight />
          </button>
          <button disabled={clips.length < 2 || reel.transcribing} onClick={() => move()}>
            <Trash2 />
            {hi ? "हटाएँ" : "Remove"}
          </button>
        </div>
        <Trim
          key={[index, clip.start, clip.duration, clip.file.name].join("-")}
          reel={reel}
          hi={hi}
          index={index}
        />
        {options.fit === "fill" && (
          <label className="rc-volume">
            {hi ? "फ्रेम की जगह" : "Crop position"}
            <input
              type="range"
              min="0"
              max="100"
              value={clip.focus}
              onChange={(e) => reel.focus(index, +e.target.value)}
            />
            <output>{clip.focus}%</output>
          </label>
        )}
        {clips.some((c) => !c.photo && c.total > c.duration + 0.01) && (
          <p>
            {hi
              ? "मूल वीडियो का कोई भी हिस्सा चुनने के लिए क्लिप काटें।"
              : "Use Trim clip to select another part of the original."}
          </p>
        )}
      </section>
    </>
  );
}

function SongTiming({ hi, reel }: Props) {
  const { options, edit } = reel;
  const song = reel.song!;
  const [from, setFrom] = useState(String(song.start));
  return (
    <>
      <div className="rc-file">
        <Music2 />
        <span>{song.file.name}</span>
        <button onClick={() => reel.music()}>{hi ? "हटाएँ" : "Remove"}</button>
      </div>
      <p>
        {song.grid
          ? (hi ? "अनुमानित टेम्पो " : "Estimated tempo ") + song.grid.bpm + " BPM"
          : hi
            ? "बीट साफ़ नहीं है। टेम्पो खुद चुनें।"
            : "Beat unclear. Set the tempo manually."}{" "}
        · {hi ? "छोटा गाना दोहराया जाता है।" : "Short tracks loop."}
      </p>
      <div className="rc-inline">
        <label>
          {hi ? "गाने की शुरुआत (सेकंड)" : "Song start (s)"}
          <input
            type="number"
            step="0.1"
            min={0}
            max={song.total - 0.5}
            value={from}
            onChange={(e) => setFrom(e.target.value)}
          />
        </label>
        <button
          disabled={from === "" || +from < 0 || +from > song.total - 0.5}
          onClick={() => reel.importMusic(song.file, +from)}
        >
          {hi ? "बीट ढूँढें" : "Scan beats"}
        </button>
      </div>
      <label className="rc-volume">
        BPM
        <input
          type="range"
          min="55"
          max="200"
          step=".1"
          value={options.bpm}
          onChange={(e) =>
            edit(
              { bpm: +e.target.value, offset: clamp(options.offset ?? 0, 0, 60 / +e.target.value) },
              "tempo",
            )
          }
        />
        <output>{options.bpm}</output>
      </label>
      <label className="rc-volume">
        {hi ? "पहली बीट" : "First beat"}
        <input
          type="range"
          min="0"
          max={60 / options.bpm!}
          step=".01"
          value={options.offset ?? 0}
          onChange={(e) => edit({ offset: +e.target.value }, "phase")}
        />
        <output>{(options.offset ?? 0).toFixed(2)}s</output>
      </label>
    </>
  );
}

export function Music({ reel, hi }: Props) {
  const { song, options, edit } = reel;
  const file = useRef<HTMLInputElement>(null);
  return (
    <>
      <section className="rc-section">
        <h2>
          <Music2 />
          {hi ? "म्यूज़िक" : "Soundtrack"}
        </h2>
        {!song && (
          <label className="rc-row">
            {hi ? "कट की लय" : "Cut rhythm"}
            <select
              value={options.style}
              onChange={(e) => edit({ style: e.target.value as Style })}
            >
              {(Object.keys(styles) as Style[]).map((key) => (
                <option key={key} value={key}>
                  {styles[key].name} · {styles[key].bpm} BPM
                </option>
              ))}
            </select>
          </label>
        )}
        <input
          hidden
          type="file"
          ref={file}
          accept="audio/*,.mp3,.m4a,.wav,.ogg,.flac"
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (f) void reel.importMusic(f);
          }}
        />
        <button onClick={() => file.current?.click()}>
          <Upload />
          {hi ? "अपना गाना चुनें" : "Import music"}
        </button>
        {song && <SongTiming key={song.file.name + song.start} hi={hi} reel={reel} />}
      </section>
      <section className="rc-section">
        <h2>
          <AudioLines />
          {hi ? "ऑडियो मिक्स" : "Audio mix"}
        </h2>
        {(
          [
            ["original", hi ? "मूल आवाज़" : "Original audio"],
            ["music", hi ? "म्यूज़िक" : "Music"],
          ] as const
        ).map(([key, label]) =>
          (key === "original" ? !reel.original : !song) ? null : (
            <label className="rc-volume" key={key}>
              {label}
              <input
                type="range"
                min="0"
                max="100"
                value={options[key]}
                onChange={(e) => edit({ [key]: +e.target.value }, key)}
              />
              <output>{options[key]}%</output>
            </label>
          ),
        )}
        {!reel.original && !song && (
          <p>
            {hi
              ? "यह रील बिना आवाज़ के बनेगी।"
              : "This reel will export silently. Import a track to add sound."}
          </p>
        )}
        {reel.original && song && (
          <p>
            {hi
              ? "मूल आवाज़ बढ़ने पर म्यूज़िक अपने आप कम होता है।"
              : "Music automatically dips under louder original audio."}
          </p>
        )}
      </section>
    </>
  );
}

export function Look({ reel, hi }: Props) {
  const { options, edit } = reel;
  return (
    <section className="rc-section">
      <TemplateShelf reel={reel} hi={hi} />
      {!options.template && (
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
                <small>{reel.song ? (hi ? "रंग" : "Palette") : theme.bpm + " BPM"}</small>
              </button>
            );
          })}
        </div>
      )}
      <input
        className="rc-title"
        type="text"
        maxLength={40}
        aria-label="Opening title"
        placeholder={hi ? "शुरुआत का टाइटल (वैकल्पिक)" : "Opening title (optional)"}
        value={options.title}
        onChange={(e) => edit({ title: e.target.value, motion: true }, "title")}
      />
      {hasMotion(options) &&
        options.captions &&
        options.captionStyle === "template" &&
        !options.title.trim() && (
          <label className="rc-row">
            {hi ? "पहले कैप्शन से टाइटल बनाएँ" : "Use first caption as intro"}
            <input
              type="checkbox"
              checked={options.autoTitle !== false}
              onChange={(e) => edit({ autoTitle: e.target.checked })}
            />
          </label>
        )}
      <input
        type="text"
        maxLength={40}
        aria-label="Closing title"
        placeholder={hi ? "अंत का संदेश (वैकल्पिक)" : "Closing call to action (optional)"}
        value={options.outro}
        onChange={(e) => edit({ outro: e.target.value, motion: true }, "outro")}
      />
      <label className="rc-row">
        {hi ? "आकार" : "Aspect ratio"}
        <select
          value={options.format}
          onChange={(e) => edit({ format: e.target.value as Options["format"] })}
        >
          <option value="9:16">9:16 · Reels</option>
          <option value="4:5">4:5 · Portrait</option>
          <option value="1:1">1:1 · Feed</option>
          <option value="16:9">16:9 · YouTube</option>
        </select>
      </label>
      <label className="rc-row">
        {hi ? "रंग" : "Color grade"}
        <select
          value={options.look}
          onChange={(e) => edit({ look: e.target.value as Options["look"] })}
        >
          <option value="natural">Natural</option>
          <option value="film">Warm film</option>
          <option value="cool">Cool</option>
          <option value="mono">Noir</option>
        </select>
      </label>
      <label className="rc-row">
        {hi ? "ट्रांज़िशन" : "Transition"}
        <select
          value={
            options.signature && options.motion && reel.level !== "clean"
              ? "signature"
              : options.transition
          }
          onChange={(e) =>
            e.target.value === "signature"
              ? edit({ signature: true, transitions: true })
              : edit({
                  transition: e.target.value as Options["transition"],
                  signature: false,
                  transitions: true,
                })
          }
        >
          {options.template && options.motion && reel.level !== "clean" && (
            <option value="signature">
              {hi ? "टेम्पलेट का ट्रांज़िशन" : "Template transition"}
            </option>
          )}
          <option value="prism">Prism</option>
          <option value="push">Punch in</option>
          <option value="fade">Dip to black</option>
        </select>
      </label>
      <label className="rc-row">
        {hi ? "फ्रेम" : "Framing"}
        <select
          value={options.fit}
          onChange={(e) => edit({ fit: e.target.value as Options["fit"] })}
        >
          <option value="auto">{hi ? "हर क्लिप के हिसाब से" : "Auto · protect wide shots"}</option>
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
  );
}
