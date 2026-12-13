import { Link } from "@tanstack/react-router";
import { useEffect, useId, useRef, useState, type CSSProperties } from "react";
import { Check, ChevronsLeftRight, Download, RefreshCw } from "lucide-react";
import { grades, type Grade, cubePlanes, cubeSize, colorMatrix } from "@/lib/color-presets";
import { usePreferences } from "@/lib/app-preferences";

async function download(grade: Grade, report: (percent: number) => void) {
  const parts: string[] = [];
  for (const plane of cubePlanes(grade)) {
    parts.push(plane);
    if (parts.length < cubeSize) {
      report(Math.floor((100 * parts.length) / cubeSize));
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    }
  }
  const link = document.createElement("a");
  const url = URL.createObjectURL(new Blob(parts, { type: "application/octet-stream" }));
  link.href = url;
  link.download = "RK-" + grade.id + ".cube";
  try {
    document.body.append(link);
    link.click();
  } finally {
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 60000);
  }
}

export function DownloadPreset({ grade, cta = false }: { grade: Grade; cta?: boolean }) {
  const [progress, setProgress] = useState<number | null>(null);
  const { notifyReady } = usePreferences();
  const feedback = useRef(notifyReady);
  const running = useRef(false);
  const done = progress === 100;
  const failed = progress === -1;
  const busy = progress !== null && !done && !failed;

  useEffect(() => {
    feedback.current = notifyReady;
    return () => {
      feedback.current = () => {};
    };
  }, [notifyReady]);

  useEffect(() => {
    if (!done) return;
    const timer = window.setTimeout(() => setProgress(null), 3000);
    return () => window.clearTimeout(timer);
  }, [done]);

  async function start() {
    if (running.current) return;
    running.current = true;
    setProgress(0);
    try {
      await download(grade, setProgress);
      setProgress(100);
      feedback.current();
    } catch {
      setProgress(-1);
    } finally {
      running.current = false;
    }
  }
  return (
    <div className="download-item" data-ready={done}>
      <button
        type="button"
        className="lut-download"
        onClick={start}
        disabled={busy}
        aria-label={(failed ? "Retry download of " : "Download ") + grade.name + " LUT"}
      >
        <span data-grade={grade.id} aria-hidden="true" />
        <span className="grow">
          <strong>{cta ? "Download free" : grade.name}</strong>
          <small>
            {busy
              ? "Preparing .cube"
              : done
                ? "File ready · .cube"
                : failed
                  ? "Couldn’t prepare file · Retry"
                  : cta
                    ? grade.name + " · .cube"
                    : grade.detail + " · .cube"}
          </small>
        </span>
        {busy ? (
          <b aria-hidden="true">{progress}%</b>
        ) : done ? (
          <Check aria-hidden="true" />
        ) : failed ? (
          <RefreshCw aria-hidden="true" />
        ) : (
          <Download aria-hidden="true" />
        )}
      </button>
      {(busy || done) && (
        <div
          className="download-track"
          role="progressbar"
          aria-label={"Preparing " + grade.name}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={progress ?? 0}
        >
          <span style={{ transform: "scaleX(" + (progress ?? 0) / 100 + ")" }} />
        </div>
      )}
      <span role="status" className="sr-only">
        {done
          ? grade.name + " file ready"
          : failed
            ? "Download failed. Try again."
            : busy
              ? "Preparing " + grade.name
              : ""}
      </span>
    </div>
  );
}

export function FreePresets() {
  return (
    <section className="lut-list" aria-label="Free Presets">
      <h2>Free Presets</h2>
      {grades.map((g) => (
        <div className="free-download" key={g.id}>
          <DownloadPreset grade={g} />
          <Link
            to="/product/$productId"
            params={{ productId: g.id }}
            aria-label={"Watch " + g.name + " demo"}
          >
            Demo
          </Link>
        </div>
      ))}
    </section>
  );
}

export function CompareGrades({ preset }: { preset?: Grade }) {
  const id = useId().replace(/:/g, "");
  const [split, setSplit] = useState(60);
  const [loading, setLoading] = useState(true);
  const [selected, setGrade] = useState(grades[0]);
  const grade = preset ?? selected;
  return (
    <section className="lut-demo">
      <h2>Before &amp; After Preview</h2>
      <div
        className="lut-window"
        data-loading={loading}
        style={{ "--split": split + "%" } as CSSProperties}
      >
        <svg aria-hidden="true" width="0" height="0" className="absolute">
          <filter id={id} colorInterpolationFilters="sRGB">
            <feColorMatrix type="matrix" values={colorMatrix(grade)} />
          </filter>
        </svg>
        <img
          src={preset ? "/videos/rk-poolside.jpg" : "/videos/food-order-promo.jpg"}
          loading="lazy"
          alt={preset ? "Original poolside frame" : "Original frame from Food Order Promo"}
          onLoad={() => setLoading(false)}
          onError={() => setLoading(false)}
        />
        <img
          src={preset ? "/videos/rk-poolside.jpg" : "/videos/food-order-promo.jpg"}
          loading="lazy"
          alt=""
          style={{ filter: "url(#" + id + ")" }}
        />
        {split > 20 && <span>Before</span>}
        {split < 80 && <span className="lut-after">After</span>}
        <i aria-hidden="true">
          <ChevronsLeftRight />
        </i>
        <input
          type="range"
          min="0"
          max="100"
          value={split}
          onChange={(e) => setSplit(Number(e.target.value))}
          aria-label={"Compare original with " + grade.name}
          aria-valuetext={split + "% original, " + (100 - split) + "% graded"}
        />
      </div>
      {!preset && (
        <div className="lut-options" role="group" aria-label="Preview a color preset">
          {grades.map((g) => (
            <button
              key={g.id}
              type="button"
              aria-pressed={grade.id === g.id}
              onClick={() => setGrade(g)}
            >
              {g.name}
            </button>
          ))}
        </div>
      )}
    </section>
  );
}
