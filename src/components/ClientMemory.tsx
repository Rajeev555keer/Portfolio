import { useState } from "react";
import { Check, Copy, Plus, UsersRound } from "lucide-react";
import { grades } from "@/lib/color-presets";
import {
  brandGradeName,
  brief,
  captionStyles,
  newBrand,
  paces,
  positions,
  type Brand,
  type Brands,
  type ClientAction,
} from "@/lib/client-memory";
import { writeClients } from "@/lib/use-clients";
import type { SavedLook } from "@/lib/creator-profile";
import "../client-memory.css";

type Text = (en: string, hi: string) => string;

export function CaptionSample({ client, t }: { client: Brand; t: Text }) {
  if (client.caption === "off") return null;
  return (
    <div
      className={"cm-caption cm-" + client.caption}
      data-position={client.position}
      style={{
        color: client.text,
        background: client.caption === "boxed" ? client.primary : "transparent",
        textShadow:
          client.caption === "boxed" ? "none" : "0 1px 4px " + client.primary + ", 0 1px 8px #000",
      }}
    >
      {t("Your next", "आपकी अगली")} <b style={{ color: client.accent }}>{t("reel", "रील")}</b>
    </div>
  );
}

function Colour({
  label,
  value,
  update,
}: {
  label: string;
  value: string;
  update: (c: string) => void;
}) {
  const valid = /^#[0-9a-f]{6}$/i.test(value);
  return (
    <div className="cm-colour">
      <span>{label}</span>
      <input
        type="color"
        aria-label={label}
        value={valid ? value : "#000000"}
        onChange={(e) => update(e.target.value.toUpperCase())}
      />
      <input
        type="text"
        aria-label={label + " HEX"}
        value={value}
        required
        maxLength={7}
        pattern="#[0-9a-fA-F]{6}"
        placeholder="#123456"
        spellCheck={false}
        onChange={(e) => update(e.target.value.toUpperCase())}
      />
    </div>
  );
}

