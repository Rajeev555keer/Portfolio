import { StoreExtras, ReferralNotice, FinderShortcut } from "./StoreExtras";
import { CartCheckout } from "./studio/Payments";
import { requestStudio } from "@/lib/studio-api";
import { useMemo, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { WishButton } from "./Wishlist";
import { WishContext, useWishlist } from "@/lib/wishlist";
import { freePacks, listingPack } from "@/lib/free-packs";
import { ProductPage, ShopLinks } from "./ProductPage";
import { SmartRecommendations } from "./ProductExperience";
import { Link, useNavigate } from "@tanstack/react-router";
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  Check,
  Heart,
  Bookmark,
  Play,
  ChevronRight,
  MessageSquareQuote,
  Search,
  ShoppingCart,
  ShoppingBag,
  Store,
  Plus,
  Sparkles,
  Trash2,
  Layers,
  Clapperboard,
  Puzzle,
  WandSparkles,
} from "lucide-react";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { site } from "@/data/site";
import { grades } from "@/lib/color-presets";
import {
  addPack,
  bestPicks,
  bundles,
  catalog,
  covers,
  releases,
  restoreCart,
  reviews,
  searchCatalog,
  sellerPaymentBlocked,
  software,
  total,
  type Pack,
  type Tool,
} from "@/lib/store";
import { FeaturedPortfolio } from "./AppGallery";
import { LanguageToggle, ThemeButton } from "./AppSettings";
import { usePreferences } from "@/lib/app-preferences";
import { tr } from "@/lib/prestore-i18n";
import { CompareGrades, DownloadPreset } from "./ColorPresets";
import { FeaturedPacks } from "./FeaturedPacks";
import { PackArt, SoftwareMark } from "./PackArt";
import { FloatingPreview, PurchasePreview, SharedCover } from "./StoreMotion";
import { tiltEvents, measureTransfer, type Destination, type Transfer } from "@/lib/store-motion";

const cartKey = "rk.store.cart.v1";
const tools = Object.keys(software) as Tool[];
const shortNames = { pr: "Premiere", ae: "After Effects", dr: "DaVinci", cc: "CapCut" };
type Shelf = { title: string; items: Pack[]; tool?: Tool };

const best: Shelf = { title: "Featured concepts", items: bestPicks };
const latest: Shelf = { title: "Upcoming releases", items: releases };
const deals: Shelf = { title: "Bundle previews", items: bundles };

function whatsapp(message: string) {
  return site.whatsapp + "?text=" + encodeURIComponent(message);
}

function Products({
  items,
  cart,
  open,
  add,
}: {
  items: Pack[];
  cart: Pack[];
  open: (p: Pack, source: HTMLElement) => void;
  add: (p: Pack, source: HTMLElement) => void;
}) {
  const { language } = usePreferences();
  return items.map((pack) => {
    const inCart = cart.some((item) => covers(item, pack));
    return (
      <article key={pack.id} className="pack-card" {...tiltEvents}>
        <WishButton pack={pack} />
        <button
          type="button"
          className="pack-link"
          aria-label={"View " + pack.name}
          onClick={(event) => open(pack, event.currentTarget)}
        >
          <PackArt pack={pack} />
          <strong>
            {pack.name}
            {pack.published && <small className="hub-pack-tag">{tr(language, pack.page?.sellerOwner ? "sellerLive" : "available")}</small>}
          </strong>
          {pack.page?.sellerName && <small className="ps-market-maker">{tr(language, "by")} {pack.page.sellerName}</small>}
          <span>
            {pack.grade
              ? pack.grade.detail + " · .cube"
              : pack.includes
                ? pack.description
                : software[pack.tools[0]] + " · " + pack.kind}
          </span>
        </button>
        <div className="pack-price">
          <strong>{pack.grade ? tr(language, "free") : "₹" + pack.price}</strong>
          {pack.includes && <s>₹{total(pack.includes)}</s>}
          {pack.grade ? (
            <button
              type="button"
              aria-label={"Watch " + pack.name + " demo"}
              onClick={(e) => open(pack, e.currentTarget)}
            >
              <Play />
            </button>
          ) : (
            <button
              type="button"
              aria-label={inCart ? "View cart with " + pack.name : "Add " + pack.name + " to cart"}
              data-added={inCart}
              data-confirm={inCart ? undefined : ""}
              onClick={(event) => add(pack, event.currentTarget)}
            >
              {inCart ? <Check /> : <Plus />}
            </button>
          )}
        </div>
      </article>
    );
  });
}

