import { useEffect, useState } from "react";
import { Link, useParams } from "@tanstack/react-router";
import {
  ArrowLeft,
  Check,
  Instagram,
  LayoutGrid,
  LockKeyhole,
  Package,
  Play,
  Plus,
  ShieldCheck,
  Star,
  Store,
  X,
  Youtube,
} from "lucide-react";
import { usePreferences } from "@/lib/app-preferences";
import type { SellerProfile } from "@/lib/seller-profile";
import { software, type Tool } from "@/lib/store";
import { money } from "@/lib/studio";
import { SellerAvatar } from "./SellerAvatar";
import { SellerCover } from "./SellerCover";
import { ShopShare } from "./ShopActions";
import { SoftwareMark } from "./PackArt";
import { AppLogin } from "./studio/AppLogin";

type Product = {
  id: string;
  name: string;
  kind: string;
  tool: Tool;
  price: number;
  demo: number;
  ratingCount: number;
  avgRating: number;
};
type Page = {
  seller: Omit<SellerProfile, "updated" | "canEdit"> & { reviewStatus: string };
  owner: boolean;
  signedIn: boolean;
  following: boolean;
  products: Product[];
};

function ProductTile({ product, hi }: { product: Product; hi: boolean }) {
  const { id, name, kind, price, tool, ratingCount, avgRating, demo } = product;
  const hue = parseInt(id.slice(0, 4), 16) % 360;
  const pattern = parseInt(id.slice(-2), 16) % 3;
  return (
    <Link className="ps-shop-tile" to="/product/$productId" params={{ productId: id }}>
      <div
        className="ps-tile-art"
        style={{
          background: `radial-gradient(ellipse at 68% 35%, hsl(${hue} 80% 61%), hsl(${hue + 32} 77% 31%) 57%, #120f25)`,
        }}
      >
        <svg
          viewBox="0 0 220 150"
          preserveAspectRatio="xMidYMid slice"
          fill="none"
          aria-hidden="true"
        >
          {Array.from({ length: 22 }, (_, i) =>
            pattern === 0 ? (
              <ellipse
                key={i}
                cx="134"
                cy="72"
                rx={92 - i * 1.7}
                ry={18 + i}
                transform={`rotate(${i * 6 - 43} 134 72)`}
              />
            ) : pattern === 1 ? (
              <path
                key={i}
                d={`M-8 ${105 - i * 2} Q60 ${-76 + i * 14} 120 63 T242 ${30 + i * 5}`}
              />
            ) : (
              <rect
                key={i}
                x={60 + i * 1.7}
                y={-2 + i * 1.7}
                width={145 - i * 4}
                height={145 - i * 4}
                rx="19"
                transform={`rotate(${i * 4 - 20} 132 71)`}
              />
            ),
          )}
        </svg>
        <SoftwareMark tool={tool} />
        {!!demo && (
          <span className="ps-tile-play" title={hi ? "वीडियो डेमो" : "Video demo"}>
            <Play fill="currentColor" />
          </span>
        )}
        <strong>{kind}</strong>
      </div>
      <div className="ps-tile-copy">
        <small>{software[tool] ?? tool}</small>
        <h3>{name}</h3>
        <div>
          <b>{money(price)}</b>
          {ratingCount > 0 && (
            <span>
              <Star fill="currentColor" />
              {avgRating} ({ratingCount})
            </span>
          )}
        </div>
      </div>
    </Link>
  );
}

