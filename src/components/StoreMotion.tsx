import { useLayoutEffect, useRef, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import { RotateCcw } from "lucide-react";
import type { Pack } from "@/lib/store";
import { DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { tiltEvents, type Transfer } from "@/lib/store-motion";
import { PackArt } from "./PackArt";

export function FloatingPreview({ pack }: { pack: Pack }) {
  return (
    <div className="floating-preview" data-art={pack.id} {...tiltEvents}>
      <span className="preview-plane">
        <PackArt pack={pack} />
      </span>
    </div>
  );
}

const targets = {
  preview: ".store-dialog .floating-preview",
  cart: ".store-dialog .cart-line",
  banner: ".pack-banner",
  home: ".store-home .pack-card",
  shelf: ".store-dialog .store-grid .pack-card",
};

// One continuous cover travels between the scrolling list and the portaled dialog.
// Only animate a visual copy, leaving focus, cart updates and taps independent of timing.
export function SharedCover({ transfer, finish }: { transfer: Transfer; finish: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const layer = ref.current;
    if (!layer) return;
    let animation: Animation | undefined;
    let target: HTMLElement | null = null;
    const { pack, origin, to } = transfer;
    const frame = requestAnimationFrame(() => {
      target = document.querySelector<HTMLElement>(
        targets[to] + ' .pack-art[data-pack="' + pack.id + '"]',
      );
      if (!target) {
        finish();
        return;
      }
      const cart = to === "cart";
      const panel = target.closest<HTMLElement>(".store-dialog");
      if (cart && panel) {
        const overflow =
          target.getBoundingClientRect().bottom - panel.getBoundingClientRect().bottom;
        if (overflow > 0) panel.scrollTop += overflow + 16;
      }
      const end = target.getBoundingClientRect();
      if (!end.width || end.bottom < 0 || end.top > window.innerHeight) {
        finish();
        return;
      }
      const dx = origin.left - end.left,
        dy = origin.top - end.top;
      const sx = origin.width / end.width,
        sy = origin.height / end.height;
      Object.assign(layer.style, {
        left: end.left + "px",
        top: end.top + "px",
        width: end.width + "px",
        height: end.height + "px",
        visibility: "visible",
      });
      target.dataset.receiving = "true";
      const motion: Keyframe[] = [
        {
          transform: "translate(" + dx + "px," + dy + "px) scale(" + sx + "," + sy + ")",
          borderRadius: "10px",
        },
      ];
      if (cart) {
        motion.push({
          offset: 0.55,
          transform:
            "translate(" +
            dx * 0.45 +
            "px," +
            (dy * 0.45 - 25) +
            "px) rotate(-6deg) scale(" +
            (1 + (sx - 1) * 0.4) +
            "," +
            (1 + (sy - 1) * 0.4) +
            ")",
        });
      }
      motion.push({ transform: "none", borderRadius: cart ? "8px" : "14px" });
      animation = layer.animate(motion, {
        duration: cart ? 490 : 380,
        easing: "cubic-bezier(.2,.78,.22,1)",
        fill: "both",
      });
      animation.onfinish = finish;
    });
    return () => {
      cancelAnimationFrame(frame);
      layer.style.visibility = "hidden";
      if (target) delete target.dataset.receiving;
      if (animation) {
        animation.onfinish = null;
        animation.cancel();
      }
    };
  }, [transfer, finish]);
  return createPortal(
    <div ref={ref} className="shared-cover" aria-hidden="true">
      <PackArt pack={transfer.pack} />
    </div>,
    document.body,
  );
}

export function PurchasePreview({ cart, back }: { cart: Pack[]; back: () => void }) {
  const badge = useRef<HTMLDivElement>(null);
  return (
    <div className="purchase-preview">
      <DialogTitle>Purchase animation preview</DialogTitle>
      <div className="success-art" ref={badge} aria-hidden="true">
        {Array.from({ length: 16 }, (_, i) => (
          <i
            key={i}
            style={{ "--ray": i * 22.5 + "deg", "--delay": (i % 4) * 35 + "ms" } as CSSProperties}
          />
        ))}
        <svg
          viewBox="0 0 100 100"
          fill="none"
          stroke="currentColor"
          strokeWidth="6"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <circle cx="50" cy="50" r="44" pathLength="1" />
          <path d="m30 51 13 13 27-29" pathLength="1" />
        </svg>
      </div>
      <h3>Purchase successful</h3>
      <DialogDescription>Demo only. No order was placed or payment taken.</DialogDescription>
      <div className="preview-selection">
        <div>
          {cart.slice(0, 3).map((p) => (
            <PackArt key={p.id} pack={p} />
          ))}
        </div>
        <strong>{cart.length === 1 ? cart[0].name : cart.length + " items in your cart"}</strong>
      </div>
      <button className="shop-primary" type="button" onClick={back}>
        Back to cart
      </button>
      <button
        type="button"
        className="preview-replay"
        data-celebrate
        onClick={() => {
          for (const animation of badge.current?.getAnimations?.({ subtree: true }) ?? []) {
            animation.currentTime = 0;
            animation.play();
          }
        }}
      >
        <RotateCcw /> Replay animation
      </button>
    </div>
  );
}
