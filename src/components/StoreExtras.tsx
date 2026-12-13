import { Link, useRouterState } from "@tanstack/react-router";
import { useState, useEffect } from "react";
import { ChevronRight, Sparkles, Users, Crown } from "lucide-react";
import { referralToken, setReferral } from "@/lib/referral";
import { requestStudio } from "@/lib/studio-api";
export function FinderShortcut() {
  return (
    <nav className="finder-shortcut" aria-label="Preset tools">
      <Link to="/finder">
        <Sparkles />
        <span>
          <b>AI Preset Finder</b>
          <small>Match a look from text or a photo</small>
        </span>
        <ChevronRight />
      </Link>
    </nav>
  );
}
export function StoreExtras() {
  return (
    <nav className="store-extras" aria-label="Programmes">
      <Link to="/membership">
        <Crown /> Studio Pass
      </Link>
      <Link to="/affiliates">
        <Users /> Affiliates
      </Link>
    </nav>
  );
}

export function ReferralNotice() {
  const search = useRouterState({ select: (s) => s.location.searchStr });
  const code = new URLSearchParams(search).get("ref")?.toUpperCase();
  const [dismissed, setDismissed] = useState("");
  const [saved, setSaved] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    setSaved(referralToken()?.code ?? "");
    setDismissed("");
    setError("");
  }, [search]);
  const pending = code && /^[A-Z0-9]{12}$/.test(code) && code !== saved && code !== dismissed;
  if (saved === undefined || (!pending && !saved)) return null;
  return (
    <aside className="rk-hub hub-card referral-notice">
      {pending ? (
        <>
          <p>
            This partner may earn a commission on your product purchases at no extra cost. Save this
            referral on this device for 30 days? It replaces any previous referral.
          </p>
          <div className="hub-pair">
            <button
              className="hub-secondary"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                try {
                  const { referral } = await requestStudio({ action: "referralLink", code });
                  if (!referral) throw Error();
                  setReferral(referral);
                  setSaved(referral.code);
                  setError("");
                } catch {
                  setError(
                    "Couldn’t save this link. Check that it’s active and browser storage is available.",
                  );
                } finally {
                  setBusy(false);
                }
              }}
            >
              Support affiliate
            </button>
            <button
              className="hub-plain"
              disabled={busy}
              onClick={() => {
                setDismissed(code);
                setError("");
              }}
            >
              Skip
            </button>
          </div>
        </>
      ) : (
        <div className="hub-line">
          <p>Referral saved · {saved}</p>
          <button
            className="hub-plain"
            onClick={() => {
              try {
                setReferral();
                setSaved("");
                setDismissed(code ?? "");
              } catch {
                setError("Remove the referral in your browser’s site data.");
              }
            }}
          >
            Remove
          </button>
        </div>
      )}
      {error && <p role="alert">{error}</p>}
    </aside>
  );
}
