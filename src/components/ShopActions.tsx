import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { Check, ChevronDown, Share2, Users } from "lucide-react";
import { usePreferences } from "@/lib/app-preferences";
import type { SellerProfile } from "@/lib/seller-profile";

type Shop = Pick<SellerProfile, "sellerId" | "brand" | "username">;

export function ShopShare({ seller }: { seller: Shop }) {
  const hi = usePreferences().language === "hi";
  const [copied, setCopied] = useState(false);
  const [manual, setManual] = useState("");
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 2500);
    return () => clearTimeout(timer);
  }, [copied]);
  async function share() {
    // Use the permanent seller ID so a later rename cannot redirect a shared link.
    const url = new URL("/creator/" + seller.sellerId, window.location.origin).href;
    const title = seller.brand + " (@" + seller.username + ") · PreStore";
    setManual("");
    if (navigator.share) {
      try {
        await navigator.share({ title, text: title, url });
        return;
      } catch (err) {
        if (err instanceof Error && err.name === "AbortError") return;
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
    } catch {
      setManual(url);
    }
  }
  return (
    <>
      <button type="button" onClick={share} className="ps-share-shop" aria-live="polite">
        {copied ? <Check /> : <Share2 />}
        {copied ? (hi ? "लिंक कॉपी हुआ" : "Link copied") : hi ? "शेयर करें" : "Share"}
      </button>
      {manual && (
        <input
          className="ps-copy-shop"
          aria-label={hi ? "दुकान का लिंक" : "Shop link"}
          readOnly
          value={manual}
          onFocus={(e) => e.target.select()}
        />
      )}
    </>
  );
}

export function FollowingShops() {
  const hi = usePreferences().language === "hi";
  const [open, setOpen] = useState(false);
  const [shops, setShops] = useState<Shop[] | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    fetch("/api/experience?following=1", {
      credentials: "same-origin",
      cache: "no-store",
      signal: controller.signal,
    })
      .then(async (r) => {
        if (!r.ok) throw Error();
        const data = await r.json();
        if (!controller.signal.aborted) setShops(data.shops);
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true);
      });
    return () => controller.abort();
  }, [open]);
  return (
    <div className="ps-followed">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => {
          setShops(null);
          setFailed(false);
          setOpen(!open);
        }}
      >
        <Users />
        {hi ? "फॉलो की गई दुकानें" : "Shops you follow"}
        <ChevronDown />
      </button>
      {open &&
        (failed ? (
          <p role="alert">
            {hi
              ? "दुकानें लोड नहीं हुईं। फिर कोशिश करें।"
              : "Couldn’t load shops. Reopen to retry."}
          </p>
        ) : !shops ? (
          <p role="status">{hi ? "लोड हो रहा है…" : "Loading…"}</p>
        ) : !shops.length ? (
          <p>
            {hi
              ? "जिन दुकानों को आप फॉलो करेंगे, वे यहाँ दिखेंगी।"
              : "Shops you follow will appear here."}
          </p>
        ) : (
          shops.map((s) => (
            <Link key={s.sellerId} to="/creator/$sellerId" params={{ sellerId: s.sellerId }}>
              <strong>{s.brand}</strong>
              <span>@{s.username}</span>
            </Link>
          ))
        ))}
    </div>
  );
}
