/** A pair of fine, layered ribbons behind the editor, drawn once on the server. */
export function Ambient() {
  return (
    <div aria-hidden="true" className="studio-air">
      <svg viewBox="0 0 1440 680" preserveAspectRatio="none" fill="none">
        <defs>
          <linearGradient id="ribbon" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop stopColor="var(--ribbon, #6a62ed)" stopOpacity="0" />
            <stop offset=".35" stopColor="var(--ribbon, #7d6dff)" stopOpacity=".16" />
            <stop offset=".72" stopColor="var(--ribbon, #b083ff)" stopOpacity=".32" />
            <stop offset="1" stopColor="var(--ribbon, #739afa)" stopOpacity=".36" />
          </linearGradient>
        </defs>
        <g stroke="url(#ribbon)" strokeWidth=".9">
          {Array.from({ length: 30 }, (_, i) => (
            <path
              key={i}
              d={`M-100 ${505 + i * 6} C470 ${820 - i * 4}, 590 ${570 - i * 11}, 940 ${435 + i * 4} S1330 ${40 + i * 9}, 1600 ${45 + i * 4}`}
            />
          ))}
        </g>
      </svg>
    </div>
  );
}
