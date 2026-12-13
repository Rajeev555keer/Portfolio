import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowLeft, LifeBuoy, Mail, MessageCircle } from "lucide-react";
import { useState } from "react";
import { site, pageMeta } from "@/data/site";
const topics = {
  download: "Download or installation",
  payment: "Payment or missing order",
  key: "Licence or update",
  refund: "Refund or cancellation",
  compatibility: "Software compatibility",
  other: "Other help",
};
type Topic = keyof typeof topics;
export const Route = createFileRoute("/support")({
  head: () =>
    pageMeta({
      title: "Product support — Rajeev Keer",
      description: "Get help with a purchase, software compatibility, installation or a refund.",
      path: "/support",
    }),
  validateSearch: (
    query: Record<string, unknown>,
  ): { order?: string; topic?: Topic; product?: string } => ({
    order:
      typeof query.order === "string" && /^RK-[0-9A-F-]{12}$/.test(query.order)
        ? query.order
        : undefined,
    topic:
      typeof query.topic === "string" && Object.hasOwn(topics, query.topic)
        ? (query.topic as Topic)
        : undefined,
    product: typeof query.product === "string" ? query.product.slice(0, 100) : undefined,
  }),
  component: Support,
});
function Support() {
  const search = Route.useSearch();
  const [topic, setTopic] = useState<Topic>(search.topic ?? "download");
  const [order, setOrder] = useState(search.order ?? "");
  const [product, setProduct] = useState(search.product ?? "");
  const [issue, setIssue] = useState("");
  const message = [
    "Hi Rajeev, I need help with " + topics[topic].toLowerCase() + ".",
    order.trim() && "Order or payment reference — " + order.trim(),
    product.trim() && "Product — " + product.trim(),
    issue.trim(),
  ]
    .filter(Boolean)
    .join("\n");
  return (
    <section className="rk-hub app-page help-page">
      <div className="hub-line">
        <Link to="/store" className="hub-plain">
          <ArrowLeft />
          Store
        </Link>
        <Link to="/refunds" className="hub-plain">
          Refund policy
        </Link>
      </div>
      <header className="hub-hero">
        <LifeBuoy />
        <h1>Product support</h1>
        <span>Get help directly from {site.name}</span>
      </header>
      <div className="hub-card hub-form">
        <label>
          What do you need help with?
          <select value={topic} onChange={(e) => setTopic(e.target.value as Topic)}>
            {Object.entries(topics).map(([key, name]) => (
              <option key={key} value={key}>
                {name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Order ID or payment reference, if available
          <input
            placeholder="RK-…"
            maxLength={80}
            value={order}
            onChange={(e) => setOrder(e.target.value)}
          />
        </label>
        <label>
          Product
          <input
            placeholder="Name of your pack or plugin"
            maxLength={100}
            value={product}
            onChange={(e) => setProduct(e.target.value)}
          />
        </label>
        <label>
          How can I help?
          <textarea
            rows={4}
            placeholder="Describe the issue, editor version and any error you see."
            maxLength={600}
            value={issue}
            onChange={(e) => setIssue(e.target.value)}
          />
        </label>
        <p>
          Keep passwords, OTPs, licence keys and card numbers private. Your message opens as a
          draft. Review it and tap send in the app you choose.
        </p>
        <div className="hub-pair">
          <a
            className="hub-primary"
            href={
              "mailto:" +
              site.email +
              "?subject=" +
              encodeURIComponent("RK Store · " + topics[topic]) +
              "&body=" +
              encodeURIComponent(message)
            }
          >
            <Mail /> Email
          </a>
          <a
            className="hub-secondary"
            target="_blank"
            rel="noreferrer"
            href={site.whatsapp + "?text=" + encodeURIComponent(message)}
          >
            <MessageCircle /> WhatsApp
          </a>
        </div>
        <small>
          {site.email} · {site.phone}
        </small>
      </div>
      <article className="hub-card">
        <h2>Support policy</h2>
        <p>
          Support covers store orders, file access, installation in compatible editors, licence
          activation and updates. Include the purchase date for billing questions. You may be asked
          to confirm the email used at checkout before any account changes.
        </p>
        <p>
          For missing downloads, sign in with your purchase email on your computer and check My
          Library. If a charge is pending, check your order status before paying again.
        </p>
        <Link to="/library" className="hub-secondary">
          Open My Library
        </Link>
      </article>
    </section>
  );
}
