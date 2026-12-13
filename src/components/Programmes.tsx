import { Link } from "@tanstack/react-router";
import { useEffect, useState, useRef } from "react";
import { ArrowLeft, ArrowRight, Crown, Users, RefreshCw, Sparkles } from "lucide-react";
import { requestStudio, StudioFailure } from "@/lib/studio-api";
import type { Workspace } from "@/lib/studio";
import { money } from "@/lib/studio";
import { ended, monthlyPrice, type Offers } from "@/lib/programmes";
import { launchMembership } from "@/lib/razorpay-checkout";
import { PassPanel } from "./PassPanel";
import { AffiliatePanel } from "./AffiliatePanel";

type Input = Record<string, unknown>;
export type Actions = { busy: boolean; run: (body: Input, success?: string) => Promise<void> };
export type PanelProps = Actions & { data: Workspace };
function Guest({
  signup,
  affiliate,
  busy,
  run,
}: { signup: boolean; affiliate: boolean } & Actions) {
  const [create, setCreate] = useState(false);
  return (
    <form
      className="hub-card hub-form"
      onSubmit={(e) => {
        e.preventDefault();
        const fields = new FormData(e.currentTarget);
        void run({
          action: create ? "register" : "login",
          ...Object.fromEntries(fields),
          programme: affiliate ? "affiliate" : undefined,
        });
      }}
    >
      <h2>{create ? "Create a customer account" : "Sign in"}</h2>
      {signup && (
        <div className="hub-switch">
          <button type="button" aria-pressed={!create} onClick={() => setCreate(false)}>
            Sign in
          </button>
          <button type="button" aria-pressed={create} onClick={() => setCreate(true)}>
            New account
          </button>
        </div>
      )}
      {create && (
        <label>
          Name
          <input required maxLength={90} name="name" autoComplete="name" />
        </label>
      )}
      <label>
        Email
        <input name="email" type="email" required maxLength={180} autoComplete="username" />
      </label>
      <label>
        Password
        <input
          name="password"
          type="password"
          required
          minLength={12}
          maxLength={160}
          placeholder="At least 12 characters"
          autoComplete={create ? "new-password" : "current-password"}
        />
      </label>
      <button className="hub-primary" disabled={busy}>
        {create ? "Create account" : "Continue"} <ArrowRight />
      </button>
      <Link className="hub-plain" to="/projects" search={{ app: 1 }}>
        Have an invitation code? Activate account
      </Link>
    </form>
  );
}

