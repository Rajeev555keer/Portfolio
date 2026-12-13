import { colorMatrix } from "@/lib/color-presets";
import { useId } from "react";
import { LayoutGrid } from "lucide-react";
import type { Pack, Tool } from "@/lib/store";

export function SoftwareMark({ tool }: { tool?: Tool }) {
  return (
    <span className="software-mark" data-tool={tool} aria-hidden="true">
      {!tool ? (
        <LayoutGrid />
      ) : tool === "pr" ? (
        "Pr"
      ) : tool === "ae" ? (
        "Ae"
      ) : tool === "cc" ? (
        <svg
          viewBox="0 0 40 40"
          fill="none"
          stroke="currentColor"
          strokeWidth="3.5"
          strokeLinejoin="round"
        >
          <path d="M4 5 36 29H7V11H36L4 35" />
        </svg>
      ) : (
        <svg viewBox="0 0 40 40">
          {["#38c5f4", "#f54355", "#f8d044"].map((fill, i) => (
            <path
              key={fill}
              fill={fill}
              transform={"rotate(" + 120 * i + " 20 21)"}
              d="M20 20C15 20 12 13 12 9A8 8 0 0 1 28 9C28 13 25 20 20 20"
            />
          ))}
        </svg>
      )}
    </span>
  );
}

// Vector sleeves use local gradient IDs so artwork can repeat in the cart and carousel.
function Pattern({ id }: { id: string }) {
  const key = useId().replace(/:/g, "");
  const paint = "url(#" + key + ")";
  const colors =
    id === "flow"
      ? ["#4936ff", "#48fffe", "#fafaff", "#b99aff", "#7914ff"]
      : id === "orbit"
        ? ["#0026be", "#3caaff", "#e8fffb", "#23e7fc", "#2851ff"]
        : ["#de184f", "#ff7936", "#fff8d6", "#ffd691", "#f14154"];
  return (
    <svg
      className="sleeve-pattern"
      viewBox="0 0 240 180"
      preserveAspectRatio="xMidYMid slice"
      fill="none"
    >
      <defs>
        <linearGradient id={key} x1="0" y1="0" x2=".8" y2="1">
          {colors.map((color, i) => (
            <stop key={color} offset={i / 4} stopColor={color} />
          ))}
        </linearGradient>
      </defs>
      {id === "chroma" ? (
        <>
          <circle cx="132" cy="82" r="52" fill={paint} />
          {[
            "M-5 96 21 73 54 91 74 82 110 103 161 93 222 57 250 93V180H-5",
            "M-5 101 23 93 41 104 65 88 79 98 103 113 138 107 165 112 201 86 250 116V180H-5",
            "M-5 103 33 97 83 124 110 125 130 139 174 114 240 103V180H-5",
          ].map((d, i) => (
            <path key={d} d={d} fill={["#bc4856", "#652e4a", "#241935"][i]} />
          ))}
          {Array.from({ length: 10 }, (_, i) => (
            <path
              key={i}
              stroke="#ffb084"
              strokeWidth="1"
              opacity=".32"
              d={"M0 " + (136 + i * 4) + "H240"}
            />
          ))}
        </>
      ) : id === "orbit" ? (
        <g transform="translate(122 90) rotate(-28)">
          {Array.from({ length: 21 }, (_, i) => (
            <ellipse
              key={i}
              rx={90 - i * 1.4}
              ry={24 + i * 2.15}
              transform={"rotate(" + i * 6 + ")"}
              stroke={paint}
              strokeWidth="2"
            />
          ))}
        </g>
      ) : id === "type" || id === "pop" || id === "reel" ? (
        <g fill="currentColor">
          {Array.from({ length: 20 }, (_, i) => (
            <rect
              key={i}
              x={122 - 3}
              y={90 - 103}
              rx="6"
              width="12"
              height={i % 2 ? 68 : 59}
              transform={"rotate(" + i * 18 + " 122 90)"}
            />
          ))}
        </g>
      ) : id === "speed" || id === "cut" ? (
        <g stroke="currentColor" strokeWidth={9}>
          {Array.from({ length: 10 }, (_, i) => (
            <path key={i} d="M-90 0L-36 90 -90 180" transform={"translate(" + 38 * i + ")"} />
          ))}
        </g>
      ) : (
        <g transform="rotate(-23 120 90)">
          {Array.from({ length: 36 }, (_, i) => (
            <path
              key={i}
              d={
                "M-60 " +
                (80 + i * 2.8) +
                " C80 " +
                (-156 + i * 7) +
                " 132 " +
                (286 - i * 1.6) +
                " 304 " +
                (-10 + i * 2)
              }
              stroke={paint}
              strokeWidth={i % 8 === 0 ? 3 : 1.65}
              opacity={0.56 + i * 0.012}
            />
          ))}
        </g>
      )}
    </svg>
  );
}

export function PackArt({ pack, box = false }: { pack: Pack; box?: boolean }) {
  const filterId = "cover" + useId().replace(/[^A-Za-z0-9]/g, "");
  return (
    <span
      className={box ? "pack-art box-front" : "pack-art"}
      data-pack={pack.id}
      aria-hidden="true"
    >
      {pack.grade && !box ? (
        <>
          <svg width="0" height="0" className="absolute">
            <filter id={filterId} colorInterpolationFilters="sRGB">
              <feColorMatrix type="matrix" values={colorMatrix(pack.grade)} />
            </filter>
          </svg>
          <img
            className="grade-thumb"
            src="/videos/rk-poolside.jpg"
            alt=""
            style={{ filter: "url(#" + filterId + ")" }}
          />
        </>
      ) : (
        <Pattern id={pack.id} />
      )}
      <b>{pack.artwork}</b>
      {box ? (
        <>
          <span className="sleeve-brand">RK / EDITS</span>
          <span className="sleeve-foot">
            {pack.kind} <i />
          </span>
        </>
      ) : (
        <SoftwareMark tool={pack.tools[0]} />
      )}
    </span>
  );
}
