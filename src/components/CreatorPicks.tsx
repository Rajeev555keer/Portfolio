import { useContext, useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import { Check, ChevronRight, Film, SlidersHorizontal, Sparkles } from "lucide-react";
import { usePreferences } from "@/lib/app-preferences";
import { grades, lookAsset } from "@/lib/color-presets";
import { creatorPicks, lookStyle } from "@/lib/creator-picks";
import { defaultFilters, niches, type Filters } from "@/lib/creator-profile";
import { tr } from "@/lib/prestore-i18n";
import { software, type Pack } from "@/lib/store";
import { money } from "@/lib/studio";
import { updateProfile, useCreatorProfile } from "@/lib/use-creator-profile";
import { WishContext } from "@/lib/wishlist";
import { StyleLearning } from "./StyleLearning";
import { preferredStyle } from "@/lib/style-learning";
import { useStyleLearning } from "@/lib/use-style-learning";
import "../creator-picks.css";

export function SmartRecommendations({
  items,
  marketplace = false,
  loading = false,
  failed = false,
}: {
  items: Pack[];
  marketplace?: boolean;
  loading?: boolean;
  failed?: boolean;
}) {
  const { language } = usePreferences();
  const hi = language === "hi";
  const t = (en: string, hindi: string) => (hi ? hindi : en);
  const profile = useCreatorProfile();
  const learning = useStyleLearning();
  const wishlist = useContext(WishContext)?.items;
  const [open, setOpen] = useState(false);
  const [prompt, setPrompt] = useState("");
  const [draft, setDraft] = useState<Filters>();
  const [error, setError] = useState(false);
  const filters = draft ?? profile.filters ?? defaultFilters;
  const { editor, free, niche } = filters;
  const { look } = profile;
  const style = look && lookStyle(look);
  const grade = grades.find((g) => g.id === style);
  const matches = useMemo(
    () =>
      creatorPicks(items, {
        marketplace,
        filters,
        prompt,
        look,
        preference: preferredStyle(learning, filters.niche),
        wishlist: wishlist ?? [],
      }),
    [items, marketplace, filters, prompt, look, wishlist, learning],
  );
  const empty =
    marketplace && !items.some((p) => p.published && p.page?.sellerOwner && p.page.active === 1);
  const stored = !!profile.filters && JSON.stringify(profile.filters) === JSON.stringify(filters);
  const topics = niche ? niches[niche][hi ? 1 : 0] : "";
  const summary = [
    editor && software[editor],
    topics,
    free && t("Free only", "सिर्फ़ फ़्री"),
    look && (look.palette ? t("Reference", "रेफ़रेंस") : grade?.name),
  ]
    .filter(Boolean)
    .join(" · ");
  function persist(reset = false) {
    const ok = updateProfile(reset ? { filters: undefined, look: undefined } : { filters });
    setError(!ok);
    if (ok) {
      setDraft(undefined);
      if (reset) setPrompt("");
    }
  }

  function explain(row: (typeof matches)[number]) {
    if (row.similar) return t("Similar to your saved look", "आपके सेव लुक जैसा");
    if (row.learned) return t("Colours you often use", "आपके पसंदीदा रंग");
    if (row.maker) return t("Creator from your wishlist", "आपकी विशलिस्ट का क्रिएटर");
    if (row.topic) return niches[row.topic][hi ? 1 : 0];
    if (prompt.trim() && !hi && row.why !== "Fits your filters") return row.why;
    if (row.editor) return software[row.editor];
    if (row.pack.grade)
      return hi
        ? {
            "amber-film": "सुनहरी रोशनी",
            "arctic-blue": "ठंडे नीले रंग",
            "silver-mono": "ब्लैक एंड व्हाइट",
            "rose-dusk": "हल्का गुलाबी रंग",
          }[row.pack.id]
        : row.pack.grade.detail;
    return row.pack.kind + " · " + row.pack.tools.map((tool) => software[tool]).join(", ");
  }
  return (
    <section className="ps-ai-discovery creator-picks" aria-labelledby="ps-ai-head">
      <div className="ps-premium-section-heading">
        <div>
          <span className="ps-premium-eyebrow">
            <Sparkles aria-hidden />{" "}
            {marketplace
              ? t("CREATOR PICKS", "क्रिएटर के प्रोडक्ट")
              : t("PRESTORE PICKS", "प्रीस्टोर सुझाव")}
          </span>
          <h2 id="ps-ai-head">{t("For you", "आपके लिए")}</h2>
        </div>
        <button
          type="button"
          className="pick-tune"
          aria-expanded={open}
          aria-controls="pick-settings"
          onClick={() => setOpen(!open)}
        >
          <SlidersHorizontal aria-hidden />
          {t("Personalise", "पसंद चुनें")}
        </button>
      </div>
      {summary && <p className="ps-premium-helper">{summary}</p>}
      <div id="pick-settings" hidden={!open}>
        <div className="ps-ai-choices">
          <label>
            {t("Editor", "एडिटर")}
            <select
              value={editor}
              onChange={(e) =>
                setDraft({ ...filters, editor: e.target.value as Filters["editor"] })
              }
            >
              <option value="">{tr(language, "allTools")}</option>
              {Object.entries(software).map(([key, value]) => (
                <option key={key} value={key}>
                  {value}
                </option>
              ))}
            </select>
          </label>
          <label>
            {t("Content", "कंटेंट")}
            <select
              value={niche}
              onChange={(e) => setDraft({ ...filters, niche: e.target.value as Filters["niche"] })}
            >
              <option value="">{tr(language, "filterAll")}</option>
              {Object.entries(niches).map(([id, names]) => (
                <option key={id} value={id}>
                  {names[hi ? 1 : 0]}
                </option>
              ))}
            </select>
          </label>
          <label className="ps-ai-free">
            <input
              type="checkbox"
              checked={free}
              onChange={(e) => setDraft({ ...filters, free: e.target.checked })}
            />
            {t("Free only", "सिर्फ़ फ़्री")}
          </label>
        </div>
        <p className="ps-premium-note">
          {t(
            "Picks use your settings, saved look and creators in your wishlist. Search text stays on this page.",
            "सुझाव आपकी सेटिंग, सेव लुक और विशलिस्ट के क्रिएटर से मिलते हैं। खोज का टेक्स्ट सेव नहीं होता।",
          )}
        </p>
        <div className="pick-actions">
          <button
            type="button"
            onClick={() => persist()}
            disabled={stored || (!profile.filters && !editor && !niche && !free)}
          >
            {stored && <Check aria-hidden />}
            {stored
              ? t("Saved on device", "डिवाइस पर सेव है")
              : t("Save on device", "डिवाइस पर सेव करें")}
          </button>
          {(profile.filters || look || draft || prompt) && (
            <button type="button" onClick={() => persist(true)}>
              {look
                ? t("Clear filters & look", "फ़िल्टर और लुक हटाएँ")
                : t("Clear filters", "फ़िल्टर हटाएँ")}
            </button>
          )}
        </div>
        <StyleLearning t={t} niche={niche} />
        {error && (
          <p role="alert">
            {t(
              "Cannot update device storage. Check your browser settings.",
              "सेव नहीं हुआ। ब्राउज़र की स्टोरेज सेटिंग देखें।",
            )}
          </p>
        )}
      </div>
      {!empty && (
        <label className="ps-ai-prompt">
          <Sparkles aria-hidden />
          <input
            aria-label={t("Describe the editing product you need", "आपको कैसा प्रोडक्ट चाहिए")}
            type="search"
            value={prompt}
            maxLength={180}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder={t("Try “warm LUT under ₹500”", "जैसे “गर्म LUT ₹500 तक”")}
          />
        </label>
      )}
      <div className="ps-ai-results" aria-live="polite">
        {empty ? (
          <p className="ps-premium-helper">
            {loading
              ? tr(language, "marketLoading")
              : failed
                ? tr(language, "listingUnavailable")
                : t(
                    "No creator packs yet. Set your preferences now or try free PreStore looks.",
                    "अभी कोई क्रिएटर पैक नहीं है। अपनी पसंद सेव करें या प्रीस्टोर के फ़्री लुक आज़माएँ।",
                  )}
          </p>
        ) : matches.length ? (
          matches.map((row) => {
            const { pack } = row;
            return (
              <Link
                className="ps-ai-result"
                key={pack.id}
                to="/product/$productId"
                params={{ productId: pack.id }}
              >
                <span className="ps-ai-result-symbol">
                  {pack.grade ? (
                    <img src={lookAsset(pack.grade)} loading="lazy" alt="" />
                  ) : (
                    <Film aria-hidden />
                  )}
                </span>
                <span>
                  <strong>{pack.name}</strong>
                  <small>
                    {pack.page?.sellerName && pack.page.sellerName + " · "}
                    {explain(row)}
                  </small>
                </span>
                <span className="ps-ai-result-price">
                  {pack.price ? money(pack.price) : tr(language, "free")}
                </span>
                <ChevronRight aria-hidden />
              </Link>
            );
          })
        ) : (
          <p className="ps-premium-helper">
            {loading
              ? tr(language, "marketLoading")
              : t(
                  "No match. Try another editor, style or budget.",
                  "कोई मेल नहीं मिला। एडिटर, स्टाइल या बजट बदलें।",
                )}
          </p>
        )}
      </div>
      <div className="pick-links">
        <Link to="/finder" search={{ tab: "fit" }}>
          {look
            ? t("Reuse saved look", "सेव लुक लगाएँ")
            : t("Match a reference", "फ़ोटो से रंग मिलाएँ")}{" "}
          <ChevronRight aria-hidden />
        </Link>
        <Link to={marketplace ? "/store" : "/marketplace"}>
          {marketplace ? t("PreStore looks", "प्रीस्टोर लुक") : t("Creator packs", "क्रिएटर पैक")}{" "}
          <ChevronRight aria-hidden />
        </Link>
      </div>
    </section>
  );
}
