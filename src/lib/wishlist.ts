import { createContext, useState, useCallback } from "react";
import { requestStudio } from "@/lib/studio-api";

const key = "rk.wishlist.v1";
function readGuest() {
  try {
    const ids: unknown = JSON.parse(localStorage.getItem(key) ?? "[]");
    if (Array.isArray(ids))
      return ids.filter((id): id is string => typeof id === "string").slice(0, 100);
  } catch {
    /* Storage may be blocked. */
  }
  return [];
}

export function useWishlist() {
  const [account, setAccount] = useState<boolean>();
  const [items, setItems] = useState<string[]>([]);
  const [guest, setGuest] = useState<string[]>([]);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const init = useCallback((ids?: string[]) => {
    const device = readGuest();
    setAccount(!!ids);
    setItems(ids ?? device);
    setGuest(ids ? device.filter((id) => !ids.includes(id)) : []);
  }, []);
  async function change(ids: string[], save: boolean, merge = false) {
    if (pending || account === undefined) return;
    setPending(true);
    setError("");
    try {
      const next = save
        ? [...new Set([...ids, ...items])]
        : items.filter((id) => !ids.includes(id));
      if (next.length > 100) throw Error("Remove something before saving more than 100 products.");
      if (account) {
        const result = await requestStudio({ action: "wishlist", ids, save });
        if (!result.wishlist) throw Error("Refresh to check your wishlist.");
        setItems(result.wishlist);
        if (merge) {
          setGuest([]);
          localStorage.removeItem(key);
        }
      } else {
        setItems(next);
        try {
          localStorage.setItem(key, JSON.stringify(next));
        } catch {
          setError("Device storage is blocked. Saves will only last on this page.");
        }
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn’t save changes. Please try again.");
    } finally {
      setPending(false);
    }
  }
  return { items, account, pending, guest, error, init, change };
}

export const WishContext = createContext<ReturnType<typeof useWishlist> | null>(null);
