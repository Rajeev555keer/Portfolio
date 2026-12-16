import { Languages, Moon, Sun, Vibrate } from "lucide-react";
import { motion } from "motion/react";
import { usePreferences } from "@/lib/app-preferences";
import { tr } from "@/lib/prestore-i18n";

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

export function LanguageToggle() {
  const { language, update } = usePreferences();
  const next = language === "en" ? "hi" : "en";
  return (
    <button
      type="button"
      className="ps-language-toggle glass"
      aria-label={language === "en" ? "Switch to Hindi" : "Switch to English"}
      title={language === "en" ? "हिंदी में देखें" : "View in English"}
      onClick={() => update({ language: next })}
    >
      <Languages aria-hidden="true" />
      <span lang={next}>{next === "hi" ? "हि" : "EN"}</span>
    </button>
  );
}

export function AppSettings() {
  const { theme, haptics, supported, language, update } = usePreferences();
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
      <h3 className="ps-settings-subtitle">{tr(language, "languageSetting")}</h3>
      <div className="app-options ps-language-options" role="group" aria-label="App language">
        {(["en", "hi"] as const).map((option) => (
          <button key={option} type="button" lang={option} aria-pressed={language === option}
            onClick={() => update({ language: option })}>
            {option === "en" ? "English" : "हिंदी"}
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
