import { Link, useHydrated } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  AudioLines,
  Captions,
  Check,
  CheckCheck,
  ChevronRight,
  Download,
  FileVideo,
  Film,
  Frame,
  ListVideo,
  Pause,
  Play,
  Plus,
  ShieldCheck,
  X,
} from "lucide-react";
import { categories, timecode, type Cue } from "@/lib/quality";
import { parseCaptions } from "@/lib/quality-captions";
import { coverage, describe, reportText, review, type Label } from "@/lib/quality-report";
import { scanVideo, validVideo, type Scan, type Stage, type Failure } from "@/lib/quality-scan";
import "../quality-check.css";

const groups = { picture: Film, audio: AudioLines, captions: Captions };
type Group = keyof typeof groups | "all";
type Subtitles = { name: string; cues: Cue[] };
const sampleText =
  "1\n00:00:00,500 --> 00:00:02,900\nA night in the the city\n\n2\n00:00:03,200 --> 00:00:05,600\nSubcribe for the next walk";
const noCues: Cue[] = [];

function saveReport(text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: "text/plain;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = "PreStore-quality-check.txt";
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export function QualityCheck({ hindi }: { hindi: boolean }) {
  const t: Label = (en, hi) => (hindi ? hi : en);
  const hydrated = useHydrated();
  const picker = useRef<HTMLInputElement>(null);
  const subPicker = useRef<HTMLInputElement>(null);
  const [clip, setClip] = useState<{ url: string; name: string }>();
  const [scan, setScan] = useState<Scan>();
  const [progress, setProgress] = useState<{ stage: Stage; fraction: number }>();
  const [sub, setSub] = useState<Subtitles>();
  const [subError, setSubError] = useState(false);
  const [error, setError] = useState<Failure>();
  const job = useRef<AbortController | null>(null);
  const source = useRef("");
  const revision = useRef(0);
  function stop() {
    job.current?.abort();
    job.current = null;
    if (source.current) URL.revokeObjectURL(source.current);
    source.current = "";
  }
  useEffect(
    () => () => {
      stop();
      revision.current++;
    },
    [],
  );
  function clear() {
    stop();
    revision.current++;
    setProgress(undefined);
    setScan(undefined);
    setClip(undefined);
    setError(undefined);
    setSub(undefined);
    setSubError(false);
  }
  async function start(file?: File) {
    clear();
    if (file && !validVideo(file)) {
      setError("size");
      return;
    }
    const controller = new AbortController();
    const { signal } = controller;
    job.current = controller;
    setProgress({ stage: "opening", fraction: 0 });
    try {
      let input = file;
      if (!input) {
        const format = document.createElement("video").canPlayType("video/webm") ? "webm" : "mp4";
        const response = await fetch("/looks/silver-mono." + format, { signal });
        if (!response.ok) throw Error("decode");
        const blob = await response.blob();
        signal.throwIfAborted();
        input = new File([blob], "Night." + format, { type: "video/" + format });
        setSub({ name: t("Practice captions", "सैंपल कैप्शन"), cues: parseCaptions(sampleText) });
      }
      source.current = URL.createObjectURL(input);
      setClip({ url: source.current, name: input.name });
      const result = await scanVideo(input, source.current, signal, (stage, fraction) => {
        if (!signal.aborted) setProgress({ stage, fraction });
      });
      if (!signal.aborted) setScan(result);
    } catch (e) {
      if (signal.aborted) return;
      clear();
      setError(e instanceof Error && e.message === "duration" ? "duration" : "decode");
    } finally {
      if (job.current === controller) {
        setProgress(undefined);
        job.current = null;
      }
    }
  }
  async function readSubtitles(file: File) {
    const id = ++revision.current;
    setSubError(false);
    try {
      if (!/\.(vtt|srt)$/i.test(file.name) || file.size > 524288) throw Error();
      const cues = parseCaptions(
        new TextDecoder("utf-8", { fatal: true }).decode(await file.arrayBuffer()),
      );
      if (id === revision.current) setSub({ name: file.name, cues });
    } catch {
      if (id === revision.current) setSubError(true);
    }
  }
  const stages: Record<Stage, string> = {
    opening: t("Opening video", "वीडियो खोल रहे हैं"),
    picture: t("Checking frames and colour", "फ़्रेम और रंग की जाँच"),
    audio: t("Checking audio levels", "आवाज़ की जाँच"),
    mix: t("Listening for music and speech", "म्यूज़िक और आवाज़ की जाँच"),
    text: t("Reading on-screen text", "वीडियो का टेक्स्ट पढ़ रहे हैं"),
  };
  const errors: Record<Failure, string> = {
    size: t("Choose an MP4, MOV or WebM up to 200 MB.", "200 MB तक का MP4, MOV या WebM चुनें।"),
    duration: t("Use a clip up to 3 minutes long.", "3 मिनट तक की क्लिप चुनें।"),
    decode: t(
      "This browser couldn't read the video. Try another MP4 or WebM.",
      "वीडियो नहीं खुला। कोई दूसरा MP4 या WebM चुनें।",
    ),
  };
  return (
    <section className="app-page qc" lang={hindi ? "hi" : "en"} inert={!hydrated}>
      <header className="qc-head">
        <Link to="/ai-studio" replace aria-label={t("Back to AI Studio", "AI स्टूडियो पर लौटें")}>
          <ArrowLeft />
        </Link>
        <h1>{t("AI Quality Check", "AI क्वालिटी चेक")}</h1>
        {clip && !progress && (
          <button type="button" onClick={clear} aria-label={t("Remove video", "वीडियो हटाएँ")}>
            <X />
          </button>
        )}
      </header>
      <input
        ref={picker}
        type="file"
        hidden
        accept="video/mp4,video/quicktime,video/webm,video/x-m4v,.mov,.m4v"
        aria-label={t("Video file", "वीडियो फ़ाइल")}
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) void start(f);
        }}
      />
      {!progress && !scan && (
        <>
          <section className="qc-start">
            <span className="qc-art" aria-hidden="true">
              <ListVideo />
            </span>
            <h2>{t("One last look before you send", "भेजने से पहले एक बार जाँचें")}</h2>
            <p>
              {t(
                "Find moments worth checking, then tap a timestamp to see or hear them.",
                "रील में जिन हिस्सों को जाँचना है, उनके टाइम पर टैप करके देखें या सुनें।",
              )}
            </p>
            <button type="button" className="qc-action" onClick={() => picker.current?.click()}>
              <FileVideo />
              {t("Choose video", "वीडियो चुनें")}
            </button>
            <small>MP4 · MOV · WebM · {t("3 min", "3 मिनट")} · 200 MB</small>
          </section>
          {error && (
            <p className="qc-error" role="alert">
              {errors[error]}
            </p>
          )}
          <div className="qc-features">
            <p>
              <AudioLines />
              {t(
                "Quiet gaps, loud peaks and music near dialogue",
                "आवाज़ में गैप, तेज़ वॉल्यूम और संवाद के साथ म्यूज़िक",
              )}
            </p>
            <p>
              <Film />
              {t(
                "Dark frames, brightness and face colour changes",
                "काले फ़्रेम, रोशनी और चेहरे के रंग में बदलाव",
              )}
            </p>
            <p>
              <Captions />
              {t(
                "Low text and common English typos. Add SRT or VTT after scanning for precise timing.",
                "नीचे लिखा टेक्स्ट और अंग्रेज़ी की आम गलतियाँ। टाइमिंग के लिए स्कैन के बाद SRT या VTT जोड़ें।",
              )}
            </p>
          </div>
          <button type="button" className="qc-sample" onClick={() => void start()}>
            <Play />
            {t("Try a sample with practice captions", "सैंपल वीडियो और कैप्शन आज़माएँ")}
            <ChevronRight />
          </button>
        </>
      )}
      {progress && (
        <div className="qc-panel qc-progress" role="status">
          <AudioLines />
          <h2>{stages[progress.stage]}</h2>
          <p>{clip?.name}</p>
          <progress value={progress.fraction} max={1} />
          <p>{t("Keep this tab open during the check.", "जाँच के दौरान यह टैब खुला रखें।")}</p>
          <button type="button" onClick={clear}>
            {t("Cancel", "रद्द करें")}
          </button>
        </div>
      )}
      {clip && scan && (
        <>
          <Review
            key={clip.url}
            scan={scan}
            url={clip.url}
            name={clip.name}
            cues={sub?.cues ?? noCues}
            t={t}
          >
            <input
              type="file"
              hidden
              aria-label={t("Subtitle file", "कैप्शन फ़ाइल")}
              ref={subPicker}
              accept=".srt,.vtt"
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = "";
                if (f) void readSubtitles(f);
              }}
            />
            {sub ? (
              <button
                type="button"
                className="qc-sub"
                onClick={() => {
                  revision.current++;
                  setSub(undefined);
                  setSubError(false);
                }}
                aria-label={t("Remove subtitles", "कैप्शन हटाएँ")}
              >
                <Captions />
                <span>{sub.name}</span>
                <X />
              </button>
            ) : (
              <button type="button" className="qc-sub" onClick={() => subPicker.current?.click()}>
                <Plus />
                {t("Add captions", "कैप्शन जोड़ें")} <small>SRT / VTT</small>
              </button>
            )}
            {subError && (
              <p className="qc-error" role="alert">
                {t(
                  "Choose a valid UTF-8 SRT or VTT up to 512 KB.",
                  "512 KB तक की सही UTF-8 SRT या VTT फ़ाइल चुनें।",
                )}
              </p>
            )}
          </Review>
        </>
      )}
      <p className="qc-privacy">
        <ShieldCheck />
        {t(
          "Your files stay on this device. AI models download when needed. Checks use samples and can miss brief issues.",
          "फ़ाइलें इसी डिवाइस पर रहती हैं। ज़रूरत पर AI मॉडल डाउनलोड होते हैं। सैंपल की जाँच में छोटे बदलाव छूट सकते हैं।",
        )}
      </p>
    </section>
  );
}

