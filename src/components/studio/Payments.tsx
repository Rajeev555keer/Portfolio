import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link } from "@tanstack/react-router";
import { DownloadOnPC } from "../DownloadOnPC";
import {
  ArrowLeft,
  ArrowUpRight,
  Check,
  CreditCard,
  ExternalLink,
  LockKeyhole,
  ShieldCheck,
  CircleCheck,
  RefreshCw,
} from "lucide-react";
import { requestStudio } from "@/lib/studio-api";
import { money, when, type Workspace, type Checkout, type PaymentState } from "@/lib/studio";
import type { Pack } from "@/lib/store";
import { site } from "@/data/site";

type Callback = {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
};
type PaymentWindow = new (options: Record<string, unknown>) => { open: () => void };
declare global {
  interface Window {
    Razorpay?: PaymentWindow;
  }
}
let loader: Promise<PaymentWindow> | undefined;
function loadGateway() {
  if (window.Razorpay) return Promise.resolve(window.Razorpay);
  if (!loader)
    loader = new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = "https://checkout.razorpay.com/v1/checkout.js";
      script.async = true;
      const fail = () => {
        clearTimeout(timer);
        loader = undefined;
        script.remove();
        reject(new Error("Razorpay could not load. Check your connection and retry."));
      };
      const timer = setTimeout(fail, 20000);
      script.onload = () => {
        clearTimeout(timer);
        if (window.Razorpay) resolve(window.Razorpay);
        else fail();
      };
      script.onerror = fail;
      document.head.appendChild(script);
    });
  return loader;
}

function launch(Gateway: PaymentWindow, session: Checkout) {
  return new Promise<Callback | null>((resolve) => {
    const instance = new Gateway({
      key: session.key,
      amount: session.amount,
      order_id: session.order,
      currency: "INR",
      name: site.name,
      description: session.description,
      prefill: { email: session.email, name: session.name },
      theme: { color: "#6243df" },
      handler: (values: Callback) => resolve(values),
      modal: { ondismiss: () => resolve(null) },
    });
    instance.open();
  });
}
const statuses: Record<PaymentState, string> = {
  paid: "Payment confirmed.",
  pending: "Payment not confirmed yet. If you were charged, check the status before trying again.",
  authorized: "Waiting for payment capture. Please don’t pay again.",
  review: "Payment needs review. Contact Rajeev and do not pay again.",
  refunded: "Payment refunded.",
};
type PayProps = {
  amount: number;
  job?: string;
  products?: string[];
  coupon?: string;
  done: (state: PaymentState) => void;
  checkId?: string;
};
function message(e: unknown) {
  return e instanceof Error ? e.message : "Connection failed. Check your payment status.";
}

export function PayButton({ amount, job, products, coupon, done, checkId }: PayProps) {
  const [working, setWorking] = useState("");
  const [info, setInfo] = useState("");
  const [state, setState] = useState<PaymentState>();
  const [tracking, setTracking] = useState(checkId);
  const pending = useRef(false);
  const present = useRef(true);
  useEffect(() => {
    present.current = true;
    return () => {
      present.current = false;
    };
  }, []);
  function outcome(status?: PaymentState) {
    if (!status) throw new Error("Payment could not be confirmed. Check your status.");
    setState(status);
    setInfo(statuses[status]);
    if (status === "paid" || status === "refunded") done(status);
  }
  async function pay(checkOnly = false) {
    if (pending.current) return;
    pending.current = true;
    setWorking(checkOnly ? "Checking payment…" : "Preparing checkout…");
    setInfo("");
    let started = !!checkOnly;
    try {
      if (checkOnly) {
        outcome((await requestStudio({ action: "checkPayment", id: tracking })).status);
        return;
      }
      const Gateway = await loadGateway();
      if (!present.current) return;
      const session = await requestStudio({ action: "checkout", amount, job, products, coupon });
      if (!present.current) return;
      if (session.status) {
        setTracking(session.previous ? undefined : session.id);
        if (session.previous) {
          setInfo("A previous order overlaps this cart. Review it in Projects before paying.");
          setState("review");
          return;
        }
        outcome(session.status);
        return;
      }
      const order = session.checkout;
      if (!order || order.amount !== amount * 100)
        throw new Error("Order mismatch. Refresh and try again.");
      setTracking(order.id);
      setWorking("Checkout open…");
      started = true;
      const values = await launch(Gateway, order);
      setWorking("Verifying payment…");
      const result = await requestStudio(
        values
          ? {
              action: "confirm",
              id: order.id,
              razorpay_payment_id: values.razorpay_payment_id,
              razorpay_order_id: values.razorpay_order_id,
              razorpay_signature: values.razorpay_signature,
            }
          : { action: "checkPayment", id: order.id },
      );
      outcome(result.status);
    } catch (e) {
      setInfo(
        message(e) + (started ? " If charged, check status in Projects before paying again." : ""),
      );
    } finally {
      pending.current = false;
      setWorking("");
    }
  }
  return (
    <div className="pay-actions">
      {!checkId && (!state || state === "pending") && (
        <button
          type="button"
          disabled={!!working}
          className="hub-primary"
          onClick={() => void pay()}
        >
          <CreditCard />
          {working || "Pay " + money(amount) + " with Razorpay"}
        </button>
      )}
      {info && (
        <p className={state === "paid" ? "hub-success" : "pay-info"} role="status">
          {info}
        </p>
      )}
      {tracking && state !== "paid" && state !== "refunded" && (
        <button
          className="hub-secondary"
          type="button"
          disabled={!!working}
          onClick={() => void pay(true)}
        >
          <RefreshCw />
          {working || "Check payment status"}
        </button>
      )}
    </div>
  );
}

