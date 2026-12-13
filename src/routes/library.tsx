import { useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import {
  ArrowRight,
  Clock3,
  Package,
  ReceiptText,
  RefreshCw,
  ShoppingBag,
  Search,
} from "lucide-react";
import { FreePresets } from "@/components/ColorPresets";
import { DownloadOnPC } from "@/components/DownloadOnPC";
import { AccountPanel } from "@/components/studio/AccountPanel";
import { InvoiceButton } from "@/components/studio/InvoiceButton";
import { LibraryProduct } from "@/components/studio/LibraryProduct";
import { money, when, paymentStatus, type Job, type Workspace } from "@/lib/studio";
import { software } from "@/lib/store";

export const Route = createFileRoute("/library")({
  head: () => ({
    meta: [{ title: "My Library — Rajeev Keer" }, { name: "robots", content: "noindex" }],
  }),
  component: Library,
});

function Library() {
  return (
    <section className="app-page store-home library-page">
      <header className="hub-line">
        <h1>My Library</h1>
        <DownloadOnPC />
      </header>
      <div className="rk-hub account-panel">
        <AccountPanel>
          {(data, refresh) =>
            data ? (
              <Purchases key={data.user.id} data={data} refresh={refresh} />
            ) : (
              <section className="hub-card library-welcome">
                <div className="account-heading">
                  <span className="account-icon">
                    <Package />
                  </span>
                  <div>
                    <h2>Your purchases</h2>
                    <p>Sign in to get your files, licence keys and order history on any device.</p>
                  </div>
                </div>
                <Link className="hub-primary" to="/projects" search={{ app: 1 }} hash="library">
                  Sign in <ArrowRight />
                </Link>
              </section>
            )
          }
        </AccountPanel>
      </div>
      <FreePresets />
    </section>
  );
}

function History({ data, orders }: { data: Workspace; orders: Job[] }) {
  const pending = data.openOrders.filter((o) => o.digital && o.client === data.user.id);
  return (
    <div className="hub-stack">
      {pending.map((order) => (
        <div className="hub-card" key={order.id}>
          <span className="hub-badge">
            <Clock3 /> {order.state === "review" ? "Under review" : "Payment pending"}
          </span>
          <h3>{order.summary}</h3>
          <p>
            {when(order.created)} · {money(order.amount)}
          </p>
          <Link className="hub-secondary" to="/projects" search={{ app: 1 }} hash="payments">
            Check payment status <ArrowRight />
          </Link>
        </div>
      ))}
      {!orders.length && !pending.length && (
        <div className="hub-card">
          <h2>No orders yet</h2>
          <p>Product orders will appear here after checkout.</p>
        </div>
      )}
      {orders.map((job) => {
        const receipts = data.payments.filter((p) => p.job === job.id);
        const refunded =
          job.paid === 0 && receipts.some((p) => p.voided && p.method === "Razorpay");
        const reversed = job.paid === 0 && receipts.some((p) => p.voided);
        const settled = job.paid >= job.fee;
        return (
          <article key={job.id} className="hub-card library-order">
            <div className="hub-line">
              <span className="hub-badge">
                <ReceiptText /> RK-{job.id.slice(0, 12).toUpperCase()}
              </span>
              <small>{when(job.created)}</small>
            </div>
            <div className="hub-line">
              <h2>{job.title}</h2>
              <b>{money(job.fee)}</b>
            </div>
            {job.coupon && (
              <p>
                {job.coupon} · Saved {money(job.original - job.fee)}
              </p>
            )}
            {receipts.map((r) => (
              <p key={r.id}>
                {when(r.day)} · {r.method} · {money(r.amount)}
                {r.voided ? (r.method === "Razorpay" ? " refunded" : " reversed") : ""}
              </p>
            ))}
            <div className="hub-line library-receipt">
              <strong>
                {refunded ? "Refunded" : reversed ? "Payment reversed" : paymentStatus(job)}
              </strong>
              {settled ? (
                <InvoiceButton data={data} job={job} />
              ) : (
                <Link className="hub-plain" to="/projects" search={{ app: 1 }}>
                  View order <ArrowRight />
                </Link>
              )}
            </div>
            <Link
              to="/support"
              className="hub-plain"
              search={{ order: "RK-" + job.id.slice(0, 12).toUpperCase() }}
            >
              Get help with this order <ArrowRight />
            </Link>
          </article>
        );
      })}
    </div>
  );
}

const pages = ["Products", "Updates", "Order history"] as const;
function Purchases({ data, refresh }: { data: Workspace; refresh: () => void }) {
  const [page, setPage] = useState<(typeof pages)[number]>("Products");
  const [query, setQuery] = useState("");
  const [downloads, setDownloads] = useState<Record<string, number>>({});
  const orders = data.jobs
    .filter((job) => data.user.role === "client" && job.client === data.user.id && job.product)
    .sort((a, b) => b.created - a.created);
  const items = data.library.flatMap((entry) => {
    const requested = downloads[entry.job];
    const item =
      requested === entry.releases[0].id ? { ...entry, requested, hasUpdate: false } : entry;
    const job = orders.find((j) => j.id === item.job);
    return job ? [{ item, job }] : [];
  });
  const updates = items.filter(({ item }) => item.hasUpdate);
  const changes = items
    .filter(({ item }) => item.releases.length > 1)
    .sort(
      (a, b) =>
        Number(b.item.hasUpdate) - Number(a.item.hasUpdate) ||
        b.item.releases[0].created - a.item.releases[0].created,
    );
  const shown =
    page === "Updates"
      ? changes
      : items.filter(({ item, job }) =>
          [job.title, software[item.tool], item.kind]
            .join(" ")
            .toLowerCase()
            .includes(query.trim().toLowerCase()),
        );
  const pending =
    orders.length > items.length ||
    data.openOrders.some((o) => o.digital && o.client === data.user.id);
  return (
    <>
      <div className="hub-line library-user">
        <p>{data.user.email}</p>
        <button type="button" aria-label="Refresh library" onClick={refresh}>
          <RefreshCw />
        </button>
      </div>
      <Link to="/membership" className="hub-secondary">
        {data.user.role === "admin"
          ? "Manage Studio Pass"
          : data.programmes.memberships.some((m) => m.through > Date.now())
            ? "Studio Pass downloads"
            : "Studio Pass & billing"}{" "}
        <ArrowRight />
      </Link>
      <div className="hub-switch library-switch" role="group" aria-label="Library sections">
        {pages.map((name) => (
          <button
            type="button"
            key={name}
            aria-pressed={page === name}
            onClick={() => setPage(name)}
          >
            {name}
            {name === "Updates" && updates.length > 0 && <span>{updates.length}</span>}
          </button>
        ))}
      </div>
      {page === "Order history" ? (
        <History data={data} orders={orders} />
      ) : (
        <>
          {page === "Products" && (items.length > 3 || query) && (
            <label className="hub-field">
              <Search />
              <input
                type="search"
                aria-label="Search purchased products"
                placeholder="Find a product or software"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </label>
          )}
          {page === "Updates" && (
            <p>
              New versions are included with your purchase. Downloads always use the latest file.
            </p>
          )}
          {shown.length === 0 && (
            <div className="hub-card">
              {page === "Updates" ? (
                <h2>No product updates yet</h2>
              ) : query ? (
                <p>No matches. Try a different product name.</p>
              ) : (
                <>
                  <h2>No downloads yet</h2>
                  <p>
                    {data.user.role === "admin"
                      ? "Product downloads are linked to buyer accounts."
                      : "Your purchased plugins and presets will appear here."}
                  </p>
                  <Link className="hub-secondary" to="/store">
                    <ShoppingBag /> Browse store
                  </Link>
                </>
              )}
            </div>
          )}
          {shown.map(({ item, job }) => (
            <LibraryProduct
              key={page + job.id + ":" + item.releases[0].id}
              data={data}
              job={job}
              item={item}
              updates={page === "Updates"}
              onDownload={() =>
                setDownloads((prior) => ({ ...prior, [item.job]: item.releases[0].id }))
              }
            />
          ))}
          {pending && (
            <button className="hub-secondary" onClick={() => setPage("Order history")}>
              Review order history <ArrowRight />
            </button>
          )}
        </>
      )}
    </>
  );
}
