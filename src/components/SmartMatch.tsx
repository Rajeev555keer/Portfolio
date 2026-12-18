import { useEffect, useRef, useState } from "react";
import {
  ArrowLeftRight,
  Camera,
  Bookmark,
  Palette as PaletteIcon,
  Check,
  ChevronDown,
  CirclePlus,
  Download,
  FilePlus2,
  ImagePlus,
  LoaderCircle,
  MoveHorizontal,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  X,
} from "lucide-react";
import { Link } from "@tanstack/react-router";
import { paletteFromImage, type Palette } from "@/lib/reference-look";
import type { Niche, SavedLook } from "@/lib/creator-profile";
import { updateProfile, useCreatorProfile } from "@/lib/use-creator-profile";
import { grades, lookAsset } from "@/lib/color-presets";
import { maxFiles, neutral, type Adjustments } from "@/lib/smart-lut";
import type { Match, Reply, Request } from "@/lib/smart-match.worker";
import { ClientMemory, CaptionSample } from "./ClientMemory";
import { brandChoice, type Brand, type Brands } from "@/lib/client-memory";
import { useClients } from "@/lib/use-clients";
import { StyleLearning } from "./StyleLearning";
import { preferredStyle, suggestedMix } from "@/lib/style-learning";
import { useStyleLearning, recordEdit } from "@/lib/use-style-learning";
import "../smart-match.css";

type Source = { url: string; video: boolean; local?: boolean };
type Frame = ImageData;
type Text = (english: string, hindi: string) => string;
const samples = ["Sunset", "Snow", "Night"];
const errors = {
  media: "Choose a JPG, PNG or WebP up to 16 MB, or an MP4, WebM or MOV up to 512 MB.",
  decode: "Cannot read this shot. Try a different file or a screenshot.",
  worker: "Could not run the local colour tool. Reopen this page in a recent browser.",
};
function capture(el: HTMLImageElement | HTMLVideoElement, maxEdge = 1080) {
  const [w, h] =
    el instanceof HTMLVideoElement
      ? [el.videoWidth, el.videoHeight]
      : [el.naturalWidth, el.naturalHeight];
  if (!w || !h || w * h > 64000000) throw Error(errors.decode);
  const scale = Math.min(1, maxEdge / Math.max(w, h));
  const temp = document.createElement("canvas");
  temp.width = Math.max(1, Math.round(w * scale));
  temp.height = Math.max(1, Math.round(h * scale));
  const ctx = temp.getContext("2d");
  if (!ctx) throw Error(errors.decode);
  ctx.drawImage(el, 0, 0, temp.width, temp.height);
  return ctx.getImageData(0, 0, temp.width, temp.height);
}

function save(file: Blob, name: string) {
  const url = URL.createObjectURL(file);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 30000);
}