function Products({ products, owner }: { products: Product[]; owner: boolean }) {
  const hi = usePreferences().language === "hi";
  const [category, setCategory] = useState("");
  const categories = [...new Set(products.map((p) => p.kind))];
  const group = categories.includes(category) ? category : "";
  return (
    <section className="ps-shop-products">
      <h2>
        <LayoutGrid />
        {hi ? "प्रोडक्ट्स" : "Products"}
      </h2>
      {categories.length > 1 && (
        <div className="ps-shop-filters" role="group" aria-label={hi ? "कैटेगरी" : "Category"}>
          {["", ...categories].map((kind) => (
            <button
              key={kind}
              type="button"
              aria-pressed={group === kind}
              onClick={() => setCategory(kind)}
            >
              {kind || (hi ? "सभी" : "All")}
            </button>
          ))}
        </div>
      )}
      {products.length ? (
        <div className="ps-shop-grid">
          {products
            .filter((p) => !group || p.kind === group)
            .map((p) => (
              <ProductTile key={p.id} product={p} hi={hi} />
            ))}
        </div>
      ) : (
        <div className="ps-shop-empty">
          <Package />
          <strong>{hi ? "अभी कोई प्रोडक्ट लाइव नहीं है" : "No live products yet"}</strong>
          {owner && (
            <Link to="/seller" search={{ app: 1 }}>
              <Plus />
              {hi ? "प्रोडक्ट अपलोड करें" : "Upload a product"}
            </Link>
          )}
        </div>
      )}
    </section>
  );
}

