import { FollowingShops } from "@/components/ShopActions";
import { SellerAvatar } from "@/components/SellerAvatar";
import { SellerProfileEditor } from "@/components/SellerProfileEditor";
import { GoogleSignIn } from "@/components/studio/GoogleSignIn";
import { useState } from "react";
import { usePreferences } from "@/lib/app-preferences";
import { tr } from "@/lib/prestore-i18n";
import { AppLogin } from "@/components/studio/AppLogin";
import { announceAccountChange, requestStudio } from "@/lib/studio-api";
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
import { AppSettings, LanguageToggle } from "@/components/AppSettings";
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
  const { language } = usePreferences();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  async function signOut(refresh: () => void) {
    setBusy(true);
    setFailed(false);
    try {
      await requestStudio({ action: "logout" });
      announceAccountChange();
      refresh();
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="app-page store-home">
      <header className="hub-line">
        <h1>{tr(language, "navProfile")}</h1>
        <LanguageToggle />
      </header>
      <div className="rk-hub account-panel">
        <AccountPanel>
          {(data, refresh, signedIn) =>
            !data ? (
              <AppLogin onSignedIn={signedIn} />
            ) : (
              <div className="hub-card">
                <div className="account-heading">
                  {data.sellerProfile ? (
                    <SellerAvatar seller={data.sellerProfile} />
                  ) : (
                    <span className="account-icon">
                      <UserRound />
                    </span>
                  )}
                  <div>
                    <h2>{data.sellerProfile?.brand ?? data.user.name}</h2>
                    <p>{data.user.email}</p>
                  </div>
                </div>
                {data.user.role === "admin" ? (
                  <Link className="hub-primary" to="/projects" search={{ app: 1 }}>
                    Admin dashboard <ArrowRight />
                  </Link>
                ) : (
                  <Link className="hub-primary" to="/seller" search={{ app: 1 }}>
                    <Store /> {tr(language, "sellerDashboard")} <ArrowRight />
                  </Link>
                )}
                {data.sellerProfile && (
                  <SellerProfileEditor
                    key={data.sellerProfile.sellerId}
                    seller={data.sellerProfile}
                    disabled={busy}
                    onSaved={(next) => signedIn({ ...data, sellerProfile: next })}
                  />
                )}
                <FollowingShops key={data.user.id} />
                {data.googleLinked === false && (
                  <GoogleSignIn
                    key={data.user.id}
                    link
                    disabled={busy}
                    onBusy={setBusy}
                    onVerified={async () => {
                      setBusy(false);
                      announceAccountChange();
                      refresh();
                    }}
                  />
                )}
                {data.googleLinked === true && (
                  <p role="status">
                    {language === "hi" ? "Google अकाउंट जुड़ा है" : "Google account connected"}
                  </p>
                )}
                {failed && (
                  <p role="alert">
                    {language === "hi"
                      ? "लॉगआउट नहीं हुआ। फिर कोशिश करें।"
                      : "Couldn’t sign out. Try again."}
                  </p>
                )}
                <button
                  type="button"
                  className="hub-plain"
                  disabled={busy}
                  onClick={() => void signOut(refresh)}
                >
                  {language === "hi" ? "लॉगआउट करें" : "Sign out"}
                </button>
              </div>
            )
          }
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
