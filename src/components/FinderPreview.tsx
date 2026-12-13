import { useEffect, useId, useRef, useState, type CSSProperties } from "react";
import { ScanLine, LoaderCircle, Play, Pause, ChevronsLeftRight, X, Aperture } from "lucide-react";
import { grades, lookAsset, type Grade } from "@/lib/color-presets";
import { previewMatrix, type Footage } from "@/lib/footage";

function clock(time: number) {
  return Math.floor(time / 60) + ":" + String(Math.floor(time % 60)).padStart(2, "0");
}

export function FinderPreview({
  media,
  visible,
  classify,
  vision,
  grade,
  select,
  remove,
}: {
  media: Footage;
  visible: boolean;
  vision: "ready" | "scanning" | "done" | "error";
  classify: () => void;
  grade: Grade;
  select: (g: Grade) => void;
  remove: () => void;
}) {
  const id = "rk-preview-" + useId().replace(/[^a-z0-9]/gi, "");
  const video = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    if (!visible) video.current?.pause();
  }, [visible]);
  const [split, setSplit] = useState(50);
  const [strength, setStrength] = useState(media.analysis.strength);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [error, setError] = useState(false);
  const a = media.analysis;
  const style = { filter: strength === 0 || split === 100 ? "none" : "url(#" + id + ")" };
  const ratio = media.width / media.height;
  const frameStyle = {
    "--cut": split + "%",
    aspectRatio: String(ratio),
    width: "min(100%, " + ratio * 47 + "svh, " + ratio * 29 + "rem)",
  } as CSSProperties;
  return (
    <div className="try-card">
      <div className="try-head">
        <span>
          <Aperture /> {grade.name} · {strength}%
        </span>
        <button type="button" aria-label="Remove footage" onClick={remove}>
          <X />
        </button>
      </div>
      <div className="try-stage">
        <div className="try-frame" style={frameStyle}>
          {/* The clipped colour transform and source share the same decoded video frame. */}
          <svg aria-hidden="true" width="0" height="0" className="absolute">
            <filter
              id={id}
              primitiveUnits="objectBoundingBox"
              colorInterpolationFilters="sRGB"
              x="0%"
              y="0%"
              width="100%"
              height="100%"
            >
              <feColorMatrix
                in="SourceGraphic"
                type="matrix"
                values={previewMatrix(grade, strength)}
                result="look"
              />
              <feFlood
                x={split / 100}
                y={0}
                width={1 - split / 100}
                height={1}
                floodColor="white"
                result="right"
              />
              <feComposite in="look" in2="right" operator="in" result="after" />
              <feComposite in="SourceGraphic" in2="right" operator="out" result="before" />
              <feComposite in="after" in2="before" operator="over" />
            </filter>
          </svg>
          {media.video ? (
            <video
              ref={video}
              aria-label="Your video preview"
              muted
              playsInline
              loop
              preload="auto"
              src={media.url}
              style={style}
              onPlay={() => setPlaying(true)}
              onPause={() => setPlaying(false)}
              onError={() => setError(true)}
              onTimeUpdate={(e) => setTime(e.currentTarget.currentTime)}
            />
          ) : (
            <img src={media.url} alt="Your photo preview" style={style} />
          )}
          {split > 26 && <span>Before</span>}
          {split < 74 && <span className="try-right">After</span>}
          <i>
            <ChevronsLeftRight />
          </i>
          <input
            type="range"
            aria-label="Compare original and preset"
            min="0"
            max="100"
            value={split}
            aria-valuetext={split + "% original"}
            onChange={(e) => setSplit(+e.target.value)}
          />
        </div>
      </div>
      {media.video && (
        <div className="try-play">
          <button
            type="button"
            aria-label={playing ? "Pause video" : "Play video"}
            onClick={() => {
              const v = video.current;
              if (!v) return;
              if (v.paused) void v.play().catch(() => setError(true));
              else v.pause();
            }}
          >
            {playing ? <Pause /> : <Play />}
          </button>
          <input
            aria-label="Video position"
            type="range"
            min={0}
            max={media.duration}
            step=".01"
            value={time}
            onChange={(e) => {
              const t = +e.target.value;
              setTime(t);
              if (video.current) video.current.currentTime = t;
            }}
          />
          <span>
            {clock(time)} / {clock(media.duration)}
          </span>
        </div>
      )}
      {error && <p role="alert">This browser couldn’t play the clip. Try MP4 or WebM.</p>}
      <div className="try-controls">
        <div className="try-options" role="group" aria-label="Preview a free LUT">
          {grades.map((g) => (
            <button
              type="button"
              key={g.id}
              aria-label={"Try " + g.name}
              aria-pressed={g.id === grade.id}
              onClick={() => select(g)}
            >
              <img src={lookAsset(g)} alt="" />
              {g.name.split(" ")[0]}
            </button>
          ))}
        </div>
        <label className="try-mix">
          Strength
          <input
            type="range"
            min="0"
            max="100"
            value={strength}
            onChange={(e) => setStrength(+e.target.value)}
          />
          <strong>{strength}%</strong>
        </label>
        <div className="try-toggle">
          {["Original", "Split", "Graded"].map((s, i) => (
            <button
              type="button"
              key={s}
              aria-pressed={split === [100, 50, 0][i]}
              onClick={() => setSplit([100, 50, 0][i])}
            >
              {s}
            </button>
          ))}
        </div>
      </div>
      <section className="shot-analysis">
        <div className="hub-line">
          <h3>Shot analysis</h3>
          <small>
            {media.video ? a.samples + " sampled frame" + (a.samples !== 1 ? "s" : "") : "Photo"} ·{" "}
            {media.width} × {media.height}
          </small>
        </div>
        <b>
          <i style={{ background: a.tone.color }} />
          {a.tone.name} · {a.exposure}
        </b>
        <dl>
          {[
            ["Brightness", a.brightness],
            ["Contrast", a.contrast],
            ["Chroma", a.saturation],
          ].map(([label, value]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{value}%</dd>
              <div className="meter" aria-hidden="true">
                <div style={{ width: value + "%" }} />
              </div>
            </div>
          ))}
        </dl>
        <p>{a.tips.join(" ")}</p>
        <small>Estimated from your original. Mixing only changes this preview.</small>
        {!!media.stills.length && (
          <div className="scene-ai" aria-live="polite">
            {vision === "done" ? (
              a.scene ? (
                <>
                  <b>
                    <ScanLine /> Likely scene · {a.scene.title}
                  </b>
                  <p>{a.scene.tip}</p>
                </>
              ) : (
                <p>Scene uncertain. Suggestions use colour and light.</p>
              )
            ) : (
              <>
                <button
                  type="button"
                  className="hub-secondary"
                  disabled={vision === "scanning"}
                  onClick={classify}
                >
                  {vision === "scanning" ? (
                    <>
                      <LoaderCircle className="animate-spin" /> Checking scene…
                    </>
                  ) : (
                    <>
                      <ScanLine />
                      Analyse scene with AI
                    </>
                  )}
                </button>
                <small>
                  {vision === "error"
                    ? "Scene detection unavailable. Check your connection or try a browser with WebGL. Your colour analysis still works."
                    : "On-device analysis. First use downloads up to 17 MB, including a model from Google. No footage is sent."}
                </small>
              </>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