function Shop({ page, reload }: { page: Page; reload: () => void }) {
  const hi = usePreferences().language === "hi";
  const { seller, owner, products } = page;
  const [follow, setFollow] = useState({ following: page.following, followers: seller.followers });
  const [login, setLogin] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [expired, setExpired] = useState(false);
  async function toggle() {
    if (!page.signedIn || expired) {
      setLogin(true);
      return;
    }
    if (busy) return;
    setBusy(true);
    setFailed(false);
    try {
      const response = await fetch("/api/experience", {
        credentials: "same-origin",
        cache: "no-store",
        method: "POST",
        headers: { "Content-Type": "application/json", "X-PreStore-Experience": "1" },
        body: JSON.stringify({
          action: "follow",
          sellerId: seller.sellerId,
          following: !follow.following,
        }),
      });
      if (response.status === 401) {
        setExpired(true);
        setLogin(true);
        return;
      }
      if (response.status === 403 || response.status === 404) {
        reload();
        return;
      }
      if (!response.ok) throw Error();
      setFollow(await response.json());
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <section className="ps-shop-card">
        <SellerCover banner={seller.banner} />
        <div className="ps-shop-body">
          <div className="ps-shop-metrics">
            <SellerAvatar seller={seller} />
            <div aria-live="polite">
              <b>{follow.followers.toLocaleString("en-IN")}</b>
              <small>{hi ? "फॉलोअर्स" : follow.followers === 1 ? "Follower" : "Followers"}</small>
            </div>
            <div>
              <b>{seller.productCount.toLocaleString("en-IN")}</b>
              <small>{hi ? "प्रोडक्ट" : seller.productCount === 1 ? "Product" : "Products"}</small>
            </div>
          </div>
          <header>
            <h1>{seller.brand}</h1>
            <div className="ps-shop-handle">
              <strong>@{seller.username}</strong>
              {seller.reviewStatus && (
                <span>
                  <ShieldCheck />
                  {seller.reviewStatus}
                </span>
              )}
            </div>
          </header>
          {seller.bio && <p className="ps-shop-bio">{seller.bio}</p>}
          {(seller.instagram || seller.youtube) && (
            <div className="ps-shop-socials">
              {seller.instagram && (
                <a href={seller.instagram} rel="noopener noreferrer nofollow ugc" target="_blank">
                  <Instagram />
                  Instagram
                </a>
              )}
              {seller.youtube && (
                <a href={seller.youtube} rel="noopener noreferrer nofollow ugc" target="_blank">
                  <Youtube />
                  YouTube
                </a>
              )}
            </div>
          )}
          {!seller.isPublic && (
            <p className="ps-shop-private">
              <LockKeyhole />
              {hi
                ? "निजी प्रीव्यू। दुकान लाइव होने पर आप इसे शेयर कर सकेंगे।"
                : "Only you can see this preview. Sharing opens when your shop goes live."}
            </p>
          )}
          <div className="ps-shop-buttons">
            {owner ? (
              <Link to="/seller" search={{ app: 1 }}>
                <Store />
                {hi ? "सेलर डैशबोर्ड" : "Seller Dashboard"}
              </Link>
            ) : (
              <button
                type="button"
                onClick={toggle}
                aria-pressed={follow.following}
                disabled={busy}
                title={follow.following ? (hi ? "अनफॉलो करें" : "Unfollow") : undefined}
              >
                {follow.following ? <Check /> : <Plus />}
                {busy
                  ? hi
                    ? "अपडेट हो रहा है…"
                    : "Updating…"
                  : follow.following
                    ? hi
                      ? "फॉलो कर रहे हैं"
                      : "Following"
                    : hi
                      ? "फॉलो करें"
                      : "Follow"}
              </button>
            )}
            {seller.isPublic && <ShopShare seller={seller} />}
          </div>
          {failed && (
            <p className="ps-market-alert" role="alert">
              {hi ? "अपडेट नहीं हुआ। फिर कोशिश करें।" : "Couldn’t update your follow. Try again."}
            </p>
          )}
          {login && (
            <div className="rk-hub ps-follow-login">
              <div>
                <strong>{hi ? "फॉलो करने के लिए लॉगिन करें" : "Sign in to follow"}</strong>
                <button
                  type="button"
                  onClick={() => setLogin(false)}
                  aria-label={hi ? "बंद करें" : "Close"}
                >
                  <X />
                </button>
              </div>
              <AppLogin onSignedIn={reload} />
            </div>
          )}
        </div>
      </section>
      <Products products={products} owner={owner} />
      <footer className="ps-shop-footer">
        {hi ? "सेलर ID" : "Seller ID"} · {seller.sellerId}
        <p>
          {hi
            ? "संपर्क का सत्यापन पहचान और भुगतान की जाँच से अलग है।"
            : "Contact verification is separate from identity and payment checks."}
        </p>
      </footer>
    </>
  );
}

function StorePage({ code }: { code: string }) {
  const hi = usePreferences().language === "hi";
  const [page, setPage] = useState<Page | null>(null);
  const [failed, setFailed] = useState(false);
  const [revision, setRevision] = useState(0);
  function reload() {
    setRevision((n) => n + 1);
  }
  useEffect(() => {
    const controller = new AbortController();
    setFailed(false);
    setPage(null);
    fetch("/api/experience?seller=" + encodeURIComponent(code), {
      credentials: "same-origin",
      cache: "no-store",
      signal: controller.signal,
    })
      .then(async (r) => {
        if (!r.ok) throw Error();
        const data = await r.json();
        if (!controller.signal.aborted) setPage(data);
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true);
      });
    function change(event: StorageEvent) {
      if (event.key === "rk.account.changed") reload();
    }
    window.addEventListener("storage", change);
    return () => {
      controller.abort();
      window.removeEventListener("storage", change);
    };
  }, [code, revision]);
  return (
    <div className="app-page ps-shopfront">
      <Link className="ps-shop-back" to="/marketplace">
        <ArrowLeft />
        {hi ? "सेलर मार्केटप्लेस" : "Seller Marketplace"}
      </Link>
      {failed ? (
        <div className="ps-shop-empty" role="alert">
          <Store />
          {hi ? "दुकान अभी उपलब्ध नहीं है।" : "This shop is unavailable right now."}
          <button type="button" onClick={reload}>
            {hi ? "फिर कोशिश करें" : "Try again"}
          </button>
        </div>
      ) : page ? (
        <Shop page={page} reload={reload} />
      ) : (
        <div className="ps-shop-loading" role="status">
          {hi ? "दुकान खुल रही है…" : "Opening shop…"}
        </div>
      )}
    </div>
  );
}

export default function CreatorStorefront() {
  const { sellerId } = useParams({ from: "/creator/$sellerId" });
  return <StorePage key={sellerId} code={sellerId} />;
}