function ClientForm({
  initial,
  existing,
  save,
  cancel,
  remove,
  t,
}: {
  initial: Brand;
  existing: boolean;
  save: (brand: Brand) => void;
  cancel: () => void;
  remove: () => void;
  t: Text;
}) {
  const [draft, set] = useState(initial);
  const [confirm, setConfirm] = useState(false);
  const { look } = draft;
  const { settings } = look;
  const patch = (changes: Partial<Brand>) => set({ ...draft, ...changes });
  function range(key: "strength" | "protect" | "warmth", label: string) {
    const value = settings[key] ?? 0;
    return (
      <label className="cm-range">
        {label}
        <input
          type="range"
          aria-label={label}
          min={key === "warmth" ? -25 : 0}
          max={key === "warmth" ? 25 : 100}
          value={value}
          onChange={(e) =>
            patch({ look: { ...look, settings: { ...settings, [key]: Number(e.target.value) } } })
          }
        />
        <output>
          {value}
          {key !== "warmth" ? "%" : ""}
        </output>
      </label>
    );
  }
  return (
    <form
      className="cm-form"
      onSubmit={(e) => {
        e.preventDefault();
        save(draft);
      }}
    >
      <label>
        {t("Client name", "क्लाइंट का नाम")}
        <input
          type="text"
          value={draft.name}
          required
          maxLength={60}
          autoComplete="off"
          placeholder={t("Client or project name", "क्लाइंट या प्रोजेक्ट का नाम")}
          onChange={(e) => patch({ name: e.target.value })}
        />
      </label>
      <fieldset>
        <legend>{t("Colour grade & skin", "कलर ग्रेड और त्वचा")}</legend>
        <small>
          {t(
            "This grade previews automatically on the next shot. Fit Check picks a look per shot.",
            "अगले शॉट पर यही ग्रेड अपने आप दिखेगा। फ़िट चेक हर शॉट के लिए लुक चुनता है।",
          )}
        </small>
        <select
          aria-label={t("Client grade", "क्लाइंट ग्रेड")}
          value={look.id}
          onChange={(e) => {
            const id = e.target.value;
            patch({
              look:
                id === initial.look.id
                  ? {
                      ...initial.look,
                      settings: {
                        ...initial.look.settings,
                        protect: settings.protect,
                        warmth: settings.warmth,
                      },
                    }
                  : { id, settings: { ...settings, light: 0, saturation: 0 } },
            });
          }}
        >
          <option value="auto">{t("Fit Check for each shot", "हर शॉट के लिए फ़िट चेक")}</option>
          {grades.map((g) => (
            <option key={g.id} value={g.id}>
              {g.name}
            </option>
          ))}
          {initial.look.palette && (
            <option value="reference">{t("Saved reference", "सेव किया रेफ़रेंस")}</option>
          )}
        </select>
        {look.id !== "auto" && range("strength", t("Grade strength", "ग्रेड की तीव्रता"))}
        {range("protect", t("Protect skin", "त्वचा का रंग बचाएँ"))}
        {range("warmth", t("Skin warmth", "त्वचा की गर्माहट"))}
        <small>
          {t(
            "Warmth shifts skin-like colours cooler or warmer. Similar backgrounds can change too.",
            "गर्माहट घटाने या बढ़ाने से त्वचा जैसे रंग बदलते हैं। बैकग्राउंड पर भी असर हो सकता है।",
          )}
        </small>
      </fieldset>
      <fieldset>
        <legend>{t("Brand colours", "ब्रांड के रंग")}</legend>
        <div className="cm-palette">
          <Colour
            label={t("Primary", "मुख्य")}
            value={draft.primary}
            update={(primary) => patch({ primary })}
          />
          <Colour
            label={t("Accent", "हाइलाइट")}
            value={draft.accent}
            update={(accent) => patch({ accent })}
          />
          <Colour
            label={t("Text", "टेक्स्ट")}
            value={draft.text}
            update={(text) => patch({ text })}
          />
        </div>
      </fieldset>
      <fieldset>
        <legend>{t("Captions", "कैप्शन")}</legend>
        <div className="cm-pair">
          <select
            aria-label={t("Caption style", "कैप्शन स्टाइल")}
            value={draft.caption}
            onChange={(e) => patch({ caption: e.target.value as Brand["caption"] })}
          >
            {Object.entries(captionStyles).map(([id, [en, hi]]) => (
              <option key={id} value={id}>
                {t(en, hi)}
              </option>
            ))}
          </select>
          {draft.caption !== "off" && (
            <select
              aria-label={t("Caption position", "कैप्शन की जगह")}
              value={draft.position}
              onChange={(e) => patch({ position: e.target.value as Brand["position"] })}
            >
              {Object.entries(positions).map(([id, [en, hi]]) => (
                <option key={id} value={id}>
                  {t(en, hi)}
                </option>
              ))}
            </select>
          )}
        </div>
        {draft.caption !== "off" && (
          <>
            <div className="cm-sample">
              <CaptionSample client={draft} t={t} />
            </div>
            <label>
              {t("Font & caption rules", "फ़ॉन्ट और कैप्शन के नियम")}
              <input
                type="text"
                value={draft.captionNotes}
                maxLength={140}
                onChange={(e) => patch({ captionNotes: e.target.value })}
                placeholder={t(
                  "e.g. Inter Bold, 3 words per line",
                  "जैसे Inter Bold, 3 शब्द प्रति लाइन",
                )}
              />
            </label>
          </>
        )}
      </fieldset>
      <fieldset>
        <legend>{t("Editing preferences", "एडिटिंग की पसंद")}</legend>
        <select
          aria-label={t("Editing pace", "एडिटिंग की गति")}
          value={draft.pace}
          onChange={(e) => patch({ pace: e.target.value as Brand["pace"] })}
        >
          {Object.entries(paces).map(([id, [en, hi]]) => (
            <option key={id} value={id}>
              {t(en, hi)}
            </option>
          ))}
        </select>
        <textarea
          aria-label={t("Editing notes", "एडिटिंग नोट्स")}
          rows={2}
          value={draft.notes}
          maxLength={400}
          onChange={(e) => patch({ notes: e.target.value })}
          placeholder={t("Cuts, zooms, logo, music…", "कट, ज़ूम, लोगो, म्यूज़िक…")}
        />
      </fieldset>
      <small>
        {t(
          "Saved in this browser only. No media or imported LUT files are saved.",
          "सिर्फ़ इसी ब्राउज़र में सेव होगा। फ़ोटो, वीडियो या इम्पोर्ट की गई LUT फ़ाइलें सेव नहीं होंगी।",
        )}
      </small>
      <div className="cm-buttons">
        <button type="submit" className="cm-save">
          <Check />
          {t("Save client", "क्लाइंट सेव करें")}
        </button>
        <button type="button" onClick={cancel}>
          {t("Cancel", "रद्द करें")}
        </button>
        {existing && !confirm && (
          <button type="button" className="cm-delete" onClick={() => setConfirm(true)}>
            {t("Delete", "हटाएँ")}
          </button>
        )}
      </div>
      {confirm && (
        <div className="cm-buttons">
          <strong>{t("Delete this client's settings?", "क्लाइंट की सेटिंग हटाएँ?")}</strong>
          <button type="button" onClick={() => setConfirm(false)}>
            {t("Keep", "रखें")}
          </button>
          <button className="cm-delete" type="button" onClick={remove}>
            {t("Delete client", "क्लाइंट हटाएँ")}
          </button>
        </div>
      )}
    </form>
  );
}

