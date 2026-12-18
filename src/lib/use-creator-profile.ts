import { useMemo, useSyncExternalStore } from "react";
import { parseProfile, type Profile } from "./creator-profile";

const key = "prestore.creator.v1";
function snapshot() {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
function subscribe(onChange: () => void) {
  function sync(e: StorageEvent) {
    if (e.key === key || e.key === null) onChange();
  }
  window.addEventListener("storage", sync);
  window.addEventListener(key, onChange);
  return () => {
    window.removeEventListener("storage", sync);
    window.removeEventListener(key, onChange);
  };
}
export function useCreatorProfile() {
  const raw = useSyncExternalStore(subscribe, snapshot, () => null);
  return useMemo(() => parseProfile(raw), [raw]);
}

// Merge only the changed part so editing filters won't discard a look saved in another tab.
export function updateProfile(change: Profile) {
  try {
    const profile = parseProfile(
      JSON.stringify({ ...parseProfile(localStorage.getItem(key)), ...change }),
    );
    if (profile.filters || profile.look) localStorage.setItem(key, JSON.stringify(profile));
    else localStorage.removeItem(key);
    window.dispatchEvent(new Event(key));
    return true;
  } catch {
    return false;
  }
}