function Reviews() {
  return (
    <section className="review-list">
      <h2>Client Reviews</h2>
      {reviews.map((r) => (
        <figure key={r.name}>
          <blockquote>{r.quote}</blockquote>
          <figcaption>{r.name}</figcaption>
        </figure>
      ))}
      <a
        className="review-cta"
        target="_blank"
        rel="noopener noreferrer"
        href={whatsapp("Hi Rajeev, I’d like to share a review of our project. ")}
      >
        <MessageSquareQuote />
        <span className="grow">
          <strong>Worked with me?</strong>
          <small>Share a review on WhatsApp</small>
        </span>
        <ArrowUpRight />
      </a>
    </section>
  );
}

function loadCart(extra: Pack[] = []) {
  try {
    return restoreCart(localStorage.getItem(cartKey), [...extra, ...catalog]);
  } catch {
    return [];
  }
}

function SoftwareFilters({
  active,
  select,
}: {
  active?: Tool | "all";
  select: (tool?: Tool) => void;
}) {
  const { language } = usePreferences();
  return (
    <div className="software-row" role="group" aria-label="Shop by software">
      {tools.map((tool) => (
        <button
          type="button"
          key={tool}
          aria-label={software[tool]}
          aria-pressed={active && active === tool}
          onClick={() => select(tool)}
        >
          <SoftwareMark tool={tool} />
          {shortNames[tool]}
        </button>
      ))}
      <button type="button" onClick={() => select()} aria-pressed={active && active === "all"}>
        <SoftwareMark />
        {tr(language, "allTools")}
      </button>
    </div>
  );
}

function ProductCatalogue({ items, marketplace = false, ...actions }: Parameters<typeof Products>[0] & { marketplace?: boolean }) {
  const { language } = usePreferences();
  const [filter, setFilter] = useState<Tool>();
  const [query, setQuery] = useState("");
  const [availability, setAvailability] = useState<"all" | "available" | "free" | "budget">("all");
  const [sort, setSort] = useState<"featured" | "low" | "high">("featured");
  const matches = useMemo(() => {
    const found = searchCatalog(items, query, filter);
    const filtered = found.filter(item =>
      availability === "available" ? item.published :
      availability === "free" ? item.price === 0 :
      availability === "budget" ? item.price > 0 && item.price <= 500 : true
    );
    return sort === "featured" ? filtered : [...filtered].sort((a,b) =>
      sort === "low" ? a.price - b.price : b.price - a.price
    );
  }, [items, query, filter, availability, sort]);
  const available = matches.filter(item => item.published);
  const samples = marketplace ? [] : matches.filter(item => !item.published);
  const presets = marketplace || (availability !== "all" && availability !== "free")
    ? [] : searchCatalog(freePacks, query, filter);
  return (
    <>
      <label className="store-search">
        <Search aria-hidden="true" />
        <input
          type="search"
          aria-label={tr(language, "searchStore")}
          placeholder={tr(language, "searchPlaceholder")}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
      </label>
      <SoftwareFilters active={filter ?? "all"} select={setFilter} />
      <div className="ps-shop-controls">
        <div className="ps-shop-filters" role="group" aria-label="Product availability">
          {(["all","available","free","budget"] as const).map(item => (
            <button key={item} type="button" aria-pressed={availability===item}
              onClick={()=>setAvailability(item)}>{
                tr(language,item==="all"?"filterAll":item==="available"?"filterReady":item==="free"?"filterFree":"filterBudget")
              }</button>
          ))}
        </div>
        <label className="ps-shop-sort">{tr(language, "sortLabel")}
          <select value={sort} onChange={e=>setSort(e.target.value as "featured" | "low" | "high")}>
            <option value="featured">{tr(language, "sortFeatured")}</option>
            <option value="low">{tr(language, "sortLow")}</option>
            <option value="high">{tr(language, "sortHigh")}</option>
          </select>
        </label>
      </div>
      <p className="ps-search-hint">{tr(language, "searchHint")} · shaadi, wedding, blue, मुफ्त LUT</p>
      {(query || filter || availability !== "all") && <p className="ps-shop-result-count" role="status">{matches.length + presets.length} {tr(language,"searchResults")}</p>}
      {!query && !filter && !marketplace && <FinderShortcut />}
      {available.length > 0 && (
        <section className="catalog-group">
          <h2>{tr(language, marketplace ? "readyProducts" : "ownerProducts")}</h2>
          <div className="store-grid">
            <Products items={available} {...actions} />
          </div>
        </section>
      )}
      {presets.length > 0 && (
        <section className="catalog-group">
          <div className="store-heading">
            <h2>{tr(language, "freePresets")}</h2>
            <span className="looks-count">
              {presets.length} {presets.length === 1 ? "look" : "looks"}
            </span>
          </div>
          <div className="store-grid">
            <Products items={presets} {...actions} />
          </div>
        </section>
      )}
      {!query && !filter && !marketplace && <StoreExtras />}
      {samples.length > 0 && (
        <section className="catalog-group">
          <div>
            <h2>{tr(language, "storePreview")}</h2>
            <p className="store-note">{tr(language, "samplePrices")}</p>
          </div>
          <div className="store-grid">
            <Products items={samples} {...actions} />
          </div>
        </section>
      )}
      {!matches.length && !presets.length && (
        <div className="rk-hub text-center">
          <p role="status">{tr(language, "noMatches")}</p>
          <button
            className="hub-secondary"
            type="button"
            onClick={() => {
              setFilter(undefined);
              setQuery("");
              setAvailability("all");
              setSort("featured");
            }}
          >
            {tr(language, "clearFilters")}
          </button>
        </div>
      )}
    </>
  );
}

