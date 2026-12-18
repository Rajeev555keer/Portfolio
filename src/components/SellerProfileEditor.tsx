import { useId, useRef, useState, type FormEvent } from "react";
import { Link } from "@tanstack/react-router";
import { Camera, Check, ImagePlus, Instagram, Youtube, Pencil, Store, X } from "lucide-react";
import { usePreferences } from "@/lib/app-preferences";
import {
  avatarLimit,
  avatarSide,
  bannerWidth,
  bannerHeight,
  bannerLimit,
  normalizeUsername,
  validUsername,
  socialLink,
  type SellerProfile,
} from "@/lib/seller-profile";
import { SellerCover } from "./SellerCover";
import { ShopShare } from "./ShopActions";
import { SellerAvatar } from "./SellerAvatar";

// Crop on the device. Only a small, newly encoded JPEG leaves the browser.
async function thumbnail(file: File, cover: boolean) {
  if (!["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size > 8 * 1024 * 1024)
    throw Error("Unsupported file");
  const image = new Image();
  const url = URL.createObjectURL(file);
  try {
    image.src = url;
    await image.decode();
    const { naturalWidth: w, naturalHeight: h } = image;
    if (!w || !h) throw Error("Invalid image");
    const width = cover ? bannerWidth : avatarSide;
    const height = cover ? bannerHeight : avatarSide;
    const scale = Math.min(w / width, h / height);
    const sw = scale * width,
      sh = scale * height;
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw Error("No canvas");
    ctx.fillStyle = "#eee9ff";
    ctx.fillRect(0, 0, width, height);
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(image, (w - sw) / 2, (h - sh) / 2, sw, sh, 0, 0, width, height);
    for (const quality of [0.88, 0.76, 0.62, 0.46, 0.3, 0.2]) {
      const jpeg = canvas.toDataURL("image/jpeg", quality);
      const value = jpeg.split(",")[1];
      if (
        jpeg.startsWith("data:image/jpeg;base64,") &&
        value &&
        value.length <= (cover ? bannerLimit : avatarLimit)
      )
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
  const coverPicker = useRef<HTMLInputElement>(null);
  const photoJob = useRef(0);
  const [draft, setDraft] = useState(seller);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);
  const [reading, setReading] = useState(false);
  const username = normalizeUsername(draft.username);
  const nameOk = validUsername(username, draft.sellerId);
  const instagramOk = socialLink("instagram", draft.instagram) !== null;
  const youtubeOk = socialLink("youtube", draft.youtube) !== null;
  const valid = draft.brand.trim().length >= 3 && nameOk && instagramOk && youtubeOk;
  const busy = saving || reading;

  function open() {
    setDraft(seller);
    setSaved(false);
    setError("");
    setReading(false);
    dialog.current?.showModal();
  }
  async function choosePhoto(file: File, field: "banner" | "avatar") {
    const job = ++photoJob.current;
    setError("");
    setReading(true);
    try {
      const photo = await thumbnail(file, field === "banner");
      if (job === photoJob.current) setDraft((previous) => ({ ...previous, [field]: photo }));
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
    const { sellerId, updated, brand, bio, avatar, banner, instagram, youtube } = draft;
    try {
      const response = await fetch("/api/marketplace", {
        method: "POST",
        credentials: "same-origin",
        cache: "no-store",
        headers: { "Content-Type": "application/json", "X-PreStore-Marketplace": "1" },
        body: JSON.stringify({
          action: "sellerProfile",
          sellerId,
          updated,
          brand,
          bio,
          avatar,
          banner,
          username,
          instagram,
          youtube,
        }),
      });
      if (response.status === 409) {
        if ((await response.json()).error === "Username already taken.") {
          setError(
            hi
              ? "यह यूज़रनेम किसी और का है। दूसरा चुनें।"
              : "That username is taken. Choose another.",
          );
          return;
        }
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
      <div className="ps-owner-stats">
        <strong>@{seller.username}</strong>
        <span>
          {seller.followers} {hi ? "फॉलोअर्स" : seller.followers === 1 ? "follower" : "followers"}
        </span>
        <span>
          {seller.productCount}{" "}
          {hi ? "प्रोडक्ट" : seller.productCount === 1 ? "product" : "products"}
        </span>
      </div>
      <button type="button" disabled={disabled} onClick={open} aria-haspopup="dialog">
        <Pencil />
        {title}
      </button>
      <Link to="/creator/$sellerId" params={{ sellerId: "@" + seller.username }}>
        <Store />
        {seller.isPublic
          ? hi
            ? "दुकान देखें"
            : "View shop"
          : hi
            ? "प्रीव्यू देखें"
            : "Preview shop"}
      </Link>
      {seller.isPublic && <ShopShare seller={seller} />}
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
          <div className="ps-editor-art">
            <SellerCover banner={draft.banner} />
            <div className="ps-profile-preview">
              <SellerAvatar seller={draft} />
              <div>
                <strong>{draft.brand.trim() || (hi ? "दुकान का नाम" : "Shop name")}</strong>
                <small>@{username}</small>
              </div>
            </div>
          </div>
          <div className="ps-photo-controls">
            {(["avatar", "banner"] as const).map((field) => {
              const cover = field === "banner";
              const ref = cover ? coverPicker : picker;
              return (
                <div key={field}>
                  <input
                    hidden
                    style={{ display: "none" }}
                    ref={ref}
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    aria-label={
                      cover
                        ? hi
                          ? "कवर बैनर"
                          : "Cover banner"
                        : hi
                          ? "प्रोफ़ाइल फ़ोटो"
                          : "Profile photo"
                    }
                    onChange={(e) => {
                      const file = e.currentTarget.files?.[0];
                      e.currentTarget.value = "";
                      if (file) void choosePhoto(file, field);
                    }}
                  />
                  <button type="button" disabled={busy} onClick={() => ref.current?.click()}>
                    {cover ? <ImagePlus /> : <Camera />}
                    {cover
                      ? draft.banner
                        ? hi
                          ? "बैनर बदलें"
                          : "Change banner"
                        : hi
                          ? "बैनर जोड़ें"
                          : "Add banner"
                      : draft.avatar
                        ? hi
                          ? "फ़ोटो बदलें"
                          : "Change photo"
                        : hi
                          ? "फ़ोटो जोड़ें"
                          : "Add photo"}
                  </button>
                  {draft[field] && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => {
                        setDraft((prev) => ({ ...prev, [field]: "" }));
                        setError("");
                      }}
                    >
                      {cover
                        ? hi
                          ? "बैनर हटाएँ"
                          : "Remove banner"
                        : hi
                          ? "फ़ोटो हटाएँ"
                          : "Remove photo"}
                    </button>
                  )}
                </div>
              );
            })}
          </div>
          <small role="status">
            {reading
              ? hi
                ? "लोड हो रहा है…"
                : "Loading…"
              : hi
                ? "कवर 3:1 · JPG, PNG या WebP · 8 MB तक"
                : "Cover 3:1 · JPG, PNG or WebP · Up to 8 MB"}
          </small>
          <label>
            {hi ? "यूज़रनेम" : "Username"}
            <span className="ps-handle-input">
              <b aria-hidden="true">@</b>
              <input
                type="text"
                autoCapitalize="none"
                autoComplete="off"
                spellCheck={false}
                maxLength={24}
                value={draft.username}
                disabled={saving}
                required
                aria-invalid={!nameOk}
                onChange={(event) => {
                  setDraft({ ...draft, username: normalizeUsername(event.target.value) });
                  setError("");
                }}
              />
            </span>
            {!nameOk && (
              <small role="alert">
                {hi
                  ? "3 से 24 अक्षर रखें। अंग्रेज़ी अक्षर या अंक से शुरू करें। अंडरस्कोर भी चलेगा।"
                  : "Choose 3–24 letters, digits or underscores. Start with a letter or digit. Some names are reserved."}
              </small>
            )}
          </label>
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
            {draft.brand.trim().length < 3 && (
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
          <label>
            <span>
              <Instagram /> Instagram
            </span>
            <input
              type="text"
              autoCapitalize="none"
              autoComplete="off"
              spellCheck={false}
              maxLength={300}
              placeholder="@username"
              value={draft.instagram}
              disabled={saving}
              aria-invalid={!instagramOk}
              onChange={(e) => setDraft({ ...draft, instagram: e.target.value })}
            />
            {!instagramOk && (
              <small role="alert">
                {hi
                  ? "सही Instagram प्रोफ़ाइल लिंक या @नाम लिखें।"
                  : "Enter an Instagram profile URL or @handle."}
              </small>
            )}
          </label>
          <label>
            <span>
              <Youtube /> YouTube
            </span>
            <input
              type="text"
              autoCapitalize="none"
              autoComplete="off"
              spellCheck={false}
              maxLength={300}
              placeholder="youtube.com/@channel"
              value={draft.youtube}
              disabled={saving}
              aria-invalid={!youtubeOk}
              onChange={(e) => setDraft({ ...draft, youtube: e.target.value })}
            />
            {!youtubeOk && (
              <small role="alert">
                {hi
                  ? "सही YouTube चैनल लिंक या @नाम लिखें।"
                  : "Enter a YouTube channel URL or @handle."}
              </small>
            )}
          </label>
          <p>
            {seller.isPublic
              ? hi
                ? "सेव करते ही ये बदलाव दुकान पर दिखेंगे।"
                : "Saved changes will be public on your shop."
              : hi
                ? "दुकान लाइव होने पर ये जानकारी सबको दिखेगी।"
                : "These details will be public when your shop goes live."}
          </p>
          <footer>
            {error && <p role="alert">{error}</p>}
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
