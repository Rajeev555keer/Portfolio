import { createFileRoute, Link } from "@tanstack/react-router";
import {
  ArrowRight,
  Sparkles,
  Crown,
  Users,
  ChevronRight,
  Heart,
  LifeBuoy,
  ReceiptText,
  FolderKanban,
  IndianRupee,
  Mail,
  Package,
  Send,
  UserRound,
  Video,
  Store,
} from "lucide-react";
import { AppSettings } from "@/components/AppSettings";
import { AppReleaseNotices } from "@/components/PreStoreNotices";
import { AccountPanel } from "@/components/studio/AccountPanel";

export const Route = createFileRoute("/profile")({
  head: () => ({
    meta: [{ title: "Profile — Rajeev Keer" }, { name: "robots", content: "noindex" }],
  }),
  component: Profile,
});

const links = [
  { to: "/projects", label: "Projects", icon: FolderKanban },
  { to: "/library", label: "My Library", icon: Package },
  { to: "/finder", label: "AI Preset Finder", icon: Sparkles },
  { to: "/membership", label: "Studio Pass", icon: Crown },
  { to: "/seller", label: "Seller Center / Marketplace Admin", icon: Store },
  { to: "/affiliates", label: "Affiliate programme", icon: Users },
  { to: "/wishlist", label: "Wishlist", icon: Heart },
  { to: "/support", label: "Order support", icon: LifeBuoy },
  { to: "/refunds", label: "Refund policy", icon: ReceiptText },
  { to: "/pricing", label: "Pricing", icon: IndianRupee },
  { to: "/start", label: "Hire me", icon: Send },
  { to: "/about", label: "About Rajeev", icon: Video },
  { to: "/contact", label: "Contact", icon: Mail },
] as const;

function Profile() {
  return (
    <section className="app-page store-home">
      <h1>Profile</h1>
      <div className="rk-hub account-panel">
        <AccountPanel>
          {(data) => (
            <div className="hub-card">
              <div className="account-heading">
                <span className="account-icon">
                  <UserRound />
                </span>
                <div>
                  <h2>{data?.user.name ?? "Your account"}</h2>
                  <p>{data?.user.email ?? "Access your purchases and client projects."}</p>
                </div>
              </div>
              <Link className="hub-primary" to="/projects" search={{ app: 1 }}>
                {data
                  ? data.user.role === "admin"
                    ? "Admin dashboard"
                    : "Client dashboard"
                  : "Sign in"}
                <ArrowRight />
              </Link>
            </div>
          )}
        </AccountPanel>
      </div>
      <nav className="account-links" aria-label="Profile links">
        {links.map(({ to, label, icon: Icon }) => (
          <Link
            key={to}
            className="app-line"
            to={to}
            search={{ app: to === "/library" ? undefined : 1 }}
          >
            <Icon aria-hidden="true" />
            {label}
            <ChevronRight aria-hidden="true" />
          </Link>
        ))}
      </nav>
      <AppReleaseNotices />
      <AppSettings />
    </section>
  );
}
