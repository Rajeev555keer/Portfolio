import { createContext, useContext, useSyncExternalStore } from "react";

export const InstalledContext = createContext(false);
export const useInstalled = () => useContext(InstalledContext);

const displayMode = "(display-mode: standalone)";

// Only check fullscreen at launch. Expanding a video in a browser tab must
// not switch layouts, and an installed player should retain its app shell.
const appAtLaunch =
  typeof window !== "undefined" &&
  (window.matchMedia(displayMode).matches ||
    window.matchMedia("(display-mode: fullscreen) and (any-pointer: coarse)").matches);

export function isInstalledWindow() {
  return (
    appAtLaunch ||
    window.matchMedia(displayMode).matches ||
    ("standalone" in navigator && navigator.standalone === true)
  );
}

function subscribe(notify: () => void) {
  const query = window.matchMedia(displayMode);
  query.addEventListener?.("change", notify);
  return () => query.removeEventListener?.("change", notify);
}

// Keep server rendering and the browser's first hydration render identical.
export function useAppWindow() {
  return useSyncExternalStore(subscribe, isInstalledWindow, () => false);
}
