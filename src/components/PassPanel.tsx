import { Link } from "@tanstack/react-router";
import { Download, RefreshCw, ArrowRight } from "lucide-react";
import { commissionMoney, ended, monthlyPrice, type Membership } from "@/lib/programmes";
import { money, when } from "@/lib/studio";
import { software, type Tool } from "@/lib/store";
import type { PanelProps } from "./Programmes";

function Member({
  m,
  admin,
  busy,
  run,
}: { m: Membership; admin: boolean } & Omit<PanelProps, "data">) {
  const paid = m.through > Date.now();
  const endTime = paid
    ? new Date(m.through).toLocaleString("en-IN", {
        timeZone: "Asia/Kolkata",
        day: "numeric",
        month: "short",
        year: "numeric",
        hour: "numeric",
        minute: "2-digit",
      })
    : "";
  return (
    <section className="hub-card">
      <div className="hub-line">
        <h2>{admin ? m.name : "Your Studio Pass"}</h2>
        <span className="hub-badge">{paid ? "Paid access" : m.status}</span>
      </div>
      <p>
        {money(m.plan.price)} / month · up to {m.plan.cycles} payments · {m.id}
      </p>
      <p>
        {paid ? "Downloads available until " + endTime + " (IST)." : "No active paid period."}{" "}
        {m.ending
          ? "Renewal cancelled."
          : ended(m.status)
            ? "Subscription " + m.status + "."
            : "Razorpay status — " + m.status + "."}
      </p>
      {!admin &&
        paid &&
        m.plan.products.map((p) => (
          <article className="pass-file" key={p.id}>
            <h3>{p.name}</h3>
            <p>
              {software[p.tool as Tool]} · v{p.version}
            </p>
            <button
              className="hub-primary"
              disabled={busy}
              onClick={() =>
                void run({ action: "memberDownload", subscription: m.id, product: p.id })
              }
            >
              <Download />
              Download
            </button>
            {p.guide && (
              <details>
                <summary>Installation guide</summary>
                <p style={{ whiteSpace: "pre-line" }}>{p.guide}</p>
              </details>
            )}
          </article>
        ))}
      {!!m.payments.length && (
        <details>
          <summary>Billing history ({m.payments.length})</summary>
          {m.payments.map((p) => (
            <div key={p.invoice} className="pass-file">
              <strong>
                {money(p.amount)} · {when(p.paid)}
              </strong>
              <p>
                {p.invoice}
                {p.refunded ? " · Refunded " + commissionMoney(p.refunded) : ""}
              </p>
            </div>
          ))}
        </details>
      )}
      <div className="hub-pair">
        <button
          className="hub-secondary"
          disabled={busy}
          onClick={() =>
            void run({ action: "refreshPass", subscription: m.id }, "Billing status refreshed.")
          }
        >
          <RefreshCw />
          Check status
        </button>
        {!admin && !ended(m.status) && !m.ending && (
          <button
            className="hub-plain"
            disabled={busy}
            onClick={() => {
              if (
                window.confirm(
                  "Stop future payments for " +
                    m.id +
                    "? Downloads stay available through any paid period.",
                )
              )
                void run(
                  { action: "cancelPass", subscription: m.id },
                  "Cancellation accepted. Future billing stopped.",
                );
            }}
          >
            {m.status === "created" ? "Cancel setup" : "Stop renewal"}
          </button>
        )}
      </div>
    </section>
  );
}