type Run = (body?: Record<string, unknown>, success?: string) => Promise<void>;
export function PendingPayments({ data, run }: { data: Workspace; run: Run }) {
  const newest =
    data.user.role === "client"
      ? data.openOrders.find((o) => o.state !== "review" && Date.now() - o.created < 86400000)?.id
      : undefined;
  const refresh = useRef(run);
  refresh.current = run;
  useEffect(() => {
    if (!newest) return;
    let stopped = false;
    let timer: number | undefined;
    async function sync(attempt: number) {
      if (stopped || document.hidden) return;
      try {
        const response = await requestStudio({ action: "checkPayment", id: newest });
        if (stopped) return;
        if (
          response.status === "paid" ||
          response.status === "refunded" ||
          response.status === "review"
        ) {
          void refresh.current();
          return;
        }
      } catch {
        /* A manual status check is always available. */
      }
      if (!stopped && attempt < 2)
        timer = window.setTimeout(() => void sync(attempt + 1), 15000 * (attempt + 1));
    }
    timer = window.setTimeout(() => void sync(0), 1200);
    return () => {
      stopped = true;
      window.clearTimeout(timer);
    };
  }, [newest]);
  if (!data.openOrders.length) return null;
  return (
    <details
      className="hub-card pay-pending"
      open={data.openOrders.some((o) => o.state !== "pending")}
    >
      <summary>Payment checks · {data.openOrders.length}</summary>
      {data.openOrders.map((o) => (
        <div className="pay-item" key={o.id}>
          <div className="hub-line">
            <b>{o.summary}</b>
            <b>{money(o.amount)}</b>
          </div>
          <small>
            {data.user.role === "admin" &&
              data.clients.find((c) => c.id === o.client)?.name + " · "}
            {when(o.created)} ·{" "}
            {o.state === "review"
              ? "Needs review"
              : o.state === "authorized"
                ? "Awaiting capture"
                : "Checkout started"}
          </small>
          <PayButton amount={o.amount} checkId={o.id} done={() => void run()} />
        </div>
      ))}
    </details>
  );
}

