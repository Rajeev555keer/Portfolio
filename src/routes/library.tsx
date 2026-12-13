import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowRight, Download, Package, ShoppingBag } from "lucide-react";
import { FreePresets } from "@/components/ColorPresets";
import { AccountPanel } from "@/components/studio/AccountPanel";
import { InvoiceButton } from "@/components/studio/InvoiceButton";
import { mediaUrl } from "@/lib/studio-api";
import { money, when, type Workspace } from "@/lib/studio";

export const Route = createFileRoute("/library")({
  head: () => ({
    meta: [{ title: "My Library — Rajeev Keer" }, { name: "robots", content: "noindex" }],
  }),
  component: Library,
});

function Library() {
  return (
    <section className="app-page store-home">
      <h1>My Library</h1>
      <div className="rk-hub account-panel">
        <AccountPanel>
          {(data) =>
            data ? (
              <Purchases data={data} />
            ) : (
              <div className="hub-card">
                <div className="account-heading">
                  <span className="account-icon">
                    <Package />
                  </span>
                  <div>
                    <h2>Your purchases</h2>
                    <p>Sign in to download your plugins, presets and invoices.</p>
                  </div>
                </div>
                <Link className="hub-primary" to="/projects" search={{ app: 1 }} hash="library">
                  Sign in <ArrowRight />
                </Link>
              </div>
            )
          }
        </AccountPanel>
      </div>
      <FreePresets />
    </section>
  );
}

function Purchases({ data }: { data: Workspace }) {
  const orders = data.jobs.filter(
    (job) => data.user.role === "client" && job.client === data.user.id && job.product,
  );
  const ready = orders.filter((job) => job.delivery && job.paid >= job.fee);
  return (
    <>
      {ready.length ? (
        ready.map((job) => (
          <article className="hub-card" key={job.id}>
            <div className="account-heading">
              <span className="account-icon">
                <Package />
              </span>
              <div>
                <h2>{job.title}</h2>
                <p>
                  {when(job.created)} · {money(job.fee)}
                </p>
              </div>
            </div>
            <a className="hub-primary" href={mediaUrl(job.id, "delivery")}>
              <Download /> Download product
            </a>
            <InvoiceButton data={data} job={job} />
          </article>
        ))
      ) : (
        <div className="hub-card">
          <h2>No downloads yet</h2>
          <p>
            {data.user.role === "admin"
              ? "Product downloads are linked to buyer accounts."
              : "Your purchased plugins and presets will appear here."}
          </p>
          <Link className="hub-secondary" to="/store">
            <ShoppingBag /> Browse store
          </Link>
        </div>
      )}
      {(orders.length > ready.length || data.openOrders.some((o) => o.client === data.user.id)) && (
        <Link className="hub-secondary" to="/projects" search={{ app: 1 }}>
          Check pending orders in Projects <ArrowRight />
        </Link>
      )}
    </>
  );
}
