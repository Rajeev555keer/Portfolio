import { Layers3, Pause, Play, RotateCcw } from "lucide-react";
import { useEffect, useId, useState } from "react";
import room from "@/assets/horror-room-plate.webp";
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "./ui/dialog";

const stages = [
  {
    name: "Background",
    detail: "Moonlight picks out the window. The figure in the far corner stays in shadow.",
    color: "#557488",
  },
  {
    name: "Subject",
    detail: "The raised hand and close-up portrait give the eye a foreground to settle on.",
    color: "#ac9489",
  },
  {
    name: "Lantern light",
    detail: "Amber light on the hand and sleeve breaks through the cold blue of the room.",
    color: "#e7b761",
  },
  {
    name: "Title",
    detail:
      "The pale lettering fills the dark upper-left corner, clear of the face and the lantern.",
    color: "#e0e5dc",
  },
];

// Foreground silhouette in the original artwork's 1376 × 768 coordinate system.
const subjectOutline = `M0 768 V671 Q7 608 45 550 Q90 473 126 398 L135 368
  Q120 355 113 333 Q102 307 114 274 Q119 258 148 251 Q161 226 182 234
  Q200 201 221 218 Q234 224 245 215 Q268 202 281 229 L303 276 Q321 275 342 290
  Q365 307 352 338 Q340 366 315 385 Q288 408 254 418 L209 486 Q249 488 298 510
  Q329 475 366 460 Q397 439 442 452 L478 456 Q510 445 533 455 Q560 424 596 401
  L606 399 L614 342 Q591 345 581 314 Q570 283 582 254 Q580 233 582 213
  Q584 185 607 165 Q628 149 648 125 Q673 92 710 86 Q748 76 788 80
  Q836 69 854 99 Q879 105 887 139 Q905 166 905 211 Q912 253 885 286
  L864 316 Q881 304 877 338 Q873 378 848 394 L837 391 Q824 428 775 470
  L795 515 Q831 530 856 544 Q902 563 922 607 Q947 661 954 768 Z`;

export function HorrorLayerReveal({ image }: { image: string }) {
  return (
    <Dialog>
      <DialogTrigger asChild>
        <button
          type="button"
          className="inline-flex min-h-11 shrink-0 items-center gap-2 rounded-full border border-teal-900/25 bg-white/55 px-4 text-sm font-semibold text-teal-900 transition-colors hover:border-teal-800 hover:bg-white focus-visible:outline-teal-800"
        >
          <Layers3 aria-hidden="true" className="size-4" /> Explore layers
        </button>
      </DialogTrigger>
      <DialogContent className="max-h-[90dvh] w-[94vw] max-w-5xl gap-0 overflow-y-auto rounded-2xl border-white/15 bg-[#101517] p-0 text-[#edf1ee] shadow-2xl sm:rounded-2xl [&>button:last-child]:grid [&>button:last-child]:size-10 [&>button:last-child]:place-items-center">
        <div className="border-b border-white/10 px-5 py-4 pr-16 sm:px-7 sm:py-5">
          <DialogTitle className="text-2xl font-semibold tracking-tight">Horror Edit</DialogTitle>
          <DialogDescription className="mt-1 text-sm text-[#b0bab9]">
            A four-stage layer breakdown reconstructed from the finished artwork.
          </DialogDescription>
        </div>
        <RevealPlayer image={image} />
      </DialogContent>
    </Dialog>
  );
}

function RevealPlayer({ image }: { image: string }) {
  const clipId = useId();
  const [step, setStep] = useState(0);
  const [playing, setPlaying] = useState(false);
  const last = stages.length - 1;

  useEffect(() => {
    if (!playing) return;
    const timer = window.setTimeout(() => {
      const next = step + 1;
      setStep(next);
      if (next === last) setPlaying(false);
    }, 2000);
    return () => window.clearTimeout(timer);
  }, [playing, step, last]);

  return (
    <div className="grid items-start gap-5 p-4 sm:p-6 lg:grid-cols-[minmax(0,1fr)_12rem]">
      <figure className="min-w-0">
        <svg
          viewBox="0 0 1376 768"
          role="img"
          aria-label={`Horror Edit, ${stages[step].name} stage`}
          className="block w-full overflow-hidden rounded-lg border border-white/10 bg-black"
        >
          <defs>
            <clipPath id={clipId}>
              <path d={subjectOutline} />
            </clipPath>
          </defs>
          <image href={room} width="1376" height="768" />
          <g clipPath={`url(#${clipId})`}>
            <image
              href={image}
              width="1376"
              height="768"
              opacity={step >= 1 ? 1 : 0}
              className="brightness-[.74] saturate-[.25] transition-opacity duration-500 motion-reduce:transition-none"
            />
            <image
              href={image}
              width="1376"
              height="768"
              opacity={step >= 2 ? 1 : 0}
              className="transition-opacity duration-500 motion-reduce:transition-none"
            />
          </g>
          <image
            href={image}
            width="1376"
            height="768"
            opacity={step === last ? 1 : 0}
            className="transition-opacity duration-500 motion-reduce:transition-none"
          />
        </svg>
        <figcaption
          aria-live="polite"
          aria-atomic="true"
          className="mt-4 min-h-12 text-sm leading-relaxed text-[#c3cdcb]"
        >
          <span className="mr-2 font-semibold text-[#f0dbaf]">{stages[step].name}.</span>
          {stages[step].detail}
        </figcaption>
      </figure>
      <div>
        <div
          role="group"
          aria-label="Choose a layer"
          className="grid grid-cols-2 gap-2 lg:grid-cols-1"
        >
          {stages.map((stage, i) => (
            <button
              key={stage.name}
              type="button"
              aria-pressed={i === step}
              onClick={() => {
                setPlaying(false);
                setStep(i);
              }}
              className="flex min-h-11 items-center gap-2.5 rounded-lg border border-white/10 px-3 text-left text-sm text-[#c4cecd] transition-colors hover:bg-white/5 aria-pressed:border-[#c5a974]/65 aria-pressed:bg-[#292923] aria-pressed:text-[#f4e6c6]"
            >
              <span
                aria-hidden="true"
                className="size-2 rounded-full"
                style={{ backgroundColor: stage.color }}
              />
              {stage.name}
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={() => {
            if (step === last) setStep(0);
            setPlaying(!playing);
          }}
          className="mt-4 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-full bg-[#efdbb3] px-4 text-sm font-semibold text-[#23211d] transition-colors hover:bg-[#ffecc7]"
        >
          {playing ? (
            <Pause aria-hidden="true" className="size-4" />
          ) : step === last ? (
            <RotateCcw aria-hidden="true" className="size-4" />
          ) : (
            <Play aria-hidden="true" className="size-4" />
          )}
          {playing ? "Pause reveal" : step === last ? "Replay reveal" : "Play reveal"}
        </button>
      </div>
    </div>
  );
}