export function GatewaySettings({ data, run, busy }: { data: Workspace; run: Run; busy: boolean }) {
  const g = data.gateway!;
  const [mode, setMode] = useState<"edit" | "toggle" | null>(null);
  const [hook, setHook] = useState(false);
  const key = g.hint + String(g.enabled) + String(g.webhook);
  useEffect(() => {
    setMode(null);
    setHook(false);
  }, [key]);
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const v = new FormData(e.currentTarget);
    e.currentTarget.reset();
    const values =
      mode === "edit"
        ? { key: v.get("key"), secret: v.get("secret"), webhook: v.get("webhook") || "" }
        : { enabled: !g.enabled };
    void run(
      { action: "gateway", password: v.get("password"), ...values },
      mode === "edit"
        ? "Live keys verified. Razorpay checkout enabled."
        : g.enabled
          ? "New checkouts paused."
          : "Razorpay checkout enabled.",
    );
  }
  return (
    <section className="hub-card pay-config">
      <div className="hub-line">
        <h3>
          <ShieldCheck /> Razorpay
        </h3>
        <span className="hub-badge" data-live={g.enabled}>
          {g.enabled ? "Connected" : g.hint ? "Paused" : "Setup required"}
        </span>
      </div>
      <p>
        {g.hint
          ? "Live key ending in " +
            g.hint +
            " · " +
            (g.webhook ? "Webhook secret saved" : "Webhook not configured")
          : "Connect your merchant account to accept online payments for published products and outstanding bills."}
      </p>
      {g.hint && !mode && (
        <>
          <button
            className="hub-secondary"
            type="button"
            disabled={busy}
            onClick={() =>
              void run(
                { action: "verifyGateway" },
                "Razorpay accepted the live keys. No charge was made.",
              )
            }
          >
            <RefreshCw /> Check live connection
          </button>
          <p>
            {g.lastCapture
              ? "Last confirmed app payment · " + when(g.lastCapture)
              : "No confirmed live app payments yet."}
          </p>
        </>
      )}
      {!mode ? (
        <div className="hub-pair">
          <button
            type="button"
            className={g.hint ? "hub-secondary" : "hub-primary"}
            onClick={() => {
              setMode("edit");
              setHook(g.webhook);
            }}
          >
            {g.hint ? "Update keys" : "Connect Razorpay"}
            <ArrowUpRight />
          </button>
          {g.hint && (
            <button type="button" className="hub-secondary" onClick={() => setMode("toggle")}>
              {g.enabled ? "Pause payments" : "Resume payments"}
            </button>
          )}
        </div>
      ) : (
        <form className="hub-form" onSubmit={submit}>
          {mode === "edit" && (
            <>
              <a
                className="hub-plain"
                href="https://dashboard.razorpay.com/"
                target="_blank"
                rel="noreferrer"
              >
                Open Razorpay Dashboard <ExternalLink />
              </a>
              <p>
                In Live Mode, open Account &amp; Settings → API Keys. Only use keys for your own
                merchant account.
              </p>
              <label>
                Live Key ID
                <input
                  required
                  name="key"
                  autoComplete="off"
                  spellCheck={false}
                  placeholder="rzp_live_…"
                  pattern="rzp_live_[a-zA-Z0-9]{8,50}"
                  maxLength={59}
                />
              </label>
              <label>
                Key Secret
                <input
                  type="password"
                  required
                  minLength={12}
                  maxLength={200}
                  name="secret"
                  autoComplete="new-password"
                />
              </label>
              <label className="hub-check">
                <input
                  type="checkbox"
                  checked={hook}
                  disabled={g.webhook}
                  onChange={(e) => setHook(e.target.checked)}
                />
                Enable webhook verification
              </label>
              {hook && (
                <>
                  <p>
                    In Razorpay, add the URL below for payment.captured, order.paid and
                    refund.processed. Use the same separate webhook secret here and there.
                  </p>
                  <input
                    aria-label="Webhook URL"
                    readOnly
                    onFocus={(e) => e.target.select()}
                    value={site.url + "/api/razorpay"}
                  />
                  <label>
                    Webhook secret
                    <input
                      required
                      name="webhook"
                      type="password"
                      minLength={16}
                      maxLength={128}
                      placeholder="At least 16 characters"
                      autoComplete="new-password"
                    />
                  </label>
                </>
              )}
              <small>
                Keys are encrypted on the server. Connecting verifies your credentials without
                charging anyone.
              </small>
            </>
          )}
          <label>
            Confirm admin password
            <input
              type="password"
              name="password"
              required
              minLength={12}
              autoComplete="current-password"
            />
          </label>
          <div className="hub-pair">
            <button
              className="hub-secondary"
              type="button"
              disabled={busy}
              onClick={() => setMode(null)}
            >
              Cancel
            </button>
            <button className="hub-primary" type="submit" disabled={busy}>
              {busy
                ? "Checking…"
                : mode === "edit"
                  ? "Verify & enable"
                  : g.enabled
                    ? "Confirm pause"
                    : "Confirm resume"}
            </button>
          </div>
        </form>
      )}
      {!!g.hint && !g.webhook && (
        <p>For automatic updates after a buyer closes checkout, add a webhook under Update keys.</p>
      )}
    </section>
  );
}

