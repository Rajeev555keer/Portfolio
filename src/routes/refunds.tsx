import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowLeft, ArrowRight, ReceiptText } from "lucide-react";
import { site, pageMeta } from "@/data/site";

export const Route = createFileRoute("/refunds")({
  head: () =>
    pageMeta({
      title: "Refunds & cancellations — Rajeev Keer",
      description:
        "How to request help for digital downloads, duplicate payments or a missing purchase.",
      path: "/refunds",
    }),
  component: Refunds,
});

function Refunds() {
  return (
    <section className="rk-hub app-page help-page">
      <div className="hub-line">
        <Link to="/store" className="hub-plain">
          <ArrowLeft />
          Store
        </Link>
        <Link to="/support" className="hub-plain">
          Support <ArrowRight />
        </Link>
      </div>
      <header className="hub-hero">
        <ReceiptText />
        <h1>Refunds &amp; cancellations</h1>
        <span>Digital products by {site.name}</span>
      </header>
      <article className="hub-card">
        <h2>Before you pay</h2>
        <p>
          Check the software, file type and version listed on the product page. You can remove items
          or leave checkout before you pay. Products are delivered digitally through My Library.
        </p>
        <h2>If a payment is pending</h2>
        <p>
          Check the payment status in your account before trying again. If money was deducted and
          the order is missing, contact support with the payment reference.
        </p>
        <Link className="hub-secondary" to="/library">
          Open My Library <ArrowRight />
        </Link>
      </article>
      <article className="hub-card">
        <h2>Studio Pass renewals</h2>
        <p>
          Choose Stop renewal on your Studio Pass page to end future billing. You can keep
          downloading through your paid period. For a charge you want reviewed, send the invoice ID
          from Billing history to support. Refunds affect access to the corresponding period.
        </p>
        <Link className="hub-secondary" to="/membership">
          Manage Studio Pass <ArrowRight />
        </Link>
      </article>
      <article className="hub-card">
        <h2>Request a review</h2>
        <p>
          Contact Rajeev about duplicate charges, missing downloads, damaged files, products that
          differ from their listing, or a cancellation after payment.
        </p>
        <p>
          Include the order ID or payment reference, product name, purchase date and a short
          description. For a technical problem, include the version of your editor and any error
          message.
        </p>
        <p>
          Requests are reviewed individually against the payment and delivery records. Possible
          resolutions include restoring access, replacing the file or issuing a refund. A request
          does not automatically issue a refund.
        </p>
        <p>
          If a refund is approved, check the payment provider’s confirmation for the amount and
          timing. A fully refunded order loses download and licence access. Your statutory rights
          remain unchanged.
        </p>
        <Link className="hub-primary" to="/support" search={{ topic: "refund" }}>
          Request a refund review <ArrowRight />
        </Link>
        <a className="hub-plain" href={"mailto:" + site.email}>
          {site.email}
        </a>
      </article>
    </section>
  );
}
