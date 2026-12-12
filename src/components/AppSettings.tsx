import { Moon, Sun, Vibrate } from "lucide-react";
import { motion } from "motion/react";
import { usePreferences } from "@/lib/app-preferences";

export function ThemeButton() {
  const { dark, update } = usePreferences();
  const Icon = dark ? Sun : Moon;
  return (
    <button
      type="button"
      className="app-theme-toggle glass grid shrink-0 place-items-center rounded-full text-primary"
      aria-label={dark ? "Switch to light mode" : "Switch to dark mode"}
      onClick={() => update({ theme: dark ? "light" : "dark" })}
    >
      <Icon key={String(dark)} aria-hidden="true" />
    </button>
  );
}

export function AppSettings() {
  const { theme, haptics, supported, update } = usePreferences();
  return (
    <section aria-label="App settings" className="app-settings">
      <h2>Appearance</h2>
      <div className="app-options" role="group" aria-label="Colour theme">
        {(["light", "dark", "system"] as const).map((option) => (
          <button
            type="button"
            key={option}
            aria-pressed={option === theme}
            onClick={() => update({ theme: option })}
          >
            {option === theme && (
              <motion.span
                layoutId="app-theme"
                className="app-choice"
                transition={{ type: "spring", stiffness: 420, damping: 35 }}
              />
            )}
            {option[0].toUpperCase() + option.slice(1)}
          </button>
        ))}
      </div>
      <button
        className="app-line w-full"
        type="button"
        role="switch"
        aria-checked={supported && haptics}
        aria-label="Haptic feedback"
        disabled={!supported}
        data-no-haptic
        onClick={() => update({ haptics: !haptics })}
      >
        <span className="flex items-center gap-2">
          <Vibrate aria-hidden="true" /> Haptic feedback
        </span>
        {supported ? (
          <span className="app-switch" aria-hidden="true" />
        ) : (
          <span className="text-xs text-muted-foreground">Unavailable</span>
        )}
      </button>
    </section>
  );
}
