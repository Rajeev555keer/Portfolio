import { useMemo, useSyncExternalStore } from "react";
import type { Niche, SavedLook } from "./creator-profile";
import { learnLook, readLearning, type Learning } from "./style-learning";

const key = "prestore.style.v1";
function snapshot() {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
function subscribe(onChange: () => void) {
  const sync = (event: StorageEvent) => {
    if (event.key === key || event.key === null) onChange();
  };
  window.addEventListener(key, onChange);
  window.addEventListener("storage", sync);
  return () => {
    window.removeEventListener(key, onChange);
    window.removeEventListener("storage", sync);
  };
}

export function useStyleLearning() {
  const raw = useSyncExternalStore(subscribe, snapshot, () => null);
  return useMemo(() => readLearning(raw), [raw]);
}

function write(value: Learning | null) {
  if (value) localStorage.setItem(key, JSON.stringify(value));
  else localStorage.removeItem(key);
  window.dispatchEvent(new Event(key));
}

export function setLearning(mode: "start" | "pause" | "clear") {
  try {
    if (mode === "clear") write(null);
    else {
      const previous = readLearning(localStorage.getItem(key));
      write({ active: mode === "start", contexts: previous?.contexts ?? {} });
    }
    return true;
  } catch {
    return false;
  }
}

export function recordEdit(niche: Niche | "", look: SavedLook) {
  try {
    // Recheck consent at completion in case another tab paused or cleared it.
    const latest = readLearning(localStorage.getItem(key));
    if (!latest?.active) return "ignored";
    const next = learnLook(latest, niche, look);
    if (next === latest) return "ignored";
    write(next);
    return "learned";
  } catch {
    return "unavailable";
  }
}