function searchPresets(query: string) {
  return searchCatalog(freePacks, query).flatMap((pack) => pack.grade ? [pack.grade] : []);
}

export default function StoreHome({
  catalogue = false,
  productId,
  saved = false,
  marketplace = false,
}: {
  catalogue?: boolean;
  productId?: string;
  saved?: boolean;
  marketplace?: boolean;
}) {
  const navigate = useNavigate();
  const { language } = usePreferences();
  const wishes = useWishlist();
  const initWishes = wishes.init;
  const [failed, setFailed] = useState(false);
  const [cart, setCart] = useState<Pack[]>([]);
  const [online, setOnline] = useState(false);
  const [sellerCheckoutEnabled, setSellerCheckoutEnabled] = useState(false);
  const [checkout, setCheckout] = useState<{
    packs: Pack[];
    amount: number;
    coupon?: string;
  } | null>(null);
  const [published, setPublished] = useState<Pack[] | null>(null);
  const [promotion, setPromotion] = useState<{ code: string; percent: number } | null>(null);
  const [couponText, setCouponText] = useState("");
  const [couponError, setCouponError] = useState("");
  const [applying, setApplying] = useState(false);
  const all = useMemo<Shelf>(
    () => ({ title: marketplace ? "Seller Marketplace" : "All products", items: [...(published ?? []).filter(p => marketplace ? !!p.page?.sellerOwner : !p.page?.sellerOwner), ...(marketplace ? [] : catalog)] }),
    [published, marketplace],
  );
  const live = useMemo<Shelf>(
    () => ({ title: "Available now", items: (published ?? []).filter(p => !p.page?.sellerOwner) }),
    [published],
  );
  const hasPublished = cart.some((p) => p.published);
  const hasSeller = cart.some((p) => p.page?.sellerOwner);
  const sellerPayments = online && sellerCheckoutEnabled;
  const paymentBlocked = cart.some((p) => sellerPaymentBlocked(p, sellerPayments));
  const saving = promotion && !paymentBlocked
    ? cart.reduce(
        (sum, p) =>
          sum +
          (p.published
            ? p.price - Math.max(1, Math.round((p.price * (100 - promotion.percent)) / 100))
            : 0),
        0,
      )
    : 0;
  async function applyCode() {
    setApplying(true);
    try {
      const code = couponText.trim().toUpperCase();
      const result = await requestStudio({ action: "discount", code });
      if (result.percent) setPromotion({ code, percent: result.percent });
      setCouponError("");
    } catch {
      setCouponError("Unable to apply this coupon. Check the code and expiry.");
    } finally {
      setApplying(false);
    }
  }
  useEffect(() => {
    let cancelled = false;
    setCart(loadCart());
    requestStudio(undefined, true)
      .then((reply) => {
        if (cancelled) return;
        initWishes(reply.wishlist);
        const packs = (reply.products ?? []).map(listingPack);
        const stored = loadCart(packs);
        setCart((current) => [...current, ...stored.filter((p) => p.published)]);
        setOnline(!!reply.paymentsOnline);
        setSellerCheckoutEnabled(!!reply.sellerCheckoutEnabled);
        setPublished(packs);
      })
      .catch(() => {
        if (!cancelled) {
          setFailed(true);
          initWishes();
        }
      });
    return () => {
      cancelled = true;
    };
  }, [initWishes]);
  const [shelf, setShelf] = useState<Shelf | null>(null);
  const [detail, setDetail] = useState<Pack | null>(null);
  const [showCart, setShowCart] = useState(false);
  const [previewSuccess, setPreviewSuccess] = useState(false);
  const [transfer, setTransfer] = useState<Transfer | null>(null);
  const finishTransfer = useCallback(() => setTransfer(null), []);
  const origin = useRef<Destination>("home");
  const shelfScroll = useRef(0);
  const [query, setQuery] = useState("");
  const dialog = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLElement | null>(null);
  const focusSearch = useRef(false);
  const busy = !!(shelf || detail || showCart);
  const matches = shelf
    ? searchCatalog(
        shelf.tool || shelf.title === all.title ? all.items : shelf.items,
        query,
        shelf.tool,
      )
    : [];
  const freeMatches = shelf?.title === all.title ? searchPresets(query) : [];
  const viewing = showCart ? tr(language, "yourCart") : (detail?.name ?? shelf?.title);
  const inCart = detail && cart.some((item) => covers(item, detail));

  useEffect(() => {
    if (published === null) return;
    try {
      localStorage.setItem(cartKey, JSON.stringify(cart.map((item) => item.id)));
    } catch {
      /* A private window can still use an in-memory cart. */
    }
  }, [cart, published]);
  useLayoutEffect(() => {
    if (!busy) return;
    dialog.current?.scrollTo(0, shelf && !detail && !showCart ? shelfScroll.current : 0);
    if (!focusSearch.current) dialog.current?.focus({ preventScroll: true });
  }, [busy, detail, shelf, showCart, previewSuccess]);

  function openPack(pack: Pack, source: HTMLElement) {
    if (pack.published || pack.grade) {
      close();
      void navigate({ to: "/product/$productId", params: { productId: pack.id } });
      return;
    }
    origin.current = shelf ? "shelf" : source.matches(".pack-banner") ? "banner" : "home";
    if (shelf) shelfScroll.current = dialog.current?.scrollTop ?? 0;
    setTransfer(measureTransfer(pack, source.querySelector(".pack-art"), "preview"));
    setDetail(pack);
  }
  function returnCover() {
    if (detail && !showCart) {
      setTransfer(
        measureTransfer(
          detail,
          dialog.current?.querySelector(".floating-preview .pack-art") ?? null,
          origin.current,
        ),
      );
    } else setTransfer(null);
  }
  function back() {
    if (showCart) {
      setTransfer(null);
      setShowCart(false);
    } else {
      returnCover();
      setDetail(null);
    }
  }

  function close() {
    if (!shelf) returnCover();
    else setTransfer(null);
    setPreviewSuccess(false);
    setShelf(null);
    setDetail(null);
    setShowCart(false);
    setQuery("");
  }
  function browse(group: Shelf) {
    shelfScroll.current = 0;
    setTransfer(null);
    setQuery("");
    setDetail(null);
    setShowCart(false);
    setShelf(group);
  }
  function add(pack: Pack, source: HTMLElement) {
    const cover = source
      .closest(".pack-card, .store-dialog, .shop-product")
      ?.querySelector(".pack-art");
    if (shelf && !detail) shelfScroll.current = dialog.current?.scrollTop ?? 0;
    setTransfer(
      cart.some((item) => covers(item, pack)) ? null : measureTransfer(pack, cover ?? null, "cart"),
    );
    setCart((prev) => addPack(prev, pack));
    setShowCart(true);
  }
  function section(group: Shelf) {
    return (
      <section>
        <div className="store-heading">
          <h2>{group.title}</h2>
          {group.items.length > 2 && (
            <button
              type="button"
              aria-label={"See all " + group.title}
              onClick={() => browse(group)}
            >
              {language === "hi" ? "सभी देखें" : "See all"} <ArrowRight />
            </button>
          )}
        </div>
        <p className="store-note">
          {group === live
            ? online
              ? "Original plugins and presets · Pay online"
              : "Original plugins and presets · Order via WhatsApp"
            : group === best
              ? "Store preview · Sample picks & prices"
              : group === deals
                ? "Preview bundles · Estimated savings"
                : "Preview packs · Estimated prices"}
        </p>
        <div className="store-row">
          <Products items={group.items} cart={cart} open={openPack} add={add} />
        </div>
      </section>
    );
  }

  if (checkout)
    return (
      <CartCheckout
        {...checkout}
        onBack={() => {
          setCheckout(null);
          setShowCart(cart.some((p) => p.published));
        }}
        onPaid={() => {
          setCart((previous) =>
            previous.filter((item) => !checkout.packs.some((p) => p.id === item.id)),
          );
          setPromotion(null);
          setCouponText("");
          setCouponError("");
        }}
      />
    );
  const products = [...(published ?? []), ...freePacks];
  const selected = products.find((p) => p.id === productId);
  const savedPacks = wishes.items.flatMap((id) =>
    [...products, ...catalog].filter((p) => p.id === id),
  );
  return (
    <WishContext.Provider value={wishes}>
      <div
        className="app-page store-home"
        data-shop={productId ? "detail" : saved ? "wishlist" : catalogue ? "store" : "home"}
      >
        <header className="app-identity store-header">
          {productId || saved ? (
            <Link to="/store" className="shop-back">
              <ArrowLeft /> {tr(language, "navStore")}
            </Link>
          ) : catalogue ? (
            <div className="catalog-title">
              <h1>{marketplace ? tr(language, "sellerMarketplace") : "PreStore"}</h1>
              <p>{tr(language, marketplace ? "creators" : "makerLine")}</p>
            </div>
          ) : (
            <>
              <Link to="/about" aria-label="About PreStore and Rajeev">
                <img src="/app/prestore-192.png" alt="" className="studio-portrait" />
                <div>
                  <h1>
                    PreStore
                    <ChevronRight />
                  </h1>
                  <p>{tr(language, "makerLine")}</p>
                </div>
              </Link>
              <button
                type="button"
                className="glass"
                aria-label={tr(language, "searchStore")}
                onClick={() => {
                  focusSearch.current = true;
                  browse(all);
                }}
              >
                <Search />
              </button>
            </>
          )}
          {(catalogue || productId) && (
            <Link
              to="/wishlist"
              className="glass shop-wishes"
              aria-label={"Wishlist, " + wishes.items.length + " items"}
            >
              {catalogue ? <Heart /> : <Bookmark />}
              {!!wishes.items.length && <span className="cart-count">{wishes.items.length}</span>}
            </Link>
          )}
          <button
            type="button"
            className="glass"
            aria-label={tr(language, "openCart") + ", " + cart.length + " items"}
            onClick={() => setShowCart(true)}
          >
            <ShoppingCart />
            {cart.length > 0 && (
              <span key={cart.length} className="cart-count">
                {cart.length}
              </span>
            )}
          </button>
          <LanguageToggle />
          <ThemeButton />
        </header>
        {!productId && !saved && (
          <nav className="ps-store-sections" aria-label="Store sections">
            <Link to="/store" aria-current={!marketplace ? "page" : undefined}><ShoppingBag /> {tr(language, "myProducts")}</Link>
            <Link to="/marketplace" aria-current={marketplace ? "page" : undefined}><Store /> {tr(language, "sellerMarketplace")}</Link>
          </nav>
        )}
        {catalogue && !productId && !saved && <div className="ps-market-entry">
          <div><strong>{tr(language, "sellerEntryTitle")}</strong><p>{tr(language, "sellerEntryDescription")}</p></div>
          <Link to="/seller">{tr(language, "sellerDashboard")} <ArrowRight /></Link>
        </div>}
        {catalogue && !productId && !saved && <section className="ps-premium-store-intro">
          <div className="ps-premium-glow" aria-hidden="true"/><div className="ps-premium-headline"><span><WandSparkles/> {tr(language, "heroEyebrow")}</span>
          <h2>{tr(language, "heroHeadline")} <em>{tr(language, "heroAccent")}</em></h2><p>{tr(language, "heroDescription")}</p>
          <Link to="/ai-studio">{tr(language, "heroCTA")} <ArrowRight/></Link></div>
          <div className="ps-premium-tiles" aria-label="Editing categories">
            <Link to="/store"><WandSparkles/> {tr(language, "presets")}</Link><Link to="/store"><Layers/> {tr(language, "luts")}</Link>
            <Link to="/marketplace"><Puzzle/> {tr(language, "plugins")}</Link><Link to="/marketplace"><Clapperboard/> {tr(language, "templates")}</Link>
          </div>
        </section>}
        <ReferralNotice />
        {failed && (
          <p className="store-note" role="alert">
            {tr(language, "listingUnavailable")}{" "}
            <button type="button" onClick={() => window.location.reload()}>
              {tr(language, "tryAgain")}
            </button>
          </p>
        )}
        {wishes.error && (
          <p role="alert" className="shop-notice">
            {wishes.error}
          </p>
        )}
        {productId ? (
          selected ? (
            <ProductPage
              pack={selected}
              inCart={cart.some((p) => covers(p, selected))}
              online={online}
              sellerCheckoutEnabled={sellerPayments}
              add={add}
              buy={() => setCheckout({ packs: [selected], amount: selected.price })}
              related={products.filter((p) => p.id !== selected.id).slice(0, 3)}
            />
          ) : published === null && !failed ? (
            <div role="status" className="store-skeleton">
              <i className="skeleton-banner" />
              Loading product…
            </div>
          ) : (
            <div className="rk-hub hub-card">
              <h1>Product unavailable</h1>
              <Link to="/store" className="hub-primary">
                Browse store
              </Link>
            </div>
          )
        ) : saved ? (
          <>
            <div>
              <h1>Wishlist</h1>
              <p className="store-note">
                {wishes.account === undefined
                  ? "Loading your wishlist…"
                  : wishes.account
                    ? "Saved to your account"
                    : "Saved on this device"}
              </p>
            </div>
            {!!wishes.guest.length && (
              <div className="rk-hub">
                <button
                  type="button"
                  disabled={wishes.pending}
                  className="hub-secondary"
                  onClick={() => void wishes.change(wishes.guest, true, true)}
                >
                  Add {wishes.guest.length} device saves to my account
                </button>
              </div>
            )}
            {savedPacks.length > 0 ? (
              <div className="store-grid">
                <Products items={savedPacks} cart={cart} open={openPack} add={add} />
              </div>
            ) : (
              wishes.account !== undefined &&
              !wishes.items.length && (
                <div className="rk-hub hub-card">
                  <Heart />
                  <h2>Save your favourites</h2>
                  <p>Tap the heart on a pack to find it here.</p>
                  <Link to="/store" className="hub-primary">
                    {tr(language, "browseProducts")} <ArrowRight />
                  </Link>
                </div>
              )
            )}
            {wishes.items
              .filter((id) => !savedPacks.some((p) => p.id === id))
              .map((id) => (
                <div className="rk-hub hub-card" key={id}>
                  <p>This listing is unavailable.</p>
                  <button
                    className="hub-plain"
                    type="button"
                    onClick={() => void wishes.change([id], false)}
                  >
                    Remove from wishlist
                  </button>
                </div>
              ))}
          </>
        ) : catalogue ? (
          <>
            {(!marketplace || all.items.length > 0) && (
              <SmartRecommendations items={(published ?? []).filter(p => marketplace ? !!p.page?.sellerOwner : !p.page?.sellerOwner)} />
            )}
            {marketplace && !all.items.length ? (
              !failed && <section className="rk-hub text-center" role="status">
                <p>{tr(language, published === null ? "marketLoading" : "marketEmpty")}</p>
                {published !== null && <Link className="hub-secondary" to="/store">
                  {tr(language,"browseProducts")} <ArrowRight />
                </Link>}
              </section>
            ) : (
              <ProductCatalogue items={all.items} marketplace={marketplace} cart={cart} open={openPack} add={add} />
            )}
          </>
        ) : (
          <>
            <FeaturedPacks open={openPack} busy={busy} featured={products.slice(0, 4)} />
            <SoftwareFilters
              select={(tool) => browse(tool ? { ...all, tool, title: software[tool] } : all)}
            />
            <FinderShortcut />
            <SmartRecommendations items={published ?? []} />
            {live.items.length > 0 && section(live)}
            <section className="catalog-group looks-collection">
              <div className="store-heading">
                <h2>{tr(language, "freePresets")}</h2>
                <Link to="/store" className="inline-flex items-center">
                  {language === "hi" ? "सभी देखें" : "See all"} <ArrowRight />
                </Link>
              </div>
              <div className="store-grid">
                <Products items={freePacks} cart={cart} open={openPack} add={add} />
              </div>
            </section>
            <CompareGrades />
            <StoreExtras />
            <details className="preview-collection">
              <summary>
                Store preview <span>Sample packs &amp; bundles</span>
              </summary>
              <div>
                {section(best)}
                {section(latest)}
                {section(deals)}
              </div>
            </details>
            <Reviews />
            <FeaturedPortfolio />
          </>
        )}

        {!productId && <ShopLinks />}
        {transfer && <SharedCover transfer={transfer} finish={finishTransfer} />}
        <Dialog
          open={busy}
          onOpenChange={(open) => {
            if (!open) close();
          }}
        >
          <DialogContent
            className="store-dialog"
            ref={dialog}
            tabIndex={-1}
            onOpenAutoFocus={(event) => {
              event.preventDefault();
              trigger.current = document.activeElement as HTMLElement;
              const target = focusSearch.current
                ? dialog.current?.querySelector("input")
                : dialog.current;
              target?.focus({ preventScroll: true });
              focusSearch.current = false;
            }}
            onCloseAutoFocus={(event) => {
              event.preventDefault();
              trigger.current?.focus({ preventScroll: true });
            }}
          >
            {previewSuccess ? (
              <PurchasePreview cart={cart} back={() => setPreviewSuccess(false)} />
            ) : (
              <>
                {((showCart && (detail || shelf)) || (!showCart && detail && shelf)) && (
                  <button type="button" className="store-back" onClick={back}>
                    <ArrowLeft />
                    Back
                  </button>
                )}
                <DialogTitle aria-live="polite">{viewing}</DialogTitle>
                <DialogDescription>
                  {showCart
                    ? cart.length === 0
                      ? tr(language, "emptyCart")
                      : paymentBlocked
                        ? tr(language, "marketCheckoutNotice")
                        : !hasPublished
                          ? tr(language, "samplePrices")
                          : tr(language, online ? "cartOnline" : "cartManual")
                    : detail
                      ? detail.published
                        ? online
                          ? "Available now · Digital download"
                          : "Available to order · Confirm with Rajeev"
                        : "Product concept · Estimated price"
                      : shelf === best
                        ? "Store preview · Sample picks & prices"
                        : published?.length
                          ? "Only packs marked Available can be ordered."
                          : "Paid packs and prices are previews."}
                </DialogDescription>
                {showCart ? (
                  <>
                    {cart.length === 0 ? (
                      <div className="empty-cart">
                        <ShoppingBag />
                        <button type="button" className="shop-primary" onClick={() => {
                          if (marketplace) {
                            close();
                            if (!all.items.length) void navigate({ to: "/store" });
                          } else {
                            browse(all);
                          }
                        }}>
                          {tr(language, "browseProducts")}
                        </button>
                      </div>
                    ) : (
                      <>
                        {cart.map((pack) => (
                          <div
                            className="cart-line"
                            key={pack.id}
                            data-arriving={transfer?.to === "cart" && transfer.pack.id === pack.id}
                          >
                            <PackArt pack={pack} />
                            <span className="grow">
                              <strong>
                                {pack.name}
                                {pack.published && (
                                  <small className="hub-pack-tag">
                                    {tr(language, pack.page?.sellerOwner ? "sellerLive" : "available")}
                                  </small>
                                )}
                              </strong>
                              <small>
                                {pack.includes ? pack.description : software[pack.tools[0]]}
                                {hasPublished && !pack.published && " · " + tr(language, "samplePrices")}
                              </small>
                            </span>
                            <b>₹{pack.price}</b>
                            <button
                              type="button"
                              aria-label={"Remove " + pack.name}
                              onClick={() =>
                                setCart((prev) => prev.filter((p) => p.id !== pack.id))
                              }
                            >
                              <Trash2 />
                            </button>
                          </div>
                        ))}
                        {hasPublished && !paymentBlocked && (
                          <>
                            {promotion ? (
                              <div className="hub-dialog-coupon">
                                <button
                                  onClick={() => {
                                    setPromotion(null);
                                    setCouponText("");
                                  }}
                                >
                                  Remove {promotion.code}
                                </button>
                                <span>− ₹{saving}</span>
                              </div>
                            ) : (
                              <form
                                className="hub-dialog-coupon"
                                onSubmit={(e) => {
                                  e.preventDefault();
                                  void applyCode();
                                }}
                              >
                                <input
                                  required
                                  minLength={3}
                                  maxLength={24}
                                  aria-label="Coupon code"
                                  placeholder="Coupon code"
                                  value={couponText}
                                  onChange={(e) => setCouponText(e.target.value)}
                                />
                                <button disabled={applying}>Apply</button>
                              </form>
                            )}
                            {couponError && (
                              <p role="alert" className="hub-error">
                                {couponError}
                              </p>
                            )}
                          </>
                        )}
                        <div className="flex items-center justify-between">
                          <strong>{tr(language, hasPublished ? "orderTotal" : "estimateTotal")}</strong>
                          <strong>
                            ₹{total(cart.filter((p) => !hasPublished || p.published)) - saving}
                          </strong>
                        </div>
                        <ShopLinks />
                        {hasPublished && online && !paymentBlocked && (
                          <button
                            type="button"
                            className="shop-primary"
                            disabled={applying}
                            onClick={() => {
                              const packs = cart.filter((p) => p.published);
                              setCheckout({
                                packs,
                                amount: total(packs) - saving,
                                coupon: promotion?.code,
                              });
                              close();
                            }}
                          >
                            {tr(language, "paymentCTA")} <ArrowRight />
                          </button>
                        )}
                        {!hasSeller && <a
                          className={hasPublished && online ? "continue-shopping" : "shop-primary"}
                          href={whatsapp(
                            "Hi Rajeev, please confirm availability and pricing for " +
                              cart
                                .filter((p) => !hasPublished || p.published)
                                .map((p) => p.name)
                                .join(", ") +
                              (hasPublished && promotion ? " with coupon " + promotion.code : "") +
                              ".",
                          )}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          {tr(language, "whatsappCTA")} <ArrowUpRight />
                        </a>}
                        {!hasPublished && (
                          <button
                            type="button"
                            className="preview-purchase"
                            data-celebrate
                            onClick={() => {
                              setTransfer(null);
                              setPreviewSuccess(true);
                            }}
                          >
                            <Sparkles /> Preview purchase animation
                          </button>
                        )}
                        <button type="button" className="continue-shopping" onClick={close}>
                          {tr(language, "continueBrowsing")}
                        </button>
                      </>
                    )}
                  </>
                ) : detail ? (
                  <>
                    <FloatingPreview pack={detail} />
                    <div className="detail-tools">
                      {detail.tools.map((t) => software[t]).join(" / ")} · {detail.kind}
                    </div>
                    <p>{detail.description}</p>
                    {detail.includes && (
                      <p className="text-sm text-primary">
                        Save ₹{total(detail.includes) - detail.price} compared with individual
                        packs.
                      </p>
                    )}
                    <button
                      type="button"
                      className="shop-primary"
                      data-confirm={inCart ? undefined : ""}
                      onClick={(event) => add(detail, event.currentTarget)}
                    >
                      <ShoppingCart />
                      {inCart ? tr(language, "viewCart") : tr(language, "addToCart") + " · ₹" + detail.price}
                    </button>
                  </>
                ) : shelf ? (
                  <>
                    <label className="store-search">
                      <Search />
                      <input
                        type="search"
                        aria-label={tr(language, "searchPack")}
                        placeholder={tr(language, "searchPack")}
                        value={query}
                        onChange={(e) => setQuery(e.target.value)}
                      />
                    </label>
                    {matches.length > 0 && (
                      <div className="store-grid">
                        <Products items={matches} cart={cart} open={openPack} add={add} />
                      </div>
                    )}
                    {freeMatches.length > 0 && (
                      <div className="lut-list">
                        <h3>Free Presets</h3>
                        {freeMatches.map((g) => (
                          <div className="free-download" key={g.id}>
                            <DownloadPreset grade={g} />
                            <button
                              type="button"
                              onClick={(e) =>
                                openPack(
                                  freePacks.find((p) => p.id === g.id)!,
                                  e.currentTarget,
                                )
                              }
                            >
                              Demo
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                    {!matches.length && !freeMatches.length && (
                      <div className="empty-cart">
                        <p>{tr(language, "noMatches")}</p>
                        <button className="shop-primary" type="button" onClick={() => browse(all)}>
                          Show all products
                        </button>
                      </div>
                    )}
                  </>
                ) : null}
              </>
            )}
          </DialogContent>
        </Dialog>
      </div>
    </WishContext.Provider>
  );
}
