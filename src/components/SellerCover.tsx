import { useId } from "react";

export function SellerCover({ banner }: { banner: string }) {
  const id = useId().replace(/:/g, "");
  return (
    <div className="ps-cover" aria-hidden="true">
      {banner ? (
        <img src={`data:image/jpeg;base64,${banner}`} alt="" />
      ) : (
        <svg viewBox="0 0 768 256" fill="none" preserveAspectRatio="xMidYMid slice">
          <defs>
            <linearGradient id={id} x1="0" y1="0" x2="1" y2=".4">
              <stop stopColor="#8548ff" />
              <stop offset=".36" stopColor="#ffb5ed" />
              <stop offset=".56" stopColor="#ad8dff" />
              <stop offset=".84" stopColor="#7ef0ff" />
              <stop offset="1" stopColor="#9682ff" />
            </linearGradient>
          </defs>
          <g stroke={`url(#${id})`} strokeWidth="1.6">
            {Array.from({ length: 42 }, (_, i) => (
              <path
                key={i}
                opacity={0.26 + i * 0.014}
                d={`M-32 ${215 - 3 * i} C205 ${335 - 8 * i} 216 ${-182 + i * 16} 453 ${73 + i * 3} S702 ${-108 + i * 12} 838 ${32 + 4 * i}`}
              />
            ))}
          </g>
        </svg>
      )}
    </div>
  );
}
