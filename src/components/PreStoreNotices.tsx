import { useEffect, useState } from "react";
import { Bell, BellOff, Gift, Package, ShieldCheck } from "lucide-react";
import { requestStudio } from "@/lib/studio-api";
import { listingPack } from "@/lib/free-packs";
const key = "prestore.notice-preferences.v1";
export function AppReleaseNotices() {
  const [enabled, setEnabled] = useState(false);
  const [ready, setReady] = useState(false);
  const [products, setProducts] = useState<string[]>([]);
  const [error, setError] = useState("");
  useEffect(() => {
    try { setEnabled(localStorage.getItem(key) === "true"); } catch { /* Storage may be blocked. */ }
    setReady(true);
    let active = true;
    requestStudio(undefined,true).then(reply => {
      if (active) setProducts((reply.products ?? []).map(listingPack).filter(p=>p.published).slice(0,4).map(p=>p.name));
    }).catch(() => { if (active) setError("Can't check new products while offline."); });
    return () => { active = false; };
  }, []);
  function toggle() {
    const next=!enabled; setEnabled(next);
    try { localStorage.setItem(key,String(next)); }
    catch { setError("Your browser couldn't save notification preferences."); }
  }
  return (
    <section className="ps-notices" aria-label="News and notification preferences">
      <div className="ps-notices-header">
        <div><h2><Bell aria-hidden="true" /> What's new</h2><p>In-app notices, no spam.</p></div>
        <button type="button" role="switch" aria-checked={enabled} disabled={!ready} onClick={toggle}>{enabled ? <Bell aria-hidden="true" /> : <BellOff aria-hidden="true" />}{enabled ? "On" : "Off"}</button>
      </div>
      <p className="ps-quiet">This is an opt-in in-app news feed, not Android push notifications. It doesn't run in the background.</p>
      {enabled && <div className="ps-news-feed">
        <p><ShieldCheck aria-hidden="true" /> PreStore v1.0 APK available for download.</p>
        {products.length ? products.map(p=><p key={p}><Package aria-hidden="true" /> Available in Store: {p}</p>) : <p><Gift aria-hidden="true" /> Browse free LUTs in the Store.</p>}
      </div>}
      {error && <p role="status" className="ps-error">{error}</p>}
    </section>
  );
}
