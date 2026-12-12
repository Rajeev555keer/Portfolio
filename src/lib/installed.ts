import { createContext, useContext, useSyncExternalStore } from "react";

export const InstalledContext = createContext(false);
export const useInstalled = () => useContext(InstalledContext);

const displayMode = "(display-mode: standalone)";

export function isInstalledWindow() {
  return (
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
