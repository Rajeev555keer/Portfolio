import { createContext, useContext, useEffect, useState, useSyncExternalStore } from "react";

export type AppLanguage = "en" | "hi";

type Preferences = {
  language: AppLanguage;
  theme: "light" | "dark" | "system";
  haptics: boolean;
};

const key = "rk.app.preferences.v1";
const defaults: Preferences = { theme: "light", haptics: true, language: "en" };

function load(): Preferences {
  try {
    const value = JSON.parse(localStorage.getItem(key) || "null");
    return {
      theme: value?.theme === "dark" || value?.theme === "system" ? value.theme : "light",
      haptics: value?.haptics !== false,
      language: value?.language === "hi" ? "hi" : "en",
    };
  } catch {
    return defaults;
  }
}

function listen(callback: () => void) {
  const media = window.matchMedia("(prefers-color-scheme: dark)");
  media.addEventListener("change", callback);
  return () => media.removeEventListener("change", callback);
}

function tap(ms: number | number[]) {
  try {
    navigator.vibrate?.(ms);
  } catch {
    // A browser or device can disable vibration.
  }
}

export function useAppPreferences(installed: boolean) {
  const [saved, setSaved] = useState<Preferences | null>(null);
  const preferences = saved ?? (installed ? load() : defaults);
  const systemDark = useSyncExternalStore(
    installed ? listen : () => () => {},
    () => installed && window.matchMedia("(prefers-color-scheme: dark)").matches,
    () => false,
  );
  const dark = preferences.theme === "system" ? systemDark : preferences.theme === "dark";
  const supported =
    installed && typeof navigator !== "undefined" && typeof navigator.vibrate === "function";

  useEffect(() => {
    // Web users and installed-app users share the same saved language.
    // Read after hydration to avoid a server/client language mismatch.
    setSaved(load());
    const sync = (event: StorageEvent) => {
      if (event.key === key || event.key === null) setSaved(load());
    };
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, []);

  useEffect(() => {
    if (!supported || !preferences.haptics) return;
    const feedback = (event: MouseEvent) => {
      if (!event.isTrusted || !(event.target instanceof Element)) return;
      const control = event.target.closest("button:enabled, a[href], summary");
      if (!control || control.matches('[data-no-haptic], [aria-disabled="true"]')) return;
      if (control.hasAttribute("data-celebrate")) tap([12, 48, 22]);
      else tap(control.matches('[type="submit"], [data-confirm]') ? 18 : 9);
    };
    document.addEventListener("click", feedback, true);
    return () => document.removeEventListener("click", feedback, true);
  }, [supported, preferences.haptics]);

  function update(patch: Partial<Preferences>) {
    const next = { ...preferences, ...patch };
    if (patch.haptics && supported) tap(12);
    setSaved(next);
    try {
      localStorage.setItem(key, JSON.stringify(next));
    } catch {
      // Keep settings usable for this session when storage is restricted.
    }
  }

  function notifyReady() {
    if (supported && preferences.haptics) tap([10, 42, 15]);
  }

  return { ...preferences, dark, supported, update, notifyReady };
}

export const AppPreferences = createContext<ReturnType<typeof useAppPreferences> | null>(null);

export function usePreferences() {
  const value = useContext(AppPreferences);
  if (!value) throw new Error("Missing app preferences");
  return value;
}
