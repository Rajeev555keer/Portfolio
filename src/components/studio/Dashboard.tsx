import { Link } from "@tanstack/react-router";
import { useState, useEffect } from "react";
import { InvoiceButton } from "./InvoiceButton";
import {
  ArrowUpRight,
  Banknote,
  Check,
  ChevronRight,
  CircleCheck,
  Clapperboard,
  Clock3,
  Download,
  Files,
  LayoutDashboard,
  KeyRound,
  RefreshCw,
  MessageSquarePlus,
  Package,
  Pencil,
  Plus,
  ReceiptIndianRupee,
  Store,
  TicketPercent,
  Upload,
  Users,
  Wallet,
} from "lucide-react";
import { stages, percent } from "@/lib/project-tracker";
import {
  money,
  paymentStatus,
  when,
  revenue,
  dayIST,
  type Job,
  type Workspace,
} from "@/lib/studio";
import { GatewaySettings, PayButton, PendingPayments } from "./Payments";
import { mediaUrl } from "@/lib/studio-api";
import { software } from "@/lib/store";
import type { Sheet } from "./StudioForm";

type Controls = {
  data: Workspace;
  open: (s: Sheet) => void;
  busy: boolean;
  run: (body?: Record<string, unknown>, message?: string) => Promise<void>;
};
type Props = Controls & { screen: string; change: (s: string) => void };
const menus = [
  ["Overview", LayoutDashboard],
  ["Clients", Users],
  ["Projects", Files],
  ["Store", Store],
  ["Payments", Wallet],
] as const;
function Reports({ data, change, open }: Props) {
  const [days, setDays] = useState(7);
  const [point, setPoint] = useState<number | null>(null);
  const stats = revenue(data, days);
  const max = Math.max(1, ...stats.series.map((d) => d.amount));
  const bar = stats.series[point ?? days - 1];
  const edits = data.revisions.filter((r) => !r.resolved);
  const live = data.jobs.filter((j) => !j.product && j.stage !== 4);
  const sales = data.products
    .map((p) => ({
      p,
      count: data.jobs.filter((j) => j.product === p.id && j.paid >= j.fee).length,
    }))
    .sort((a, b) => b.count - a.count);
  return (
    <>
      <section className="hub-hero">
        <span>
          <Banknote /> Total revenue
        </span>
        <strong>{money(stats.total)}</strong>
        <div className="hub-split">
          <div>
            Today · IST<b>{money(stats.today)}</b>
          </div>
          <div>
            Outstanding<b>{money(stats.due)}</b>
          </div>
        </div>
      </section>
      <div className="hub-quick">
        <button onClick={() => open({ kind: "invite" })}>
          <Users />
          Add client
        </button>
        <button onClick={() => open({ kind: "project" })}>
          <Clapperboard />
          New project
        </button>
        <button onClick={() => open({ kind: "payment" })}>
          <Wallet />
          Log payment
        </button>
      </div>
      <section className="hub-card">
        <div className="hub-line">
          <h2>Daily sales</h2>
          <div className="hub-range">
            {[7, 30].map((n) => (
              <button
                key={n}
                aria-pressed={days === n}
                onClick={() => {
                  setDays(n);
                  setPoint(null);
                }}
              >
                {n}D
              </button>
            ))}
          </div>
        </div>
        <p className="hub-caption">
          Received in {days} days · {money(stats.range)}
        </p>
        <div className="hub-plot" aria-label="Daily receipts in INR">
          {stats.series.map((item, i) => (
            <button
              key={item.day}
              aria-label={when(item.day) + " " + money(item.amount)}
              aria-pressed={i === (point ?? days - 1)}
              onClick={() => setPoint(i)}
            >
              <i style={{ height: (item.amount / max) * 100 + "%" }} />
            </button>
          ))}
        </div>
        <div className="hub-line hub-caption">
          <span>{when(stats.series[0].day).slice(0, 6)}</span>
          <strong aria-live="polite">
            {when(bar.day)} · {money(bar.amount)}
          </strong>
          <span>Today</span>
        </div>
        <div className="hub-metrics">
          <div>
            Products<b>{money(stats.products)}</b>
          </div>
          <div>
            Projects<b>{money(stats.projects)}</b>
          </div>
          <div>
            Passes<b>{money(stats.subscriptions)}</b>
          </div>
        </div>
        <p className="hub-caption">
          All-time totals from recorded payments. Reversals are excluded.
        </p>
      </section>
      <div className="hub-card">
        <h2>Studio activity</h2>
        {[
          ["Active projects", live.length, "Projects"],
          ["Open revisions", edits.length, "Projects"],
          ["Customers", data.clients.length, "Clients"],
          ["Product orders", data.jobs.filter((j) => j.product).length, "Payments"],
        ].map(([label, n, target]) => (
          <button key={label} className="hub-drill" onClick={() => change(String(target))}>
            {label}
            <b>{n}</b>
            <ChevronRight />
          </button>
        ))}
        {sales.length > 0 && (
          <>
            <h3>Paid sales by product</h3>
            {sales.map(({ p, count }) => (
              <div className="hub-line" key={p.id}>
                <span>{p.name}</span>
                <b>{count}</b>
              </div>
            ))}
          </>
        )}
      </div>
    </>
  );
}