export function PassPanel({ data, busy, run }: PanelProps) {
  const { plan, memberships } = data.programmes;
  const admin = data.user.role === "admin";
  const eligible = data.products.filter((p) => p.active && p.licensing === "none");
  const configured = !!(data.gateway?.webhook && data.paymentsOnline && eligible.length);
  const current = memberships.find((m) => !ended(m.status) || m.through > Date.now());
  const start =
    plan?.open &&
    (!current ||
      (current.status === "created" &&
        current.plan.id === plan.id &&
        !current.ending &&
        !current.through));
  return (
    <>
      {admin ? (
        <>
          <form
            className="hub-card hub-form"
            key={plan?.id ?? "draft"}
            onSubmit={(e) => {
              e.preventDefault();
              const fields = new FormData(e.currentTarget);
              const price = Number(fields.get("price")),
                cycles = Number(fields.get("cycles")),
                products = fields.getAll("products");
              if (!products.length) {
                window.alert("Select at least one product.");
                return;
              }
              if (
                window.confirm(
                  "Publish " +
                    money(price) +
                    " per month for up to " +
                    cycles +
                    " payments? Existing memberships keep their terms.",
                )
              )
                void run(
                  { action: "configurePass", price, cycles, products, previous: plan?.id ?? null },
                  "Plan published. New customers can subscribe.",
                );
            }}
          >
            <h2>{plan ? "Update subscription plan" : "Set up Studio Pass"}</h2>
            <p>
              Choose published packs that don’t need individual licence keys. Changes apply to new
              subscribers only.
            </p>
            {!eligible.length && (
              <Link to="/projects" search={{ app: 1 }} hash="store" className="hub-secondary">
                Publish an eligible product <ArrowRight />
              </Link>
            )}
            {(!data.gateway?.webhook || !data.paymentsOnline) && (
              <Link to="/projects" search={{ app: 1 }} hash="payments" className="hub-secondary">
                Connect Razorpay and webhook <ArrowRight />
              </Link>
            )}
            <div className="hub-pair">
              <label>
                Monthly price (₹)
                <input
                  type="number"
                  name="price"
                  min={1}
                  max={100000}
                  defaultValue={plan?.price ?? monthlyPrice}
                  required
                />
              </label>
              <label>
                Payments (2–100)
                <input
                  type="number"
                  name="cycles"
                  min={2}
                  max={100}
                  defaultValue={plan?.cycles}
                  placeholder="Choose"
                  required
                />
              </label>
            </div>
            {eligible.map((p) => (
              <label key={p.id} className="hub-check">
                <input
                  type="checkbox"
                  name="products"
                  value={p.id}
                  defaultChecked={plan?.products.some((x) => x.id === p.id)}
                />
                {p.name}
              </label>
            ))}
            <button type="submit" className="hub-primary" disabled={busy || !configured}>
              Publish monthly plan
            </button>
            {plan && (
              <button
                type="button"
                className="hub-secondary"
                disabled={busy}
                onClick={() => {
                  if (
                    window.confirm(
                      "Close this plan to new subscribers? Existing subscriptions will continue.",
                    )
                  )
                    void run(
                      { action: "closePass", previous: plan.id },
                      "Plan closed to new subscribers.",
                    );
                }}
              >
                Close new subscriptions
              </button>
            )}
          </form>
          <div className="hub-line">
            <h2>Paid members · {memberships.filter((m) => m.through > Date.now()).length}</h2>
            <b>
              {commissionMoney(
                memberships
                  .flatMap((m) => m.payments)
                  .reduce((total, p) => total + p.amount * 100 - p.refunded, 0),
              )}{" "}
              received
            </b>
          </div>
        </>
      ) : null}
      {memberships.map((m) => (
        <Member key={m.id} m={m} admin={admin} busy={busy} run={run} />
      ))}
      {!admin && start && plan && (
        <form
          className="hub-card hub-form"
          onSubmit={(e) => {
            e.preventDefault();
            void run({
              action: "startPass",
              plan: plan.id,
              amount: plan.price,
              cycles: plan.cycles,
            });
          }}
        >
          <h2>Included in your pass</h2>
          {plan.products.map((p) => (
            <Link
              key={p.id}
              to="/product/$productId"
              params={{ productId: p.id }}
              className="hub-secondary"
            >
              {p.name} <ArrowRight />
            </Link>
          ))}
          <p>
            Download access starts after payment verification. Stop renewal here at any time. Access
            ends after the last paid period.
          </p>
          <label className="hub-check">
            <input type="checkbox" required />I agree to recurring payments of {money(plan.price)}{" "}
            per month for up to {plan.cycles} payments unless I cancel earlier.
          </label>
          <button type="submit" className="hub-primary" disabled={busy}>
            {current ? "Resume checkout" : "Subscribe with Razorpay"}
          </button>
        </form>
      )}
      {!admin && !start && !current && (
        <div className="hub-card">
          <h2>New subscriptions are closed</h2>
          <Link to="/finder" className="hub-secondary">
            Explore free presets
          </Link>
        </div>
      )}
      {!admin && (
        <Link className="hub-secondary" to="/library">
          My Library
        </Link>
      )}
    </>
  );
}
