import { Copy, Share2 } from "lucide-react";
import { useState } from "react";
import { site } from "@/data/site";
import { commissionMoney } from "@/lib/programmes";
import { money, when } from "@/lib/studio";
import type { PanelProps } from "./Programmes";

function ShareLink({ code }: { code: string }) {
  const [hint, setHint] = useState("");
  const url = site.url + "/store?ref=" + code;
  return (
    <div className="hub-card hub-form">
      <h2>Your referral link</h2>
      <input readOnly aria-label="Referral link" value={url} onFocus={(e) => e.target.select()} />
      <div className="hub-pair">
        <button
          className="hub-secondary"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(url);
              setHint("Link copied.");
            } catch {
              setHint("Select the link above and copy it.");
            }
          }}
        >
          <Copy /> Copy link
        </button>
        {typeof navigator !== "undefined" && !!navigator.share && (
          <button
            className="hub-secondary"
            onClick={async () => {
              try {
                await navigator.share({
                  url,
                  text: "I may earn a commission if you purchase an editing pack through this link.",
                });
              } catch {
                setHint("Link not shared. You can copy it instead.");
              }
            }}
          >
            <Share2 /> Share
          </button>
        )}
      </div>
      {hint && <p role="status">{hint}</p>}
    </div>
  );
}

export function AffiliatePanel({ data, busy, run }: PanelProps) {
  const { affiliates: config, partners, referrals } = data.programmes;
  const admin = data.user.role === "admin";
  const partner = partners[0];
  const open = referrals.reduce(
    (s, r) => s + (r.state === "paid" && !r.paid ? r.commission : 0),
    0,
  );
  const paid = referrals.reduce((s, r) => s + (r.paid ? r.commission : 0), 0);
  return (
    <>
      {admin ? (
        <form
          className="hub-card hub-form"
          key={String(config.enabled) + config.percent}
          onSubmit={(e) => {
            e.preventDefault();
            const fields = new FormData(e.currentTarget);
            void run(
              {
                action: "affiliateSettings",
                percent: Number(fields.get("percent")),
                enabled: fields.has("enabled"),
              },
              "Affiliate settings saved.",
            );
          }}
        >
          <h2>Affiliate settings</h2>
          <label>
            Commission per product sale (%)
            <input
              type="number"
              name="percent"
              min={1}
              max={100}
              required
              defaultValue={config.percent}
            />
          </label>
          <label className="hub-check">
            <input type="checkbox" name="enabled" defaultChecked={config.enabled} /> Accept
            applications and track new referrals
          </label>
          <p>
            New checkouts use this rate. Pausing the programme stops new referrals. Payouts remain
            manual.
          </p>
          <button className="hub-primary" disabled={busy}>
            Save affiliate settings
          </button>
        </form>
      ) : partner ? (
        <>
          <div className="hub-line">
            <h2>{partner.channel}</h2>
            <span className="hub-badge">{partner.status}</span>
          </div>
          {config.enabled && partner.status === "approved" ? (
            <ShareLink code={partner.code} />
          ) : (
            <p>
              {partner.status === "pending"
                ? "Rajeev will review your application. Check back here for your link."
                : "Your referral link is currently paused."}
            </p>
          )}
        </>
      ) : config.enabled ? (
        <form
          className="hub-card hub-form"
          onSubmit={(e) => {
            e.preventDefault();
            void run(
              { action: "applyAffiliate", channel: new FormData(e.currentTarget).get("channel") },
              "Application submitted for review.",
            );
          }}
        >
          <h2>Join the programme</h2>
          <label>
            Channel or social profile
            <input
              name="channel"
              placeholder="YouTube or Instagram handle"
              required
              minLength={2}
              maxLength={160}
            />
          </label>
          <label className="hub-check">
            <input type="checkbox" required /> I’ll disclose my commission whenever I share my link.
          </label>
          <button className="hub-primary" disabled={busy}>
            Apply for a link
          </button>
        </form>
      ) : (
        <p>Applications will open when Rajeev enables referrals.</p>
      )}
      <div className="hub-card">
        <h2>Commission rules</h2>
        <p>
          Disclose your commission when you share. Visitors choose whether to save your link for 30
          days on their device. A newer accepted link replaces it. Rates are set when checkout
          starts.
        </p>
        <p>
          Commission applies to verified product payments after discounts. Self-referrals,
          subscriptions, projects and refunds are excluded. Rajeev handles payouts manually.
        </p>
      </div>
      {admin && (
        <>
          <h2>Partners · {partners.length}</h2>
          {partners.map((p) => (
            <article key={p.person} className="hub-card">
              <div className="hub-line">
                <h3>{p.name}</h3>
                <span className="hub-badge">{p.status}</span>
              </div>
              <p>
                {p.channel} · {p.code} · {when(p.joined)}
              </p>
              <div className="hub-pair">
                {(["approved", "paused"] as const)
                  .filter((status) => status !== p.status)
                  .map((status) => (
                    <button
                      key={status}
                      className="hub-secondary"
                      disabled={busy}
                      onClick={() =>
                        void run(
                          { action: "affiliateStatus", person: p.person, status },
                          "Partner " + status + ".",
                        )
                      }
                    >
                      {status === "approved" ? "Approve" : "Pause"}
                    </button>
                  ))}
              </div>
            </article>
          ))}
        </>
      )}
      {(admin || partner) && (
        <>
          <div className="hub-card">
            <h2>Commissions</h2>
            <div className="hub-line">
              <span>Awaiting payout</span>
              <b>{commissionMoney(open)}</b>
            </div>
            <div className="hub-line">
              <span>Paid out</span>
              <b>{commissionMoney(paid)}</b>
            </div>
          </div>
          <h2>Referred orders · {referrals.length}</h2>
          {referrals.map((r) => {
            const person = partners.find((p) => p.person === r.partner);
            const eligible = r.state === "paid";
            return (
              <div className="hub-card" key={r.checkout}>
                <div className="hub-line">
                  <h3>{commissionMoney(r.commission)}</h3>
                  <span className="hub-badge">
                    {eligible
                      ? r.paid
                        ? "Paid out"
                        : "Awaiting payout"
                      : r.state === "refunded"
                        ? "Reversed"
                        : "Under review"}
                  </span>
                </div>
                {admin && (
                  <p>
                    {person?.name} · {person?.code} · {r.checkout}
                  </p>
                )}
                <p>
                  {when(r.date)} · {r.percent}% of {money(r.amount)}
                </p>
                {r.paid ? (
                  <p>
                    Payment recorded on {when(r.paid)} {r.reference && "· " + r.reference}
                    {!eligible && " · Reconcile this payout with Rajeev."}
                  </p>
                ) : admin && eligible ? (
                  <form
                    className="hub-form"
                    onSubmit={(e) => {
                      e.preventDefault();
                      const reference = new FormData(e.currentTarget).get("reference");
                      if (
                        window.confirm(
                          "Confirm that you already paid " +
                            commissionMoney(r.commission) +
                            " to " +
                            person?.name +
                            " outside the app? This records the payment only.",
                        )
                      )
                        void run(
                          { action: "settleReferral", checkout: r.checkout, reference },
                          "External payout recorded.",
                        );
                    }}
                  >
                    <label>
                      External payout reference
                      <input required minLength={3} maxLength={100} name="reference" />
                    </label>
                    <button className="hub-secondary" disabled={busy}>
                      Record completed payout
                    </button>
                  </form>
                ) : null}
              </div>
            );
          })}
        </>
      )}
    </>
  );
}