function WorkCard({ data, job, open, busy, run }: Controls & { job: Job }) {
  const admin = data.user.role === "admin";
  const client = data.clients.find((c) => c.id === job.client);
  const edits = data.revisions.filter((r) => r.job === job.id);
  const [failed, setFailed] = useState(false);
  const [playing, setPlaying] = useState(false);
  const product = !!job.product;
  const supplierKey =
    product &&
    admin &&
    data.products.some((p) => p.id === job.product && p.licensing === "provided");
  const settled = job.paid >= job.fee;
  return (
    <article className="hub-card hub-work">
      <div className="hub-line">
        <span className="hub-badge">
          {product ? <Package /> : <Clapperboard />}
          {product ? "Digital order" : stages[job.stage]}
        </span>
        <span className="hub-caption">{when(job.updated)}</span>
      </div>
      <h2>{job.title}</h2>
      {client && (
        <p>
          {client.name} · {client.email}
        </p>
      )}
      {!product && (
        <>
          <div className="hub-line">
            <span>{job.due ? "Due " + when(job.due) : "Project progress"}</span>
            <b>{percent(job.stage)}%</b>
          </div>
          <div
            className="hub-steps"
            role="progressbar"
            aria-label="Project progress"
            aria-valuenow={percent(job.stage)}
            aria-valuemin={0}
            aria-valuemax={100}
          >
            {stages.slice(1).map((stage, i) => (
              <i key={stage} data-on={i < job.stage} />
            ))}
          </div>
          {job.preview ? (
            <div className="hub-video">
              <video
                key={job.version}
                preload="none"
                controls
                playsInline
                src={mediaUrl(job.id, "preview") + "&v=" + job.version}
                onPlay={() => setPlaying(true)}
                onError={() => setFailed(true)}
              />
              {!playing && !failed && <span>Video preview</span>}
              {failed && (
                <p>
                  Unable to play this preview.{" "}
                  <a href={mediaUrl(job.id, "preview")} target="_blank" rel="noreferrer">
                    Open video <ArrowUpRight />
                  </a>
                </p>
              )}
            </div>
          ) : (
            <div className="hub-hint">
              <Clock3 />
              Video preview pending
            </div>
          )}
          {admin && job.notes && (
            <details>
              <summary>Private notes</summary>
              <p>{job.notes}</p>
            </details>
          )}
          {edits.length > 0 && (
            <div className="hub-thread">
              <h3>Revisions</h3>
              {edits.map((r) => (
                <div key={r.id}>
                  <p>{r.message}</p>
                  <div className="hub-line">
                    <small>
                      {when(r.created)} · {r.resolved ? "Resolved" : "Open"}
                    </small>
                    {admin && !r.resolved && (
                      <button
                        className="hub-plain"
                        disabled={busy}
                        onClick={() => run({ action: "resolve", id: r.id }, "Revision resolved")}
                      >
                        <Check />
                        Resolve
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
          {!admin && job.stage < 4 && (
            <button
              className="hub-secondary"
              onClick={() => open({ kind: "revision", jobId: job.id })}
            >
              <MessageSquarePlus />
              Request revision
            </button>
          )}
        </>
      )}
      <div className="hub-bill">
        <div className="hub-line">
          <strong>{paymentStatus(job)}</strong>
          <b>
            {money(job.paid)} / {money(job.fee)}
          </b>
        </div>
        {job.coupon && (
          <p>
            {job.coupon} · Saved {money(job.original - job.fee)}
          </p>
        )}
        {!settled && <p>{money(job.fee - job.paid)} remaining</p>}
        <InvoiceButton data={data} job={job} />
      </div>
      {!admin && !settled && data.paymentsOnline && (
        <PayButton amount={job.fee - job.paid} job={job.id} done={() => void run()} />
      )}
      {job.delivery ? (
        <a className="hub-primary" href={mediaUrl(job.id, "delivery")}>
          <Download />
          {product ? "Download product" : "Download final delivery"}
        </a>
      ) : (
        <p className="hub-caption">
          {product
            ? "Download unlocks when payment is recorded in full."
            : "Final delivery pending"}
        </p>
      )}
      {admin && (
        <div className="hub-pair">
          {supplierKey &&
            settled &&
            (job.keyAssigned ? (
              <span className="hub-badge">
                <KeyRound /> Licence assigned
              </span>
            ) : (
              <button
                className="hub-secondary"
                onClick={() => open({ kind: "assignLicence", jobId: job.id })}
              >
                <KeyRound /> Assign licence key
              </button>
            ))}
          {!product && (
            <button
              className="hub-secondary"
              onClick={() => open({ kind: "project", jobId: job.id })}
            >
              <Pencil />
              Edit project
            </button>
          )}
          {!settled && (
            <button
              className="hub-primary"
              onClick={() => open({ kind: "payment", jobId: job.id })}
            >
              Log payment
            </button>
          )}
        </div>
      )}
    </article>
  );
}

export function Dashboard(props: Props) {
  const { data, screen, change, open, busy, run } = props;
  const [q, setQ] = useState("");
  const admin = data.user.role === "admin";
  const jobs = data.jobs.filter((j) => !admin || !j.product);
  const products = data.products;
  const filtered = data.clients.filter((c) =>
    (c.name + " " + c.email).toLowerCase().includes(q.trim().toLowerCase()),
  );
  if (!admin)
    return (
      <div className="hub-stack">
        <div className="hub-line">
          <h2>Your projects &amp; orders</h2>
          <span className="hub-badge">{jobs.length}</span>
        </div>
        <PendingPayments data={data} run={run} />
        {!jobs.length && (
          <div className="hub-card hub-empty">
            <Files />
            <h2>No projects yet</h2>
            <p>Rajeev will share previews, invoices and deliveries here.</p>
          </div>
        )}
        {jobs.map((job) => (
          <WorkCard {...props} job={job} key={job.id} />
        ))}
      </div>
    );
  return (
    <>
      <div className="hub-nav" role="group" aria-label="Admin sections">
        {menus.map(([name, Icon]) => (
          <button key={name} aria-pressed={screen === name} onClick={() => change(name)}>
            <Icon />
            {name}
          </button>
        ))}
      </div>
      <div key={screen} className="hub-stack">
        {screen === "Overview" && <Reports {...props} />}
        {screen === "Clients" && (
          <>
            <div className="hub-line">
              <h2>Customers · {data.clients.length}</h2>
              <button className="hub-primary" onClick={() => open({ kind: "invite" })}>
                <Plus />
                Add client
              </button>
            </div>
            <input
              type="search"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              aria-label="Search customers"
              placeholder="Search by name or email"
            />
            {!filtered.length && (
              <p>{q ? "No matches" : "Add a client to create their private activation code."}</p>
            )}
            {filtered.map((person) => {
              const list = data.jobs.filter((j) => j.client === person.id);
              const description = !person.enabled
                ? "Suspended"
                : person.joined
                  ? person.shopper
                    ? "Store buyer"
                    : "Active"
                  : person.inviteUntil > Date.now()
                    ? "Invited"
                    : "Invite expired";
              return (
                <div className="hub-card" key={person.id}>
                  <div className="hub-line">
                    <h2>{person.name}</h2>
                    <small className="hub-badge">{description}</small>
                  </div>
                  <p>{person.email}</p>
                  {!!person.shopper && (
                    <p>
                      For private projects, verify this buyer via Manage → Reset access and share
                      the invitation directly.
                    </p>
                  )}
                  <div className="hub-metrics">
                    <div>
                      Projects &amp; orders<b>{list.length}</b>
                    </div>
                    <div>
                      Balance due<b>{money(list.reduce((sum, j) => sum + j.fee - j.paid, 0))}</b>
                    </div>
                  </div>
                  <div className="hub-pair">
                    <button
                      className="hub-secondary"
                      onClick={() => open({ kind: "client", clientId: person.id })}
                    >
                      Manage
                    </button>
                    {!!person.enabled && !person.shopper && (
                      <button
                        className="hub-primary"
                        onClick={() => open({ kind: "project", clientId: person.id })}
                      >
                        New project
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </>
        )}
        {screen === "Projects" && (
          <>
            <div className="hub-line">
              <h2>Client projects</h2>
              <button className="hub-primary" onClick={() => open({ kind: "project" })}>
                <Plus />
                New project
              </button>
            </div>
            {!jobs.length && (
              <div className="hub-empty hub-card">
                <Clapperboard />
                <h2>Start a client project</h2>
                <p>Create one or import a project saved on this device.</p>
              </div>
            )}
            {jobs.map((job) => (
              <WorkCard {...props} key={job.id} job={job} />
            ))}
          </>
        )}
        {screen === "Store" && (
          <>
            <div className="hub-pair">
              <Link className="hub-secondary" to="/membership">
                Subscriptions
              </Link>
              <Link className="hub-secondary" to="/affiliates">
                Affiliate programme
              </Link>
            </div>
            <div className="hub-line">
              <h2>Products</h2>
              <button className="hub-primary" onClick={() => open({ kind: "product" })}>
                <Upload />
                Upload product
              </button>
            </div>
            {!products.length && (
              <p>Publish your first plugin, preset pack or LUT to the app store.</p>
            )}
            {!data.products.some((p) => p.name === "RK Color Studio") && (
              <LaunchDraft open={open} />
            )}
            {products.map((p) => (
              <div className="hub-card" key={p.id}>
                <div className="hub-line">
                  <h2>{p.name}</h2>
                  <strong>{money(p.price)}</strong>
                </div>
                <p>
                  {software[p.tool]} · {p.kind} · v{p.version}
                  {p.demo ? " · Demo attached" : ""}
                </p>
                {!!p.active && (
                  <Link className="hub-plain" to="/product/$productId" params={{ productId: p.id }}>
                    View public page <ArrowUpRight />
                  </Link>
                )}
                <button
                  className="hub-secondary"
                  disabled={busy}
                  onClick={() => open({ kind: "release", productId: p.id })}
                >
                  <RefreshCw /> Product updates
                </button>
                {p.licensing === "automatic" && (
                  <details className="hub-well">
                    <summary>Plugin verification API</summary>
                    <p>
                      Send a JSON POST from your plugin to{" "}
                      <code>{window.location.origin}/api/licence</code> with Content-Type
                      application/json.
                    </p>
                    <code>{JSON.stringify({ product: p.id, key: "BUYER_KEY" })}</code>
                    <p>
                      Enable the plugin only on a 200 response with <code>{'{"valid":true}'}</code>.
                      Retry later on 503.
                    </p>
                  </details>
                )}
                <div className="hub-line">
                  <span className="hub-badge">{p.active ? "Published" : "Hidden"}</span>
                  <button
                    className="hub-secondary"
                    disabled={busy}
                    onClick={() =>
                      run(
                        { action: "toggle", kind: "product", id: p.id, active: !p.active },
                        "Store updated",
                      )
                    }
                  >
                    {p.active ? "Hide product" : "Publish"}
                  </button>
                </div>
              </div>
            ))}
            <div className="hub-line">
              <h2>Coupons</h2>
              <button className="hub-secondary" onClick={() => open({ kind: "coupon" })}>
                <TicketPercent />
                New coupon
              </button>
            </div>
            {!data.coupons.length && <p>Offer a percentage discount on published products.</p>}
            {data.coupons.map((c) => (
              <div className="hub-card" key={c.code}>
                <div className="hub-line">
                  <b>
                    {c.code} · {c.percent}% off
                  </b>
                  {c.expires < dayIST() ? (
                    <small>Expired</small>
                  ) : (
                    <button
                      className="hub-plain"
                      disabled={busy}
                      onClick={() =>
                        run(
                          { action: "toggle", kind: "coupon", code: c.code, active: !c.active },
                          "Coupon updated",
                        )
                      }
                    >
                      {c.active ? "Disable" : "Enable"}
                    </button>
                  )}
                </div>
                <p>
                  Through {when(c.expires)} · {data.jobs.filter((j) => j.coupon === c.code).length}{" "}
                  orders
                </p>
              </div>
            ))}
          </>
        )}
        {screen === "Payments" && (
          <>
            <div className="hub-line">
              <h2>Payments</h2>
              <ReceiptIndianRupee />
            </div>
            <div className="hub-pair">
              <button className="hub-secondary" onClick={() => open({ kind: "order" })}>
                <Package />
                New order
              </button>
              <button className="hub-primary" onClick={() => open({ kind: "payment" })}>
                <Plus />
                Log payment
              </button>
            </div>
            <GatewaySettings data={data} run={run} busy={busy} />
            <PendingPayments data={data} run={run} />
            <p>Log offline payments manually. Verified online receipts appear automatically.</p>
            <h3>Product orders</h3>
            {!data.jobs.some((j) => j.product) && <p>No product orders yet.</p>}
            {data.jobs
              .filter((j) => j.product)
              .map((job) => (
                <WorkCard {...props} key={job.id} job={job} />
              ))}
            <h3>Payment history</h3>
            {!data.payments.length && <p>No receipts recorded.</p>}
            {data.payments.map((p) => {
              const item = data.jobs.find((j) => j.id === p.job);
              const customer = data.clients.find((c) => c.id === item?.client);
              return (
                <div className="hub-card" key={p.id}>
                  <div className="hub-line">
                    <strong>{item?.title}</strong>
                    <b>{money(p.amount)}</b>
                  </div>
                  <p>
                    {customer?.name} · {p.method} · {when(p.day)}
                  </p>
                  {p.reference && <p>{p.reference}</p>}
                  {!p.voided && p.checkout && (
                    <details className="pay-pending">
                      <summary>Check refund status</summary>
                      <PayButton amount={p.amount} checkId={p.checkout} done={() => void run()} />
                    </details>
                  )}
                  {p.voided ? (
                    <small>Reversed</small>
                  ) : (
                    <div className="hub-line">
                      <span className="hub-badge">
                        <CircleCheck />
                        Received
                      </span>
                      {p.method === "Razorpay" ? (
                        <small>Online payment</small>
                      ) : (
                        <button
                          className="hub-plain"
                          onClick={() => open({ kind: "void", jobId: p.job, paymentId: p.id })}
                        >
                          Reverse entry
                        </button>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </>
        )}
      </div>
    </>
  );
}

function LaunchDraft({ open }: Pick<Controls, "open">) {
  const [ready, setReady] = useState<boolean>();
  useEffect(() => {
    const abort = new AbortController();
    fetch("/api/studio?draft=status", {
      signal: abort.signal,
      cache: "no-store",
      credentials: "same-origin",
    })
      .then((r) => r.json())
      .then((result) => setReady(result.ready === true))
      .catch(() => {
        if (!abort.signal.aborted) setReady(false);
      });
    return () => abort.abort();
  }, []);
  return (
    <div className="hub-card">
      <h3>RK Color Studio · 6 LUTs</h3>
      {ready === undefined ? (
        <p>Checking private files…</p>
      ) : (
        <>
          {ready ? (
            <>
              <span className="hub-badge">Private draft</span>
              <video
                className="w-full rounded-xl"
                controls
                playsInline
                muted
                preload="none"
                src="/api/studio?draft=demo"
                aria-label="Preview RK Color Studio"
              />
              <p>The ZIP and video are ready. Review the pack and set a price to publish it.</p>
              <a className="hub-plain" href="/api/studio?draft=file">
                <Download />
                Download draft ZIP
              </a>
            </>
          ) : (
            <p>Listing template. Choose your ZIP, preview video and price before publishing.</p>
          )}
          <button
            className="hub-secondary"
            onClick={() => open({ kind: "product", collection: true, useDraft: ready })}
          >
            {ready ? "Review & set price" : "Use LUT pack template"} <ArrowUpRight />
          </button>
        </>
      )}
    </div>
  );
}