export function CartCheckout({
  packs,
  amount,
  coupon,
  onBack,
  onPaid,
}: {
  packs: Pack[];
  amount: number;
  coupon?: string;
  onBack: () => void;
  onPaid: () => void;
}) {
  const [account, setAccount] = useState<Workspace["user"] | null>();
  const [error, setError] = useState("");
  const [create, setCreate] = useState(false);
  const [busy, setBusy] = useState(false);
  const [paid, setPaid] = useState(false);
  useEffect(() => {
    let current = true;
    window.scrollTo(0, 0);
    requestStudio()
      .then((r) => {
        if (current) setAccount(r.workspace?.user ?? null);
      })
      .catch((e) => {
        if (current) {
          setError(message(e));
          setAccount(null);
        }
      });
    return () => {
      current = false;
    };
  }, []);
  async function login(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const v = new FormData(e.currentTarget);
    setError("");
    setBusy(true);
    try {
      const reply = await requestStudio({
        action: create ? "register" : "login",
        name: v.get("name"),
        email: v.get("email"),
        password: v.get("password"),
      });
      if (!reply.workspace) throw new Error("Sign in failed.");
      setAccount(reply.workspace.user);
      try {
        localStorage.setItem("rk.account.changed", crypto.randomUUID());
      } catch {
        /* Private tab. */
      }
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }
  if (paid)
    return (
      <section className="rk-hub app-page">
        <div className="hub-card pay-complete">
          <CircleCheck />
          <h1>Payment confirmed</h1>
          <p>Your downloads and invoices are ready in My Library.</p>
          <Link className="hub-primary" to="/library">
            View downloads <ArrowUpRight />
          </Link>
          <DownloadOnPC />
          <button className="hub-plain" onClick={onBack}>
            Back to store
          </button>
        </div>
      </section>
    );
  return (
    <section className="rk-hub app-page">
      <div className="hub-line">
        <button className="hub-plain" type="button" onClick={onBack}>
          <ArrowLeft /> Cart
        </button>
        <span className="hub-badge">
          <LockKeyhole /> Checkout
        </span>
      </div>
      <div className="hub-hero">
        <h2>Order summary</h2>
        {packs.map((item) => (
          <div key={item.id} className="hub-line pay-line">
            <span>{item.name}</span>
            <b>{money(item.price)}</b>
          </div>
        ))}
        {coupon && (
          <div className="hub-line pay-line">
            <span>{coupon}</span>
            <span>− {money(packs.reduce((s, p) => s + p.price, 0) - amount)}</span>
          </div>
        )}
        <div className="hub-line pay-total">
          <b>To pay</b>
          <b>{money(amount)}</b>
        </div>
      </div>
      <div className="hub-line">
        <Link className="hub-plain" target="_blank" rel="noopener" to="/refunds">
          Refund policy <ExternalLink />
        </Link>
        <Link className="hub-plain" target="_blank" rel="noopener" to="/support">
          Support <ExternalLink />
        </Link>
      </div>
      {account === undefined ? (
        <p>Checking your account…</p>
      ) : account === null ? (
        <form className="hub-card hub-form" onSubmit={login}>
          <h2>Save your downloads</h2>
          <p>Sign in or create a buyer account to access your purchases on any device.</p>
          <div className="hub-switch">
            {["Sign in", "Create account"].map((title, i) => (
              <button
                key={title}
                type="button"
                aria-pressed={create === !!i}
                onClick={() => {
                  setCreate(!!i);
                  setError("");
                }}
              >
                {title}
              </button>
            ))}
          </div>
          {create && (
            <label>
              Name
              <input name="name" required maxLength={90} autoComplete="name" />
            </label>
          )}
          <label>
            Email address
            <input type="email" name="email" required maxLength={180} autoComplete="username" />
          </label>
          <label>
            Password
            <input
              name="password"
              type="password"
              required
              minLength={12}
              maxLength={160}
              autoComplete={create ? "new-password" : "current-password"}
              placeholder="At least 12 characters"
            />
          </label>
          {error && (
            <p className="hub-error" role="alert">
              {error}
            </p>
          )}
          <button className="hub-primary" disabled={busy}>
            {busy ? "Please wait…" : create ? "Create buyer account" : "Sign in to continue"}
          </button>
          <Link to="/projects" search={{ app: 1 }} className="hub-plain">
            Have an invitation code?
          </Link>
        </form>
      ) : (
        <div className="hub-card">
          <div className="hub-line">
            <b>{account.name}</b>
            <Check />
          </div>
          <p>{account.email}</p>
          {account.role === "admin" ? (
            <p>Use a separate customer account to make purchases.</p>
          ) : (
            <>
              <PayButton
                amount={amount}
                products={packs.map((p) => p.id)}
                coupon={coupon}
                done={(status) => {
                  if (status === "paid") {
                    setPaid(true);
                    onPaid();
                  }
                }}
              />
              <p>
                Razorpay handles the payment. Once verified, downloads and invoices appear in My
                Library.
              </p>
            </>
          )}
          <Link to="/projects" search={{ app: 1 }} className="hub-plain">
            Open Projects <ArrowUpRight />
          </Link>
        </div>
      )}
    </section>
  );
}