export function SmartMatch({
  initial,
  hindi = false,
  visible = true,
  sampleUrls = grades.map((g) => lookAsset(g)),
}: {
  initial?: { url: string; video: boolean };
  hindi?: boolean;
  visible?: boolean;
  sampleUrls?: string[];
}) {
  const t: Text = (en, hi) => (hindi ? hi : en);
  const book = useClients();
  const client = book?.clients.find((item) => item.id === book.selected);
  const niche = useCreatorProfile().filters?.niche ?? "";
  const [source, setSource] = useState<Source | undefined>(() =>
    initial ? { ...initial } : undefined,
  );
  const [frame, setFrame] = useState<Frame>();
  const [files, setFiles] = useState<File[]>([]);
  const [error, setError] = useState("");
  const [canGrab, setCanGrab] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const movie = useRef<HTMLVideoElement>(null);
  const cubeInput = useRef<HTMLInputElement>(null);
  const top = useRef<HTMLDivElement>(null);
  useEffect(
    () => () => {
      if (source?.local) URL.revokeObjectURL(source.url);
    },
    [source],
  );
  useEffect(() => {
    if (!visible) movie.current?.pause();
  }, [visible]);
  function change(next?: Source) {
    setError("");
    setFrame(undefined);
    setCanGrab(false);
    setSource(next);
    top.current?.scrollIntoView({ block: "nearest" });
  }
  function select(file: File) {
    const video = /^video\/(mp4|webm|quicktime|x-m4v)$/.test(file.type);
    if (
      (!video && !/^image\/(jpeg|png|webp)$/.test(file.type)) ||
      !file.size ||
      file.size > (video ? 512 : 16) * 1024 * 1024
    ) {
      setError(errors.media);
      return;
    }
    change({
      url: URL.createObjectURL(file),
      video,
      local: true,
    });
  }
  function take(el: HTMLImageElement | HTMLVideoElement) {
    try {
      setFrame(capture(el));
      setError("");
    } catch {
      setError(errors.decode);
    }
  }
  return (
    <div className="sm-tool" ref={top}>
      <input
        ref={input}
        type="file"
        hidden
        aria-label="SmartMatch media"
        accept="image/png,image/jpeg,image/webp,video/mp4,video/webm,video/quicktime,video/x-m4v"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) select(f);
        }}
      />
      <input
        ref={cubeInput}
        type="file"
        hidden
        multiple
        accept=".cube"
        aria-label="Import 3D LUTs"
        onChange={(e) => {
          const list = Array.from(e.target.files ?? []);
          e.target.value = "";
          if (!list.length) return;
          if (list.length + files.length > maxFiles) {
            setError(t("Import up to four local LUTs at a time.", "एक बार में चार तक LUT चुनें।"));
            return;
          }
          setError("");
          setFiles([...files, ...list]);
        }}
      />
      {!frame && <ClientMemory key={client?.id ?? "personal"} t={t} book={book} client={client} />}
      {source ? (
        <>
          <div className="sm-bar">
            <h2>SmartMatch</h2>
            <button type="button" onClick={() => input.current?.click()}>
              <ArrowLeftRight />
              {t("Replace", "बदलें")}
            </button>
            <button type="button" aria-label="Remove shot" onClick={() => change()}>
              <X />
            </button>
          </div>
          {!frame &&
            (source.video ? (
              <div className="sm-movie">
                <video
                  key={source.url}
                  controls
                  playsInline
                  muted
                  src={source.url}
                  ref={movie}
                  preload="auto"
                  onLoadedData={() => setCanGrab(true)}
                  onSeeking={() => setCanGrab(false)}
                  onSeeked={() => setCanGrab(true)}
                  onError={() => setError(errors.decode)}
                />
                <p>
                  {t(
                    "Pause on a frame to check its colours.",
                    "रंग जाँचने के लिए वीडियो को किसी फ़्रेम पर रोकें।",
                  )}
                </p>
                <button
                  className="sm-main"
                  type="button"
                  disabled={!canGrab}
                  onClick={() => {
                    if (movie.current) {
                      movie.current.pause();
                      take(movie.current);
                    }
                  }}
                >
                  <Camera />
                  {t("Use this frame", "यह फ़्रेम चुनें")}
                </button>
              </div>
            ) : (
              <img
                key={source.url}
                hidden
                src={source.url}
                alt=""
                onLoad={(e) => take(e.currentTarget)}
                onError={() => setError(errors.decode)}
              />
            ))}
          {frame && (
            <Editor
              key={JSON.stringify([client?.id, client?.look])}
              client={client}
              book={book}
              frame={frame}
              niche={niche}
              files={files}
              t={t}
              video={source.video}
              reselect={() => setFrame(undefined)}
            />
          )}
        </>
      ) : (
        <>
          <div className="sm-hero">
            <img src={sampleUrls[0]} alt="" />
            <div className="sm-label">
              <Sparkles /> SmartMatch
            </div>
            <h2>{t("Find your best LUT", "अपने शॉट के लिए LUT चुनें")}</h2>
            <p>
              {t(
                "Compare presets or match a reference photo. Save your look and take it to your editor.",
                "प्रीसेट आज़माएँ या किसी फ़ोटो जैसे रंग पाएँ। अपना लुक सेव करें और LUT बनाएँ।",
              )}
            </p>
            <button type="button" onClick={() => input.current?.click()}>
              <ImagePlus />
              {t("Choose photo or video", "फ़ोटो या वीडियो चुनें")}
            </button>
          </div>
          <div className="sm-samples">
            <h3>{t("Try a sample shot", "सैंपल पर आज़माएँ")}</h3>
            <div>
              {samples.map((name, i) => (
                <button
                  type="button"
                  key={name}
                  onClick={() => change({ url: sampleUrls[i], video: false })}
                >
                  <img alt="" src={sampleUrls[i]} style={{ objectPosition: grades[i].focus }} />
                  <span>{name}</span>
                </button>
              ))}
            </div>
          </div>
        </>
      )}
      {error && <p role="alert">{error}</p>}
      {client ? (
        <p className="sm-privacy">
          <ShieldCheck />
          {t(
            "Client mode · Personal learning is paused for this shot.",
            "क्लाइंट मोड · यह शॉट आपकी निजी पसंद में नहीं जुड़ेगा।",
          )}
        </p>
      ) : (
        <StyleLearning t={t} niche={niche} />
      )}
      <div className="sm-import">
        <button
          type="button"
          disabled={files.length === maxFiles}
          onClick={() => cubeInput.current?.click()}
        >
          <FilePlus2 />
          {t("Import .cube", "अपना .cube जोड़ें")}
        </button>
        <small>
          {t(
            "4 free looks included. Add up to 4 local 3D LUTs, 16 MB each.",
            "4 फ़्री लुक के साथ 4 निजी 3D LUT जोड़ें। हर फ़ाइल 16 MB तक।",
          )}
        </small>
        {files.length > 0 && (
          <div>
            {files.map((f, i) => (
              <button
                type="button"
                key={i}
                onClick={() => {
                  setError("");
                  setFiles(files.filter((_, index) => index !== i));
                }}
              >
                {f.name.slice(0, 48)}
                <X />
              </button>
            ))}
          </div>
        )}
      </div>
      <p className="sm-privacy">
        <ShieldCheck />
        {t("Your media and LUTs stay on this device.", "आपकी फ़ाइलें इसी डिवाइस पर रहती हैं।")}
      </p>
    </div>
  );
}

