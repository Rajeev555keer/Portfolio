import { useMemo, useSyncExternalStore } from "react";
import { changeBrands, parseBrands, type ClientAction } from "./client-memory";

const key = "prestore.client-memory.v1";
function read() {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
function subscribe(change: () => void) {
  const sync = (e: StorageEvent) => {
    if (e.key === key || e.key === null) change();
  };
  window.addEventListener(key, change);
  window.addEventListener("storage", sync);
  return () => {
    window.removeEventListener(key, change);
    window.removeEventListener("storage", sync);
  };
}
export function useClients() {
  const raw = useSyncExternalStore(subscribe, read, () => null);
  return useMemo(() => parseBrands(raw), [raw]);
}

export function writeClients(action: ClientAction) {
  try {
    const book = parseBrands(localStorage.getItem(key));
    if (!book) return "invalid";
    const next = changeBrands(book, action);
    if (typeof next === "string") return next;
    if (next.clients.length) localStorage.setItem(key, JSON.stringify(next));
    else localStorage.removeItem(key);
    window.dispatchEvent(new Event(key));
    return "ok";
  } catch {
    return "unavailable";
  }
}
