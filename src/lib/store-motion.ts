import type { PointerEvent } from "react";
import type { Pack } from "@/lib/store";

function tilt(event: PointerEvent<HTMLElement>) {
  if (
    !event.isPrimary ||
    (event.pointerType === "touch" && !event.buttons) ||
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  )
    return;
  const card = event.currentTarget;
  const bounds = card.getBoundingClientRect();
  const x = Math.max(0, Math.min(1, (event.clientX - bounds.left) / bounds.width));
  const y = Math.max(0, Math.min(1, (event.clientY - bounds.top) / bounds.height));
  card.style.setProperty("--lean-x", (0.5 - y) * 13 + "deg");
  card.style.setProperty("--lean-y", (x - 0.5) * 16 + "deg");
  card.style.setProperty("--light-x", x * 100 + "%");
  card.style.setProperty("--light-y", y * 100 + "%");
  card.dataset.tilt = "on";
}
function reset(event: PointerEvent<HTMLElement>) {
  delete event.currentTarget.dataset.tilt;
}

// Let the browser own horizontal carousels and vertical page scrolling.
export const tiltEvents = {
  onPointerDown: tilt,
  onPointerMove: tilt,
  onPointerLeave: reset,
  onPointerUp: reset,
  onPointerCancel: reset,
};

export type Destination = "preview" | "cart" | "banner" | "home" | "shelf";
export type Transfer = { pack: Pack; origin: DOMRect; to: Destination };

export function measureTransfer(
  pack: Pack,
  source: Element | null,
  to: Destination,
): Transfer | null {
  if (
    !source ||
    !Element.prototype.animate ||
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  )
    return null;
  const origin = source.getBoundingClientRect();
  if (!origin.width || origin.bottom <= 0 || origin.top >= window.innerHeight) return null;
  return { pack, origin, to };
}