type ReviewProps = {
  url: string;
  name: string;
  scan: Scan;
  cues: Cue[];
  t: Label;
  children: React.ReactNode;
};
function Review({ url, name, scan, cues, t, children }: ReviewProps) {
  const player = useRef<HTMLVideoElement>(null);
  const [position, setPosition] = useState(0);
  const [active, setActive] = useState(-1);
  const [filter, setFilter] = useState<Group>("all");
  const [guide, setGuide] = useState(false);
  const [checked, setChecked] = useState(new Set<number>());
  const [playing, setPlaying] = useState(false);
  const issues = useMemo(() => review(scan, cues), [scan, cues]);
  const [previous, setPrevious] = useState(cues);
  if (cues !== previous) {
    setPrevious(cues);
    setChecked(new Set());
    setActive(-1);
    setGuide(false);
    setFilter("all");
  }
  const line = cues.find((c) => c.at <= position && c.end > position)?.text;
  const tabs: Record<Group, string> = {
    all: t("All", "सभी"),
    picture: t("Video", "वीडियो"),
    audio: t("Audio", "ऑडियो"),
    captions: t("Text", "टेक्स्ट"),
  };
  const rows = issues.map((issue, i) => ({ issue, i, group: categories[issue.reason] }));
  const visible = rows.filter((row) => filter === "all" || row.group === filter);
  const pending = visible.filter((row) => row.i !== active && !checked.has(row.i));
  const nextRow = pending.find((row) => row.i > active) ?? pending[0];
  function jump(i: number) {
    const v = player.current;
    if (!v) return;
    const issue = issues[i];
    setActive(i);
    setGuide(issue.reason === "low");
    v.pause();
    v.currentTime = issue.at;
    setPosition(issue.at);
    v.scrollIntoView({
      block: "center",
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
    });
  }
  const partial = !scan.windows.length || !scan.reads || !scan.faceAvailable || !scan.mix.length;
  return (
    <>
      <section className="qc-panel qc-preview">
        <div className="qc-file">
          <span>{name}</span>
          <small>{timecode(scan.duration)}</small>
        </div>
        <div className="qc-stage">
          <div className="qc-screen">
            <video
              ref={player}
              src={url}
              playsInline
              controls={!guide}
              preload="auto"
              onTimeUpdate={(e) => setPosition(e.currentTarget.currentTime)}
              onPlay={() => setPlaying(true)}
              onPause={() => setPlaying(false)}
            />
            {guide && (
              <div className="qc-guide">
                <span>15%</span>
              </div>
            )}
          </div>
        </div>
        {guide && (
          <input
            type="range"
            className="qc-scrub"
            min="0"
            max={scan.duration}
            step="0.05"
            value={position}
            aria-label={t("Seek video", "वीडियो का समय चुनें")}
            aria-valuetext={timecode(position)}
            onChange={(e) => {
              const at = e.currentTarget.valueAsNumber;
              if (player.current) player.current.currentTime = at;
              setPosition(at);
            }}
          />
        )}
        {cues.length > 0 && (
          <p className="qc-line" dir="auto">
            {line || "—"}
          </p>
        )}
        <div className="qc-bar">
          <button
            type="button"
            aria-label={t("Play or pause", "चलाएँ या रोकें")}
            onClick={() => {
              const v = player.current;
              if (v) {
                if (v.paused) void v.play().catch(() => {});
                else v.pause();
              }
            }}
          >
            {playing ? <Pause /> : <Play />}
            {timecode(position)}
          </button>
          <button type="button" aria-pressed={guide} onClick={() => setGuide(!guide)}>
            <Frame />
            {t("Bottom guide", "नीचे की गाइड")}
          </button>
        </div>
        {issues[active] && (
          <div className="qc-current">
            <strong>
              {timecode(issues[active].at)} · {describe(issues[active], t)[0]}
            </strong>
            <p>
              {issues[active].evidence} {describe(issues[active], t)[1]}
            </p>
            <button
              className="qc-next"
              type="button"
              onClick={() => {
                setChecked(new Set(checked).add(active));
                if (nextRow) jump(nextRow.i);
                else setActive(-1);
              }}
            >
              <Check /> {nextRow ? t("Reviewed · Next", "हो गया · अगला") : t("Done", "हो गया")}
              {nextRow && <ChevronRight />}
            </button>
          </div>
        )}
        {children}
      </section>
      <div className="qc-summary">
        <h2>
          {issues.length
            ? t(issues.length + " to review", issues.length + " सुझाव")
            : t("No flags in completed checks", "पूरी हुई जाँच में कोई संकेत नहीं")}
        </h2>
        {issues.length > 0 && (
          <span>
            {checked.size}/{issues.length} {t("reviewed", "देखे")}
          </span>
        )}
      </div>
      <details className="qc-coverage">
        <summary>
          {partial
            ? t("Some checks skipped", "कुछ जाँच नहीं हो सकीं")
            : t("What was checked", "क्या जाँचा गया")}
        </summary>
        <ul>
          {coverage(scan, cues, t).map((note) => (
            <li key={note}>{note}</li>
          ))}
        </ul>
        <p>
          {t(
            "The bottom 15% is a guide. Text checks look for common English typos and repeated words. Music and speech share one track, so listen to confirm.",
            "नीचे का 15% एक गाइड है। टेक्स्ट में अंग्रेज़ी की आम गलतियाँ और दोहराए शब्द जाँचते हैं। म्यूज़िक और आवाज़ एक ही ट्रैक में हैं, सुनकर पुष्टि करें।",
          )}
        </p>
      </details>
      {rows.length > 0 && (
        <>
          <div
            role="group"
            className="qc-tabs"
            aria-label={t("Filter results", "सुझाव फ़िल्टर करें")}
          >
            {(Object.keys(tabs) as Group[]).map(
              (k) =>
                (k === "all" || rows.some((row) => row.group === k)) && (
                  <button
                    type="button"
                    key={k}
                    aria-pressed={filter === k}
                    onClick={() => {
                      setFilter(k);
                      setActive(-1);
                    }}
                  >
                    {tabs[k]}
                  </button>
                ),
            )}
          </div>
          <ol className="qc-list">
            {visible.map(({ issue, i, group }) => {
              const Icon = groups[group];
              const [title, tip] = describe(issue, t);
              return (
                <li
                  key={i}
                  data-active={active === i}
                  data-review={checked.has(i)}
                  data-reason={issue.reason}
                >
                  <button className="qc-seek" type="button" onClick={() => jump(i)}>
                    <span className="qc-time">
                      <Icon />
                      {timecode(issue.at)}
                      {issue.end - issue.at > 1 && <span>– {timecode(issue.end)}</span>}
                    </span>
                    <span>
                      <strong>{title}</strong>
                      {issue.evidence && <b dir="auto">{issue.evidence}</b>}
                      <small>{tip}</small>
                    </span>
                  </button>
                  <button
                    type="button"
                    className="qc-seen"
                    aria-label={t("Reviewed", "देखा") + " " + title + " " + timecode(issue.at)}
                    aria-pressed={checked.has(i)}
                    onClick={() => {
                      const next = new Set(checked);
                      if (next.has(i)) next.delete(i);
                      else next.add(i);
                      setChecked(next);
                    }}
                  >
                    {checked.has(i) ? <CheckCheck /> : <Check />}
                  </button>
                </li>
              );
            })}
          </ol>
        </>
      )}
      <button
        className="qc-action"
        type="button"
        onClick={() => saveReport(reportText(scan, cues, issues, checked, t))}
      >
        <Download />
        {t("Save report", "रिपोर्ट सेव करें")}
      </button>
    </>
  );
}
