import { useContext } from "react";
import { Heart } from "lucide-react";
import { WishContext } from "@/lib/wishlist";
import type { Pack } from "@/lib/store";
export function WishButton({ pack }: { pack: Pack }) {
  const state = useContext(WishContext)!;
  const on = state.items.includes(pack.id);
  return (
    <button
      type="button"
      className="wish-button"
      aria-pressed={on}
      disabled={state.pending || state.account === undefined}
      aria-label={
        on ? "Remove " + pack.name + " from wishlist" : "Save " + pack.name + " to wishlist"
      }
      onClick={() => void state.change([pack.id], !on)}
    >
      <Heart fill={on ? "currentColor" : "none"} />
    </button>
  );
}