export function ClientMemory({
  book,
  client,
  current,
  t,
  shot = false,
  showCaption,
  toggleCaption,
  restore,
}: {
  book: Brands | null;
  client?: Brand;
  current?: SavedLook;
  t: Text;
  shot?: boolean;
  showCaption?: boolean;
  toggleCaption?: () => void;
  restore?: () => void;
}) {
  const [edit, setEdit] = useState<{ initial: Brand; previous?: Brand }>();
  const [error, setError] = useState("");
  const [copy, setCopy] = useState<"done" | "manual">();
  const [updating, setUpdating] = useState(false);
  if (!book)
    return (
      <p role="alert">
        {t(
          "Client memory couldn't be read in this browser.",
          "इस ब्राउज़र में क्लाइंट की सेटिंग नहीं पढ़ पाए।",
        )}
      </p>
    );
  function act(action: ClientAction) {
    const result = writeClients(action);
    setError(
      result === "ok"
        ? ""
        : result === "duplicate"
          ? t("That name is already in use.", "इस नाम का क्लाइंट पहले से है।")
          : result === "invalid"
            ? t("Check the client name and colours.", "नाम और रंग जाँचें।")
            : result === "stale"
              ? t(
                  "This client changed in another tab. Reopen the form.",
                  "दूसरे टैब में बदलाव हुआ है। फ़ॉर्म फिर खोलें।",
                )
              : t(
                  "Could not save. Check browser storage.",
                  "सेव नहीं हुआ। ब्राउज़र की स्टोरेज जाँचें।",
                ),
    );
    if (result === "ok") {
      setEdit(undefined);
      setCopy(undefined);
      setUpdating(false);
    }
  }
  const [paceEn, paceHi] = paces[client?.pace ?? "balanced"];
  const s = client?.look.settings;
  const same =
    client &&
    current &&
    current.id === client.look.id &&
    JSON.stringify(current.palette) === JSON.stringify(client.look.palette) &&
    (["light", "saturation", "protect", "strength", "warmth"] as const).every(
      (key) => (s?.[key] ?? 0) === (current.settings[key] ?? 0),
    );
  return (
    <section className="cm" aria-label={t("Client memory", "क्लाइंट मेमोरी")}>
      <div className="cm-head">
        <UsersRound aria-hidden />
        {book.clients.length ? (
          <select
            aria-label={t("Current client", "चुना हुआ क्लाइंट")}
            value={book.selected}
            disabled={!!edit}
            onChange={(e) => act({ type: "select", id: e.target.value })}
          >
            <option value="">{t("Personal · no client", "अपना · बिना क्लाइंट")}</option>
            {book.clients.map((b) => (
              <option value={b.id} key={b.id}>
                {b.name}
              </option>
            ))}
          </select>
        ) : (
          <strong>{t("Client memory", "क्लाइंट मेमोरी")}</strong>
        )}
        {client && !edit && (
          <button
            type="button"
            onClick={() => {
              setEdit({ initial: client, previous: client });
              setError("");
            }}
          >
            {t("Edit", "बदलें")}
          </button>
        )}
        {!edit && (
          <button
            type="button"
            aria-label={t("Add client", "क्लाइंट जोड़ें")}
            onClick={() => {
              setError("");
              setEdit({ initial: newBrand(crypto.randomUUID(), client ? undefined : current) });
            }}
          >
            <Plus />
            {!book.clients.length && t("Add client", "क्लाइंट जोड़ें")}
          </button>
        )}
      </div>
      {edit ? (
        <ClientForm
          initial={edit.initial}
          existing={!!edit.previous}
          t={t}
          save={(value) => act({ type: "save", client: value, previous: edit.previous })}
          remove={() => edit.previous && act({ type: "delete", previous: edit.previous })}
          cancel={() => {
            setEdit(undefined);
            setError("");
          }}
        />
      ) : (
        client &&
        s && (
          <>
            <div className="cm-summary">
              <div className="cm-dots">
                {[client.primary, client.accent, client.text].map((value, i) => (
                  <b key={i} style={{ backgroundColor: value }} title={value} />
                ))}
              </div>
              <strong>
                {shot && same && <Check aria-hidden />}
                {brandGradeName(client.look)}
                {client.look.id !== "auto" && " · " + s.strength + "%"}
              </strong>
              <small>
                {t("Skin protection", "त्वचा की सुरक्षा")} {s.protect}% · {t("Warmth", "गर्माहट")}{" "}
                {s.warmth ?? 0}
              </small>
            </div>
            {shot && (
              <div className="cm-guidance">
                <p>
                  {t(captionStyles[client.caption][0], captionStyles[client.caption][1])}
                  {client.caption !== "off" &&
                    " · " +
                      t(positions[client.position][0], positions[client.position][1]) +
                      (client.captionNotes ? " · " + client.captionNotes : "")}
                </p>
                <p>
                  {t(paceEn, paceHi)}
                  {client.notes ? " · " + client.notes : ""}
                </p>
                <div className="cm-buttons">
                  {client.caption !== "off" && (
                    <button type="button" aria-pressed={showCaption} onClick={toggleCaption}>
                      {showCaption
                        ? t("Hide sample", "सैंपल हटाएँ")
                        : t("Show sample", "सैंपल दिखाएँ")}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        await navigator.clipboard.writeText(brief(client));
                        setCopy("done");
                      } catch {
                        setCopy("manual");
                      }
                    }}
                  >
                    <Copy />
                    {copy === "done" ? t("Copied", "कॉपी हुआ") : t("Copy brief", "नोट्स कॉपी करें")}
                  </button>
                </div>
                {copy === "manual" && (
                  <textarea
                    readOnly
                    aria-label="Client brief"
                    rows={5}
                    value={brief(client)}
                    onFocus={(e) => e.target.select()}
                  />
                )}
                <small>
                  {t(
                    "The LUT saves colour only. Use the caption sample and notes in your editor.",
                    "यह प्रीव्यू है। LUT में रंग के बदलाव हैं। कैप्शन और कट अपने एडिटर में लगाएँ।",
                  )}
                </small>
                {!same && (!updating || !current) && (
                  <div className="cm-buttons">
                    <button type="button" onClick={restore}>
                      {t("Use client grade", "क्लाइंट ग्रेड लगाएँ")}
                    </button>
                    {current && (
                      <button type="button" onClick={() => setUpdating(true)}>
                        {t("Save grade for client", "ग्रेड सेव करें")}
                      </button>
                    )}
                  </div>
                )}
                {updating && current && !same && (
                  <div className="cm-buttons">
                    <strong>
                      {t("Use this grade for future reels?", "अगली रील में यही ग्रेड सुझाएँ?")}{" "}
                      {brandGradeName(current)} · {current.settings.strength}%
                    </strong>
                    <button
                      type="button"
                      onClick={() =>
                        act({
                          type: "save",
                          previous: client,
                          client: { ...client, look: current },
                        })
                      }
                    >
                      {t("Update grade", "ग्रेड बदलें")}
                    </button>
                    <button type="button" onClick={() => setUpdating(false)}>
                      {t("Cancel", "रद्द करें")}
                    </button>
                  </div>
                )}
                {!current && (
                  <small>
                    {t(
                      "Imported LUTs stay in this session. Save a built-in or reference look for reuse.",
                      "इम्पोर्ट की गई LUT इसी सेशन में रहेगी। दोबारा इस्तेमाल के लिए प्रीसेट या रेफ़रेंस सेव करें।",
                    )}
                  </small>
                )}
              </div>
            )}
          </>
        )
      )}
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