export function Programmes({ affiliate = false }: { affiliate?: boolean }) {
  const [account, setAccount] = useState<Workspace | null>();
  const [offers, setOffers] = useState<Offers>();
  const [salesOpen, setSalesOpen] = useState(false);
  const [retry, setRetry] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const message = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let active = true;
    setAccount(undefined);
    setError("");
    setNotice("");
    async function load() {
      let ws: Workspace | null = null;
      try {
        ws = (await requestStudio()).workspace ?? null;
      } catch (e) {
        if (!(e instanceof StudioFailure && e.status === 401)) throw e;
      }
      const catalog = ws ? undefined : await requestStudio(undefined, true);
      const options = ws ? ws.programmes : catalog?.offers;
      if (active) setSalesOpen(!!(catalog?.paymentsOnline && catalog.products?.length));
      if (!options) throw Error();
      if (active) {
        setOffers(options);
        setAccount(ws);
      }
    }
    void load().catch(() => {
      if (active) setError("Could not load the studio. Check your connection.");
    });
    function changed(e: StorageEvent) {
      if (e.key === "rk.account.changed") window.location.reload();
    }
    window.addEventListener("storage", changed);
    return () => {
      active = false;
      window.removeEventListener("storage", changed);
    };
  }, [retry]);
  async function run(body: Input, success = "") {
    if (busy) return;
    setBusy(true);
    setError("");
    setNotice("");
    const update = (data?: Workspace | null) => {
      if (data) {
        setAccount(data);
        setOffers(data.programmes);
      }
    };
    try {
      const res = await requestStudio(body);
      update(res.workspace);
      if (body.action === "register" || body.action === "login") {
        try {
          localStorage.setItem("rk.account.changed", crypto.randomUUID());
        } catch {
          /* Optional cross-tab notification. */
        }
      }
      if (res.mandate) {
        const subscription = res.mandate.subscription;
        const result = await launchMembership(res.mandate);
        const confirmation = await requestStudio({
          action: result ? "confirmPass" : "refreshPass",
          subscription,
          ...result,
        });
        update(confirmation.workspace);
        const member = confirmation.workspace?.programmes.memberships.find(
          (m) => m.id === subscription,
        );
        success =
          member && member.through > Date.now()
            ? "Payment verified. Your downloads are ready."
            : result
              ? "Waiting for a paid invoice. Refresh the status before trying again."
              : "Checkout closed. Check status before resuming.";
      }
      if (body.action === "memberDownload") {
        if (!res.downloadUrl) throw Error("Your file is unavailable. Please retry.");
        window.location.assign(res.downloadUrl);
      }
      setNotice(success);
    } catch (e) {
      setError(
        e instanceof StudioFailure
          ? e.message
          : body.action === "startPass"
            ? "Checkout unavailable. Refresh your subscription status before retrying."
            : "Could not complete this request. Check your connection and retry.",
      );
      if (e instanceof StudioFailure && e.status === 401 && account) setAccount(null);
    } finally {
      setBusy(false);
      requestAnimationFrame(() => message.current?.scrollIntoView({ block: "nearest" }));
    }
  }
  const admin = account?.user.role === "admin";
  const current = admin
    ? undefined
    : account?.programmes.memberships.find((m) => !ended(m.status) || m.through > Date.now());
  const pass = current?.plan ?? offers?.plan;
  const rates = offers?.affiliates;
  return (
    <section className="app-page rk-hub growth">
      <div className="hub-line">
        <Link className="hub-plain" to="/store">
          <ArrowLeft /> Store
        </Link>
        {admin ? (
          <Link to="/projects" search={{ app: 1 }} hash="store" className="hub-badge">
            Admin dashboard
          </Link>
        ) : (
          <Link className="hub-plain" to="/profile">
            Profile
          </Link>
        )}
      </div>
      {account === undefined || !offers ? (
        <section className="hub-card" role="status">
          {error ? (
            <>
              {error}
              <button className="hub-secondary" onClick={() => setRetry((n) => n + 1)}>
                Try again
              </button>
            </>
          ) : (
            "Loading studio…"
          )}
        </section>
      ) : (
        <>
          <header className="hub-hero">
            <span>
              {affiliate ? (
                <>
                  <Users /> Affiliate programme
                </>
              ) : (
                <>
                  <Crown /> RK Studio Pass
                </>
              )}
            </span>
            <h1>
              {affiliate ? (
                rates?.percent + "% commission"
              ) : (
                <>
                  {money(pass?.price ?? monthlyPrice)}
                  <small> / month</small>
                </>
              )}
            </h1>
            <p>
              {affiliate
                ? "Earn on verified product sales made through your link."
                : pass
                  ? "Download the included packs and updates during each paid month."
                  : "Monthly access to a selection of Rajeev’s editing packs and updates."}
            </p>
            <span className="growth-state">
              {affiliate
                ? rates?.enabled
                  ? "Applications open"
                  : "Applications closed"
                : current
                  ? current.through > Date.now()
                    ? "Your paid plan"
                    : "Your subscription"
                  : pass?.open
                    ? "Open for subscriptions"
                    : pass
                      ? "New subscriptions paused"
                      : "Coming soon"}
            </span>
          </header>
          <div className="growth-message" ref={message}>
            {error ? (
              <p role="alert">{error}</p>
            ) : busy || notice ? (
              <p role="status">{busy ? "Please wait…" : notice}</p>
            ) : null}
          </div>
          {account ? (
            <>
              <div className="hub-line growth-identity">
                <p>{account.user.email}</p>
                <button
                  type="button"
                  className="hub-plain"
                  disabled={busy}
                  aria-label="Refresh account"
                  onClick={() => setRetry((n) => n + 1)}
                >
                  <RefreshCw />
                </button>
              </div>
              {affiliate ? (
                <AffiliatePanel data={account} busy={busy} run={run} />
              ) : (
                <PassPanel data={account} busy={busy} run={run} />
              )}
            </>
          ) : (
            <>
              {affiliate ? (
                <div className="hub-card">
                  <h2>How it works</h2>
                  {rates?.enabled && !salesOpen && (
                    <p className="hub-hint">
                      You can apply now. Commissions start when paid product sales open.
                    </p>
                  )}
                  <p>
                    Apply with your social channel. After approval, share your link and disclose
                    your commission. A visitor can opt in for 30 days on that device.
                  </p>
                  <p>
                    Only verified product sales after discounts qualify. Self-referrals,
                    subscriptions, projects and refunds are excluded. Rajeev handles payouts
                    manually.
                  </p>
                </div>
              ) : (
                <section className="hub-card">
                  <h2>{pass ? "Included products" : "Explore the presets"}</h2>
                  {pass ? (
                    <>
                      {pass.products.map((p) => (
                        <Link
                          key={p.id}
                          to="/product/$productId"
                          params={{ productId: p.id }}
                          className="hub-secondary"
                        >
                          {p.name}
                          <ArrowRight />
                        </Link>
                      ))}
                      <p>
                        Up to {pass.cycles} monthly payments. Cancel renewal from this page. Access
                        ends after your last paid period.
                      </p>
                    </>
                  ) : (
                    <>
                      <p>Try free looks while the first paid collection is being prepared.</p>
                      <Link to="/finder" className="hub-secondary">
                        <Sparkles /> AI Preset Finder
                      </Link>
                    </>
                  )}
                </section>
              )}
              <Guest
                affiliate={affiliate}
                signup={!!(affiliate ? rates?.enabled : pass?.open)}
                busy={busy}
                run={run}
              />
            </>
          )}
          <div className="hub-pair">
            <Link className="hub-secondary" to="/support">
              Support
            </Link>
            <Link className="hub-secondary" to="/refunds">
              Refund policy
            </Link>
          </div>
        </>
      )}
    </section>
  );
}