type Preview = Extract<Reply, { type: "preview" }>;
type Selection = { match: Match; settings: Adjustments; undo?: Adjustments };
type Choice = Selection & { previous?: Selection };
function Editor({
  book,
  client,
  frame,
  niche,
  files,
  t,
  video,
  reselect,
}: {
  book: Brands | null;
  client?: Brand;
  frame: Frame;
  niche: Niche | "";
  files: File[];
  t: Text;
  video: boolean;
  reselect: () => void;
}) {
  const before = useRef<HTMLCanvasElement>(null);
  const after = useRef<HTMLCanvasElement>(null);
  const worker = useRef<Worker | null>(null);
  const version = useRef(0);
  const [list, setList] = useState<Match[]>([]);
  const [choice, setChoice] = useState<Choice>();
  const [stats, setStats] = useState<Preview["stats"]>();
  const [cut, setCut] = useState(50);
  const [showCaption, setShowCaption] = useState(true);
  const [busy, setBusy] = useState(false);
  const [rejected, setRejected] = useState<string[]>([]);
  const [failure, setFailure] = useState("");
  const [session, setSession] = useState(0);
  const learning = useStyleLearning();
  const [learningError, setLearningError] = useState(false);
  const recorded = useRef<Frame | null>(null);
  const afterExport = useRef<(() => void) | null>(null);
  const [reference, setReference] = useState<{ palette: Palette; settings?: Adjustments }>();

  useEffect(() => {
    setStats(undefined);
    setChoice(undefined);
    setList([]);
    setBusy(false);
    setFailure("");
    setRejected([]);

    let engine: Worker;
    try {
      engine = new Worker(new URL("../lib/smart-match.worker.ts", import.meta.url), {
        type: "module",
      });
    } catch {
      setFailure(errors.worker);
      return;
    }
    worker.current = engine;
    engine.onerror = () => setFailure(errors.worker);
    engine.onmessage = ({ data }: MessageEvent<Reply>) => {
      if (worker.current !== engine) return;
      if (data.type === "ranked") {
        setList(data.matches);
        setRejected(data.rejected);
        if (client) {
          setChoice(brandChoice(data.matches, client, !!reference));
          return;
        }
        const match = data.matches.find((m) => m.id === "reference") ?? data.matches[0];
        setChoice({
          match,
          settings: reference?.settings ?? neutral(reference ? 75 : match.best.strength),
        });
      } else if (data.type === "preview" && data.version === version.current) {
        const ctx = after.current?.getContext("2d");
        if (!ctx) {
          setFailure(errors.decode);
          return;
        }
        ctx.putImageData(new ImageData(data.pixels, frame.width, frame.height), 0, 0);
        setStats(data.stats);
      } else if (data.type === "export") {
        setBusy(false);
        save(data.file, "PreStore-SmartMatch.cube");
        afterExport.current?.();
        afterExport.current = null;
      } else if (data.type === "error") setFailure(data.message);
    };
    const pixels = frame.data.slice();
    engine.postMessage(
      {
        type: "analyse",
        pixels,
        files,
        reference: reference?.palette ?? client?.look.palette,
      } satisfies Request,
      [pixels.buffer],
    );
    return () => {
      afterExport.current = null;
      worker.current = null;
      engine.onmessage = null;
      engine.onerror = null;
      engine.terminate();
    };
  }, [frame, files, session, reference, client]);

  useEffect(() => {
    if (!choice) return;
    before.current?.getContext("2d")?.putImageData(frame, 0, 0);
    const job: Request = {
      type: "preview",
      version: version.current,
      id: choice.match.id,
      settings: choice.settings,
    };
    const timer = setTimeout(() => worker.current?.postMessage(job), 45);
    return () => clearTimeout(timer);
  }, [choice, frame]);

  if (failure)
    return (
      <div role="alert">
        {failure}
        <button type="button" onClick={() => setSession((n) => n + 1)}>
          <RotateCcw />
          Retry
        </button>
      </div>
    );
  if (!choice)
    return (
      <div className="sm-busy" role="status">
        <LoaderCircle className="animate-spin" />
        {t("Comparing 19 strengths per LUT…", "हर LUT को 19 स्तरों पर जाँच रहे हैं…")}
      </div>
    );
  const { match, settings, undo, previous } = choice;
  const preference = client ? undefined : preferredStyle(learning, niche);
  const personal = preference && list.find((item) => item.id === preference.id);
  const mix = personal && preference ? suggestedMix(preference, personal.best.strength) : 0;
  const applied =
    personal === match &&
    mix === settings.strength &&
    !settings.light &&
    !settings.saturation &&
    !settings.protect;
  const record = () => {
    // A save and a download of the same frame count only once. The frame
    // identity lives in React and is never hashed, transmitted or persisted.
    if (client || !learning?.active || recorded.current === frame) return;
    const result = recordEdit(niche, {
      id: match.id,
      settings,
      palette: match.id === "reference" ? reference?.palette : undefined,
    });
    if (result === "learned") recorded.current = frame;
    setLearningError(result === "unavailable");
  };
  function update(next: Choice) {
    ++version.current; // Reject the old preview even before the next effect runs.
    setStats(undefined);
    setChoice(next);
  }
  const ranges = [
    ["strength", t("Strength", "तीव्रता"), 0, 100],
    ["light", t("Midtones", "रोशनी"), -22, 22],
    ["saturation", t("Saturation", "रंग"), -50, 50],
    ["protect", t("Skin protection", "त्वचा के रंग की सुरक्षा"), 0, 100],
    ["warmth", t("Skin warmth", "त्वचा की गर्माहट"), -25, 25],
  ] as const;
  function slider([key, label, min, max]: (typeof ranges)[number]) {
    return (
      <label key={key} className="sm-range">
        {label}
        <input
          type="range"
          min={min}
          max={max}
          disabled={busy}
          value={settings[key] ?? 0}
          aria-label={label}
          onChange={(e) => update({ match, settings: { ...settings, [key]: +e.target.value } })}
        />
        <b>
          {settings[key] ?? 0}
          {key !== "warmth" ? "%" : ""}
        </b>
      </label>
    );
  }
  const withSkin = (next: Adjustments) =>
    client
      ? { ...next, protect: client.look.settings.protect, warmth: client.look.settings.warmth ?? 0 }
      : next;
  const fixed = withSkin(match.fix);
  const current: SavedLook | undefined = match.id.startsWith("custom-")
    ? undefined
    : {
        id: match.id,
        settings,
        ...(match.id === "reference"
          ? { palette: reference?.palette ?? client?.look.palette }
          : {}),
      };
  const fixes = [
    fixed.light > 0
      ? t("lift midtones", "रोशनी बढ़ाएँ")
      : fixed.light < 0
        ? t("lower midtones", "रोशनी घटाएँ")
        : "",
    fixed.saturation < 0 ? t("soften colour", "रंग हल्के करें") : "",
    fixed.protect > 0 ? t("protect skin tones", "त्वचा के रंग बचाएँ") : "",
  ].filter(Boolean);
  return (
    <>
      {rejected.map((warning, i) => (
        <p role="alert" key={i}>
          {warning}
        </p>
      ))}
      <ClientMemory
        t={t}
        book={book}
        client={client}
        current={current}
        shot
        showCaption={showCaption}
        toggleCaption={() => setShowCaption((value) => !value)}
        restore={() => {
          if (!client) return;
          if (reference) setReference(undefined);
          else update(brandChoice(list, client));
        }}
      />
      <LookActions
        clientMode={!!client}
        choice={choice}
        t={t}
        disabled={!stats || busy}
        reference={reference?.palette}
        changeReference={setReference}
        onSaved={record}
        recall={(look) => {
          if (look.palette) {
            setReference({ palette: look.palette, settings: look.settings });
          } else {
            const saved = list.find((m) => m.id === look.id);
            if (saved) update({ match: saved, settings: look.settings });
          }
        }}
      />
      <div className="sm-work">
        <div className="sm-screen">
          <div
            className="sm-frame"
            style={{
              aspectRatio: frame.width + "/" + frame.height,
              width: "min(100%, " + (frame.width / frame.height) * 43 + "svh)",
            }}
          >
            <canvas ref={before} width={frame.width} height={frame.height} />
            <canvas
              ref={after}
              width={frame.width}
              height={frame.height}
              style={{ clipPath: "inset(0 0 0 " + cut + "%)" }}
            />
            {client && showCaption && <CaptionSample client={client} t={t} />}
            {cut > 25 && <span>{t("Before", "पहले")}</span>}
            {cut < 75 && <span className="sm-right">{t("After", "बाद में")}</span>}
            <i style={{ left: cut + "%" }}>
              <MoveHorizontal />
            </i>
            <input
              type="range"
              aria-label="Compare before and after"
              value={cut}
              min={0}
              max={100}
              onChange={(e) => setCut(+e.target.value)}
            />
          </div>
        </div>
        <div className="sm-controls">
          <div className="sm-line">
            <div>
              <h3>{match.id === "reference" ? t("Reference", "रेफ़रेंस") : match.name}</h3>
              <small role="status">
                {stats
                  ? t(
                      stats.score +
                        "% fit · " +
                        (100 * stats.clipping).toFixed(1) +
                        "% new clipping",
                      stats.score +
                        "% मेल · " +
                        (100 * stats.clipping).toFixed(1) +
                        "% नई क्लिपिंग",
                    )
                  : t("Updating…", "बदल रहे हैं…")}
              </small>
            </div>
            <button
              type="button"
              aria-pressed={!!undo}
              disabled={busy}
              onClick={() => {
                update(
                  undo ? { match, settings: undo } : { match, settings: fixed, undo: settings },
                );
              }}
            >
              {undo ? (
                <>
                  <RotateCcw />
                  {t("Undo", "वापस")}
                </>
              ) : (
                <>
                  <Sparkles />
                  Auto Fix
                </>
              )}
            </button>
          </div>
          {slider(ranges[0])}
          <details className="sm-fine">
            <summary>
              {t("Fine-tune", "और बदलाव")}
              <ChevronDown />
            </summary>
            {ranges.slice(1, client ? 5 : 4).map(slider)}
            <p>
              {t(
                "Skin protection reduces tint on warm colours, including similar backgrounds. It does not detect faces.",
                "त्वचा जैसे गर्म रंगों पर असर कम होता है। इसमें बैकग्राउंड भी आ सकता है। चेहरे की पहचान नहीं होती।",
              )}
            </p>
            <button
              type="button"
              disabled={busy}
              onClick={() => update({ match, settings: withSkin(neutral(match.best.strength)) })}
            >
              <RotateCcw />
              {t("Reset adjustments", "बदलाव हटाएँ")}
            </button>
          </details>
          {client && stats && stats.clipping >= 0.02 && (
            <p className="cm-tip" role="status">
              {t(
                "Some highlights or shadows are losing detail. Try a lower strength for this shot.",
                "रोशनी या छाया में कुछ डिटेल खो रही है। इस शॉट के लिए तीव्रता घटाकर देखें।",
              )}
            </p>
          )}
          <p className="sm-advice">
            {undo ? t("Auto Fix applied", "Auto Fix लगा है") : "Auto Fix"} · {match.best.strength}%
            {fixes.length ? " · " + fixes.join(", ") : t(" recommended mix", " सुझाया गया स्तर")}
          </p>
        </div>
      </div>
      {previous ? (
        <div className="sm-personal">
          <span>
            <Check aria-hidden />
            {t("Trying your style", "अपनी स्टाइल का प्रीव्यू")}
          </span>
          <button type="button" disabled={busy} onClick={() => update(previous)}>
            <RotateCcw aria-hidden />
            {t("Undo style", "पिछला लुक")}
          </button>
        </div>
      ) : (
        personal && (
          <div className="sm-personal">
            <span>
              <Sparkles aria-hidden />
              {preference?.strength && mix < preference.strength
                ? t("Your style · adjusted for this shot", "आपकी स्टाइल · शॉट के हिसाब से")
                : t("Your style", "आपकी स्टाइल")}
            </span>
            {applied ? (
              <span>
                {personal.name} · {mix}% <Check aria-hidden />
              </span>
            ) : (
              <button
                type="button"
                disabled={!stats || busy}
                onClick={() =>
                  update({ match: personal, settings: neutral(mix), previous: choice })
                }
              >
                {t("Try", "आज़माएँ")} {personal.name} · {mix}%
              </button>
            )}
          </div>
        )
      )}
      {learningError && learning?.active && (
        <p role="alert">
          {t(
            "Could not learn from this shot. Check device storage.",
            "इस शॉट से सीख नहीं पाए। डिवाइस की स्टोरेज जाँचें।",
          )}
        </p>
      )}
      <div className="sm-ranking">
        <div>
          <h3>Fit Check</h3>
          <small>{t("Best of 19 strengths", "19 स्तरों में सबसे अच्छा")}</small>
        </div>
        <div className="sm-looks">
          {list.map((item) => (
            <button
              type="button"
              key={item.id}
              aria-pressed={item === match}
              disabled={busy}
              onClick={() =>
                update({ match: item, settings: withSkin(neutral(item.best.strength)) })
              }
            >
              <span>
                {item === match ? <Check /> : <i data-id={item.id} />}{" "}
                {item.id === "reference" ? t("Reference", "रेफ़रेंस") : item.name}
              </span>
              <strong>{item.best.score}%</strong>
            </button>
          ))}
        </div>
        <small>
          {t(
            "Fit estimates light, colour and detail at the suggested mix. Reference colours are approximate.",
            "स्कोर रोशनी, रंग और डिटेल का अनुमान है। रेफ़रेंस के रंग करीब लाने की कोशिश होती है।",
          )}
        </small>
      </div>
      <div className="sm-output">
        <button
          type="button"
          className="sm-main"
          disabled={!stats || busy}
          onClick={() => {
            setBusy(true);
            afterExport.current = !client && learning?.active ? record : null;
            worker.current?.postMessage({
              type: "export",
              version: version.current,
            } satisfies Request);
          }}
        >
          <Download />
          {busy ? t("Preparing…", "तैयार हो रहा है…") : t("Download .cube", ".cube डाउनलोड करें")}
        </button>
        <div>
          <button
            type="button"
            disabled={!stats || busy}
            onClick={() =>
              after.current?.toBlob((blob) => {
                if (blob) save(blob, "PreStore-preview.png");
                else setFailure(errors.decode);
              })
            }
          >
            <Camera />
            {t("Save preview", "प्रीव्यू सेव करें")}
          </button>
          {video && (
            <button type="button" disabled={busy} onClick={reselect}>
              <CirclePlus />
              {t("New frame", "दूसरा फ़्रेम")}
            </button>
          )}
        </div>
        <small>
          {t(
            "33-point SDR LUT · Apply at 100% in your editor. The mix is already included.",
            "33-पॉइंट SDR LUT को एडिटर में 100% पर लगाएँ। चुनी गई तीव्रता फ़ाइल में शामिल है।",
          )}
        </small>
      </div>
    </>
  );
}

