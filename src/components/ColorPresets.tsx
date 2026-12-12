import { useId, useState, type CSSProperties } from "react";
import { ChevronsLeftRight, Download } from "lucide-react";
import { grades, type Grade, createCube, colorMatrix } from "@/lib/color-presets";

function download(grade: Grade) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(
    new Blob([createCube(grade)], { type: "application/octet-stream" }),
  );
  link.download = "RK-" + grade.id + ".cube";
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(link.href), 60000);
}

export function DownloadPreset({ grade }: { grade: Grade }) {
  return (
    <button
      type="button"
      className="lut-download"
      onClick={() => download(grade)}
      aria-label={"Download " + grade.name + " LUT"}
    >
      <span data-grade={grade.id} aria-hidden="true" />
      <span className="grow">
        <strong>{grade.name}</strong>
        <small>{grade.detail} · .cube</small>
      </span>
      <Download aria-hidden="true" />
    </button>
  );
}

export function FreePresets() {
  return (
    <section className="lut-list" aria-label="Free Presets">
      <h2>Free Presets</h2>
      {grades.map((g) => (
        <DownloadPreset key={g.id} grade={g} />
      ))}
    </section>
  );
}

export function CompareGrades() {
  const id = useId().replace(/:/g, "");
  const [split, setSplit] = useState(60);
  const [grade, setGrade] = useState(grades[0]);
  return (
    <section className="lut-demo">
      <h2>Before &amp; After Preview</h2>
      <div className="lut-window" style={{ "--split": split + "%" } as CSSProperties}>
        <svg aria-hidden="true" width="0" height="0" className="absolute">
          <filter id={id} colorInterpolationFilters="sRGB">
            <feColorMatrix type="matrix" values={colorMatrix(grade)} />
          </filter>
        </svg>
        <img
          src="/videos/food-order-promo.jpg"
          loading="lazy"
          alt="Original frame from Food Order Promo"
        />
        <img
          src="/videos/food-order-promo.jpg"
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
    </section>
  );
}
