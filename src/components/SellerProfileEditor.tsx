import { useId, useRef, useState, type FormEvent } from "react";
import { Link } from "@tanstack/react-router";
import { Camera, Check, Pencil, Store, X } from "lucide-react";
import { usePreferences } from "@/lib/app-preferences";
import { avatarLimit, avatarSide, type SellerProfile } from "@/lib/seller-profile";
import { SellerAvatar } from "./SellerAvatar";

// Crop on the device. Only a small, newly encoded square leaves the browser.
async function thumbnail(file: File) {
  if (!["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size > 8 * 1024 * 1024)
    throw Error("Unsupported file");
  const image = new Image();
  const url = URL.createObjectURL(file);
  try {
    image.src = url;
    await image.decode();
    const { naturalWidth: w, naturalHeight: h } = image;
    const side = Math.min(w, h);
    if (!side) throw Error("Invalid image");
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = avatarSide;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw Error("No canvas");
    ctx.fillStyle = "#eee9ff";
    ctx.fillRect(0, 0, avatarSide, avatarSide);
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(image, (w - side) / 2, (h - side) / 2, side, side, 0, 0, avatarSide, avatarSide);
    for (const quality of [0.88, 0.76, 0.62, 0.46, 0.3]) {
      const jpeg = canvas.toDataURL("image/jpeg", quality);
      const value = jpeg.split(",")[1];
      if (jpeg.startsWith("data:image/jpeg;base64,") && value && value.length <= avatarLimit)
        return value;
    }
    throw Error("Image too large");
  } finally {
    URL.revokeObjectURL(url);
  }
}

type Props = {
  seller: SellerProfile;
  disabled: boolean;
  onSaved: (seller: SellerProfile) => void;
};

export function SellerProfileEditor({ seller, disabled, onSaved }: Props) {
  const { language } = usePreferences();
  const hi = language === "hi";
  const title = hi ? "सेलर प्रोफ़ाइल एडिट करें" : "Edit seller profile";
  const headingId = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  const photoJob = useRef(0);
  const [draft, setDraft] = useState(seller);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);
  const [reading, setReading] = useState(false);
  const valid = draft.brand.trim().length >= 3;
  const busy = saving || reading;

  function open() {
    setDraft(seller);
    setSaved(false);
    setError("");
    setReading(false);
    dialog.current?.showModal();
  }
  async function choosePhoto(file: File) {
    const job = ++photoJob.current;
    setError("");
    setReading(true);
    try {
      const avatar = await thumbnail(file);
      if (job === photoJob.current) setDraft((previous) => ({ ...previous, avatar }));
    } catch {
      if (job === photoJob.current)
        setError(
          hi
            ? "8 MB तक की JPG, PNG या WebP फ़ोटो चुनें।"
            : "Choose a JPG, PNG or WebP photo up to 8 MB.",
        );
    } finally {
      if (job === photoJob.current) setReading(false);
    }
  }
  async function save(event: FormEvent) {
    event.preventDefault();
    if (!valid || busy) return;
    setSaving(true);
    setError("");
    const { sellerId, updated, brand, bio, avatar } = draft;
    try {
      const response = await fetch("/api/marketplace", {
        method: "POST",
        credentials: "same-origin",
        cache: "no-store",
        headers: { "Content-Type": "application/json", "X-PreStore-Marketplace": "1" },
        body: JSON.stringify({ action: "sellerProfile", sellerId, updated, brand, bio, avatar }),
      });
      if (response.status === 409) {
        setError(
          hi
            ? "प्रोफ़ाइल बदल गई है। पेज रीफ़्रेश करके फिर कोशिश करें।"
            : "Your profile changed. Refresh the page and try again.",
        );
        return;
      }
      if (response.status === 401 || response.status === 403) {
        setError(hi ? "अपना सेलर अकाउंट दोबारा खोलें।" : "Sign in to your seller account again.");
        return;
      }
      const result = await response.json();
      if (!response.ok || result.seller?.sellerId !== sellerId) throw Error("Save failed");
      onSaved(result.seller);
      setSaved(true);
      dialog.current?.close();
    } catch {
      setError(
        hi
          ? "सेव नहीं हुआ। नाम, बायो और फ़ोटो जाँचकर फिर कोशिश करें।"
          : "Couldn’t save. Check your shop name, bio and photo, then try again.",
      );
    } finally {
      setSaving(false);
    }
  }

  if (!seller.canEdit) return null;
  return (
    <div className="ps-profile-actions">
      <button type="button" disabled={disabled} onClick={open} aria-haspopup="dialog">
        <Pencil />
        {title}
      </button>
      {seller.isPublic && (
        <Link to="/creator/$sellerId" params={{ sellerId: seller.sellerId }}>
          <Store />
          {hi ? "दुकान देखें" : "View shop"}
        </Link>
      )}
      {saved && (
        <span role="status">
          <Check />
          {hi ? "प्रोफ़ाइल सेव हो गई" : "Seller profile saved"}
        </span>
      )}
      <dialog
        className="ps-profile-dialog"
        ref={dialog}
        aria-labelledby={headingId}
        onCancel={(event) => {
          if (saving) event.preventDefault();
        }}
        onClose={() => {
          photoJob.current++;
          setDraft(seller);
        }}
      >
        <form onSubmit={save} className="ps-market-form">
          <header>
            <h2 id={headingId}>{title}</h2>
            <button
              className="ps-profile-close"
              type="button"
              disabled={saving}
              aria-label={hi ? "बंद करें" : "Close"}
              onClick={() => dialog.current?.close()}
            >
              <X />
            </button>
          </header>
          <div className="ps-profile-preview">
            <SellerAvatar seller={draft} />
            <div>
              <strong>{draft.brand.trim() || (hi ? "दुकान का नाम" : "Shop name")}</strong>
              <small>{draft.sellerId}</small>
            </div>
          </div>
          <div className="ps-photo-controls">
            <input
              hidden
              style={{ display: "none" }}
              ref={picker}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              aria-label={hi ? "प्रोफ़ाइल फ़ोटो" : "Profile photo"}
              onChange={(event) => {
                const file = event.currentTarget.files?.[0];
                event.currentTarget.value = "";
                if (file) void choosePhoto(file);
              }}
            />
            <button type="button" disabled={busy} onClick={() => picker.current?.click()}>
              <Camera />
              {reading
                ? hi
                  ? "लोड हो रहा है…"
                  : "Loading…"
                : draft.avatar
                  ? hi
                    ? "फ़ोटो बदलें"
                    : "Change photo"
                  : hi
                    ? "फ़ोटो जोड़ें"
                    : "Add photo"}
            </button>
            {draft.avatar && (
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  setDraft({ ...draft, avatar: "" });
                  setError("");
                }}
              >
                {hi ? "फ़ोटो हटाएँ" : "Remove photo"}
              </button>
            )}
          </div>
          <label>
            <span>
              {hi ? "दुकान का नाम" : "Shop name"}
              <small>{draft.brand.length}/65</small>
            </span>
            <input
              type="text"
              autoComplete="off"
              required
              minLength={3}
              maxLength={65}
              disabled={saving}
              value={draft.brand}
              onChange={(e) => setDraft({ ...draft, brand: e.target.value })}
            />
            {!valid && (
              <small>{hi ? "कम से कम 3 अक्षर लिखें।" : "Enter at least 3 characters."}</small>
            )}
          </label>
          <label>
            <span>
              {hi ? "बायो (वैकल्पिक)" : "Bio (optional)"}
              <small>{draft.bio.length}/500</small>
            </span>
            <textarea
              rows={3}
              maxLength={500}
              disabled={saving}
              value={draft.bio}
              placeholder={hi ? "आप क्या बनाते हैं?" : "Tell buyers what you create"}
              onChange={(e) => setDraft({ ...draft, bio: e.target.value })}
            />
          </label>
          <p>
            {seller.isPublic
              ? hi
                ? "सेव करते ही नाम, बायो और फ़ोटो आपकी दुकान पर दिखेंगे।"
                : "Your name, bio and photo will appear on your shop when you save."
              : hi
                ? "दुकान लाइव होने पर नाम, बायो और फ़ोटो सबको दिखेंगे।"
                : "Your name, bio and photo will be public when your shop goes live."}
          </p>
          {error && <p role="alert">{error}</p>}
          <footer>
            <button type="button" disabled={saving} onClick={() => dialog.current?.close()}>
              {hi ? "रद्द करें" : "Cancel"}
            </button>
            <button type="submit" className="ps-market-primary" disabled={!valid || busy}>
              <Check />
              {saving ? (hi ? "सेव हो रहा है…" : "Saving…") : hi ? "सेव करें" : "Save changes"}
            </button>
          </footer>
        </form>
      </dialog>
    </div>
  );
}
