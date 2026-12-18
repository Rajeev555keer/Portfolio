import { useState } from "react";
import { ChevronDown, Sparkles } from "lucide-react";
import { grades } from "@/lib/color-presets";
import { niches, type Niche } from "@/lib/creator-profile";
import { minimumEdits, preferredStyle } from "@/lib/style-learning";
import { setLearning, useStyleLearning } from "@/lib/use-style-learning";
import "../style-learning.css";

export function StyleLearning({
  t,
  niche,
}: {
  t: (en: string, hi: string) => string;
  niche: Niche | "";
}) {
  const state = useStyleLearning();
  const [failed, setFailed] = useState(false);
  const edits = state?.contexts[niche || "general"]?.edits ?? 0;
  const preference = preferredStyle(state, niche);
  const name = grades.find((g) => g.id === preference?.id)?.name;
  const section = niche ? t(niches[niche][0], niches[niche][1]) : t("General", "सामान्य");
  const status = !state
    ? t("Off", "बंद")
    : !state.active
      ? t("Paused", "रुका है")
      : (name ??
        (edits < minimumEdits
          ? t("Learning", "सीख रहा है") + " " + edits + "/" + minimumEdits
          : t("Learning", "सीख रहा है")));
  function change(mode: Parameters<typeof setLearning>[0]) {
    setFailed(!setLearning(mode));
  }
  return (
    <details className="style-learning">
      <summary>
        <Sparkles aria-hidden />
        <strong>{t("Personal style", "आपकी स्टाइल")}</strong>
        <span aria-live="polite">{status}</span>
        <ChevronDown aria-hidden />
      </summary>
      <div>
        <p>
          {t(
            "Your browser learns colour and strength from the first save or .cube export per shot. No photos or imported LUTs are stored.",
            "हर शॉट से पहली बार लुक सेव करने या .cube बनाने पर रंग और तीव्रता सीखेगा। फ़ोटो और इम्पोर्ट की गई LUT सेव नहीं होंगी।",
          )}
        </p>
        <p>
          {t(
            "See suggestions after 3 or more shots show a clear pattern. Save a content type in Store to keep styles separate.",
            "3 या ज़्यादा शॉट में पसंद साफ़ होने पर सुझाव मिलेंगे। हर स्टाइल अलग रखने के लिए स्टोर में कंटेंट का प्रकार सेव करें।",
          )}
        </p>
        {state?.active && (
          <p className="style-count" role="status">
            {section} · {edits} {edits === 1 ? t("shot", "शॉट") : t("shots", "शॉट")}
            {name && " · " + name}
            {preference?.strength !== undefined && " · " + preference.strength + "%"}
          </p>
        )}
        <div>
          <button
            type="button"
            role="switch"
            aria-checked={!!state?.active}
            aria-label={t("Learn from my edits", "मेरे एडिट से सीखें")}
            onClick={() => change(state?.active ? "pause" : "start")}
          >
            {state?.active
              ? t("Pause learning", "सीखना रोकें")
              : state
                ? t("Resume learning", "फिर से सीखें")
                : t("Learn from my edits", "मेरे एडिट से सीखें")}
          </button>
          {state && (
            <button type="button" onClick={() => change("clear")}>
              {t("Clear all learning", "सीखी हुई पसंद मिटाएँ")}
            </button>
          )}
        </div>
        {failed && (
          <p role="alert">
            {t(
              "Couldn't update device storage. Check browser settings.",
              "डिवाइस पर बदलाव सेव नहीं हुआ। ब्राउज़र की सेटिंग देखें।",
            )}
          </p>
        )}
      </div>
    </details>
  );
}