function LookActions({
  clientMode,
  choice,
  t,
  disabled,
  reference,
  changeReference,
  onSaved,
  recall,
}: {
  clientMode: boolean;
  choice: Choice;
  t: Text;
  disabled: boolean;
  reference?: Palette;
  changeReference: (target?: { palette: Palette }) => void;
  onSaved: () => void;
  recall: (look: SavedLook) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const { look } = useCreatorProfile();
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const id = choice.match.id;
  const allowed = !id.startsWith("custom-");
  const current: SavedLook = {
    id,
    settings: choice.settings,
    ...(id === "reference" ? { palette: reference } : {}),
  };
  const same = !!look && JSON.stringify(look) === JSON.stringify(current);
  const busy = loading || disabled;
  const name = look?.palette
    ? t("Reference", "रेफ़रेंस")
    : grades.find((g) => g.id === look?.id)?.name;
  function remember(value?: SavedLook) {
    const saved = updateProfile({ look: value });
    if (saved && value) onSaved();
    setError(
      saved
        ? ""
        : t(
            "Device storage unavailable. Check browser settings.",
            "सेव नहीं हुआ। ब्राउज़र की स्टोरेज सेटिंग देखें।",
          ),
    );
  }
  async function pick(file: File) {
    setError("");
    if (!/^image\/(jpeg|png|webp)$/.test(file.type) || !file.size || file.size > 16 * 1024 * 1024) {
      setError(t("Use a JPG, PNG or WebP up to 16 MB.", "16 MB तक की JPG, PNG या WebP चुनें।"));
      return;
    }
    setLoading(true);
    const url = URL.createObjectURL(file);
    try {
      const img = new Image();
      img.src = url;
      await img.decode();
      changeReference({ palette: paletteFromImage(capture(img, 256).data) });
    } catch {
      setError(
        t(
          "Cannot read the colours. Choose another reference photo.",
          "रंग पढ़ नहीं पाए। दूसरी फ़ोटो चुनें।",
        ),
      );
    } finally {
      URL.revokeObjectURL(url);
      setLoading(false);
    }
  }
  return (
    <div className="sm-memory">
      <input
        hidden
        type="file"
        ref={input}
        accept="image/jpeg,image/png,image/webp"
        aria-label="Reference photo"
        disabled={busy}
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) void pick(f);
        }}
      />
      <div>
        <button type="button" disabled={busy} onClick={() => input.current?.click()}>
          {loading ? <LoaderCircle className="animate-spin" /> : <PaletteIcon />}
          {reference ? t("Change reference", "रेफ़रेंस बदलें") : t("Match reference", "रंग मिलाएँ")}
        </button>
        {reference && (
          <button
            type="button"
            aria-label={t("Remove reference", "रेफ़रेंस हटाएँ")}
            disabled={busy}
            onClick={() => changeReference()}
          >
            <X />
          </button>
        )}
        {!clientMode && allowed && (
          <button type="button" disabled={busy || same} onClick={() => remember(current)}>
            {same ? <Check /> : <Bookmark />}
            {same
              ? t("Saved", "सेव है")
              : look
                ? t("Replace saved look", "सेव लुक बदलें")
                : t("Save look", "लुक सेव करें")}
          </button>
        )}
      </div>
      {clientMode ? null : look ? (
        <div className="sm-recall">
          {!same ? (
            <button type="button" disabled={busy} onClick={() => recall(look)}>
              {t("Use saved", "सेव लुक लगाएँ")} · {name}
            </button>
          ) : (
            <small>
              {t("Saved on this device", "इस डिवाइस पर सेव है")} · {name}
            </small>
          )}
          <Link to="/store">{t("See picks", "सुझाव देखें")}</Link>
          <button type="button" onClick={() => remember()}>
            {t("Forget", "हटाएँ")}
          </button>
        </div>
      ) : (
        <small>
          {allowed
            ? t(
                "Save settings on this device for future shots and Store picks.",
                "अगले शॉट और स्टोर के सुझावों के लिए सेटिंग इसी डिवाइस पर सेव करें।",
              )
            : t("Imported LUTs stay in this session.", "अपनी LUT सिर्फ़ इस सेशन में रहेगी।")}
        </small>
      )}
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
