import { useEffect, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  Check,
  ChevronRight,
  MessageSquareQuote,
  Search,
  ShoppingCart,
  ShoppingBag,
  Plus,
  Trash2,
} from "lucide-react";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import profile from "@/assets/profile.png";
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
  software,
  total,
  type Pack,
  type Tool,
} from "@/lib/store";
import { FeaturedPortfolio } from "./AppGallery";
import { ThemeButton } from "./AppSettings";
import { CompareGrades, FreePresets, DownloadPreset } from "./ColorPresets";
import { FeaturedPacks } from "./FeaturedPacks";
import { PackArt, SoftwareMark } from "./PackArt";

const cartKey = "rk.store.cart.v1";
const tools = Object.keys(software) as Tool[];
const shortNames = { pr: "Premiere", ae: "After Effects", dr: "DaVinci", cc: "CapCut" };
type Shelf = { title: string; items: Pack[]; tool?: Tool };
const all: Shelf = { title: "All products", items: catalog };
const best: Shelf = { title: "Best Selling Products", items: bestPicks };
const latest: Shelf = { title: "New Releases", items: releases };
const deals: Shelf = { title: "Discount Bundles", items: bundles };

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
  open: (p: Pack) => void;
  add: (p: Pack) => void;
}) {
  return items.map((pack) => {
    const inCart = cart.some((item) => covers(item, pack));
    return (
      <article key={pack.id} className="pack-card">
        <button
          type="button"
          className="pack-link"
          aria-label={"View " + pack.name}
          onClick={() => open(pack)}
        >
          <PackArt pack={pack} />
          <strong>{pack.name}</strong>
          <span>
            {pack.includes ? pack.description : software[pack.tools[0]] + " · " + pack.kind}
          </span>
        </button>
        <div className="pack-price">
          <strong>₹{pack.price}</strong>
          {pack.includes && <s>₹{total(pack.includes)}</s>}
          <button
            type="button"
            aria-label={inCart ? "View cart with " + pack.name : "Add " + pack.name + " to cart"}
            data-added={inCart}
            onClick={() => add(pack)}
          >
            {inCart ? <Check /> : <Plus />}
          </button>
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

function loadCart() {
  try {
    return restoreCart(localStorage.getItem(cartKey));
  } catch {
    return [];
  }
}

export default function StoreHome() {
  const [cart, setCart] = useState(loadCart);
  const [shelf, setShelf] = useState<Shelf | null>(null);
  const [detail, setDetail] = useState<Pack | null>(null);
  const [showCart, setShowCart] = useState(false);
  const [query, setQuery] = useState("");
  const dialog = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLElement | null>(null);
  const focusSearch = useRef(false);
  const busy = !!(shelf || detail || showCart);
  const matches = shelf ? searchCatalog(shelf.items, query, shelf.tool) : [];
  const freeMatches =
    shelf === all
      ? grades.filter((g) =>
          (g.name + " " + g.detail + " free presets LUT cube")
            .toLowerCase()
            .includes(query.toLowerCase().trim()),
        )
      : [];
  const viewing = showCart ? "Your cart" : (detail?.name ?? shelf?.title);
  const inCart = detail && cart.some((item) => covers(item, detail));

  useEffect(() => {
    try {
      localStorage.setItem(cartKey, JSON.stringify(cart.map((item) => item.id)));
    } catch {
      /* A private window can still use an in-memory cart. */
    }
  }, [cart]);
  useEffect(() => {
    if (!busy) return;
    dialog.current?.scrollTo(0, 0);
    if (!focusSearch.current) dialog.current?.focus({ preventScroll: true });
  }, [busy, detail, shelf, showCart]);

  function close() {
    setShelf(null);
    setDetail(null);
    setShowCart(false);
    setQuery("");
  }
  function browse(group: Shelf) {
    setQuery("");
    setDetail(null);
    setShowCart(false);
    setShelf(group);
  }
  function add(pack: Pack) {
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
              See all <ArrowRight />
            </button>
          )}
        </div>
        <p className="store-note">
          {group === best
            ? "Store preview · Sample picks & prices"
            : group === deals
              ? "Preview bundles · Estimated savings"
              : "Preview packs · Estimated prices"}
        </p>
        <div className="store-row">
          <Products items={group.items} cart={cart} open={setDetail} add={add} />
        </div>
      </section>
    );
  }

  return (
    <div className="app-page store-home">
      <header className="app-identity store-header">
        <Link to="/about" aria-label="About Rajeev Keer">
          <img src={profile} alt="" className="studio-portrait" />
          <div>
            <h1>
              {site.name}
              <ChevronRight />
            </h1>
            <p>Plugins &amp; presets</p>
          </div>
        </Link>
        <button
          type="button"
          className="glass"
          aria-label="Search products"
          onClick={() => {
            focusSearch.current = true;
            browse(all);
          }}
        >
          <Search />
        </button>
        <button
          type="button"
          className="glass"
          aria-label={"Open cart, " + cart.length + " items"}
          onClick={() => setShowCart(true)}
        >
          <ShoppingCart />
          {cart.length > 0 && <span className="cart-count">{cart.length}</span>}
        </button>
        <ThemeButton />
      </header>

      <FeaturedPacks open={setDetail} busy={busy} />
      <div className="software-row" role="group" aria-label="Shop by software">
        {tools.map((tool) => (
          <button
            type="button"
            key={tool}
            aria-label={software[tool]}
            onClick={() => browse({ ...all, tool, title: software[tool] })}
          >
            <SoftwareMark tool={tool} />
            {shortNames[tool]}
          </button>
        ))}
        <button type="button" onClick={() => browse(all)}>
          <SoftwareMark />
          All tools
        </button>
      </div>
      {section(best)}
      {section(latest)}
      <CompareGrades />
      {section(deals)}
      <FreePresets />
      <Reviews />
      <FeaturedPortfolio />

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
          {((showCart && (detail || shelf)) || (!showCart && detail && shelf)) && (
            <button
              type="button"
              className="store-back"
              onClick={() => (showCart ? setShowCart(false) : setDetail(null))}
            >
              <ArrowLeft />
              Back
            </button>
          )}
          <DialogTitle aria-live="polite">{viewing}</DialogTitle>
          <DialogDescription>
            {showCart
              ? "Preview cart · Confirm pricing and availability with Rajeev."
              : detail
                ? "Product concept · Estimated price"
                : shelf === best
                  ? "Store preview · Sample picks & prices"
                  : "Paid packs and prices are previews."}
          </DialogDescription>
          {showCart ? (
            <>
              {cart.length === 0 ? (
                <div className="empty-cart">
                  <ShoppingBag />
                  <p>Your cart is empty.</p>
                  <button type="button" className="shop-primary" onClick={() => browse(all)}>
                    Browse products
                  </button>
                </div>
              ) : (
                <>
                  {cart.map((pack) => (
                    <div className="cart-line" key={pack.id}>
                      <PackArt pack={pack} />
                      <span className="grow">
                        <strong>{pack.name}</strong>
                        <small>{pack.includes ? pack.description : software[pack.tools[0]]}</small>
                      </span>
                      <b>₹{pack.price}</b>
                      <button
                        type="button"
                        aria-label={"Remove " + pack.name}
                        onClick={() => setCart((prev) => prev.filter((p) => p.id !== pack.id))}
                      >
                        <Trash2 />
                      </button>
                    </div>
                  ))}
                  <div className="flex items-center justify-between">
                    <strong>Estimated total</strong>
                    <strong>₹{total(cart)}</strong>
                  </div>
                  <a
                    className="shop-primary"
                    href={whatsapp(
                      "Hi Rajeev, please confirm availability and pricing for " +
                        cart.map((p) => p.name).join(", ") +
                        ".",
                    )}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    Enquire on WhatsApp <ArrowUpRight />
                  </a>
                  <button type="button" className="continue-shopping" onClick={close}>
                    Continue browsing
                  </button>
                </>
              )}
            </>
          ) : detail ? (
            <>
              <PackArt pack={detail} />
              <div className="detail-tools">
                {detail.tools.map((t) => software[t]).join(" / ")} · {detail.kind}
              </div>
              <p>{detail.description}</p>
              {detail.includes && (
                <p className="text-sm text-primary">
                  Save ₹{total(detail.includes) - detail.price} compared with individual packs.
                </p>
              )}
              <button type="button" className="shop-primary" onClick={() => add(detail)}>
                <ShoppingCart />
                {inCart ? "View cart" : "Add to cart · ₹" + detail.price}
              </button>
            </>
          ) : shelf ? (
            <>
              <label className="store-search">
                <Search />
                <input
                  type="search"
                  aria-label="Search packs"
                  placeholder="Search packs and presets"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                />
              </label>
              {matches.length > 0 && (
                <div className="store-grid">
                  <Products items={matches} cart={cart} open={setDetail} add={add} />
                </div>
              )}
              {freeMatches.length > 0 && (
                <div className="lut-list">
                  <h3>Free Presets</h3>
                  {freeMatches.map((g) => (
                    <DownloadPreset grade={g} key={g.id} />
                  ))}
                </div>
              )}
              {!matches.length && !freeMatches.length && (
                <div className="empty-cart">
                  <p>No matches found.</p>
                  <button className="shop-primary" type="button" onClick={() => browse(all)}>
                    Show all products
                  </button>
                </div>
              )}
            </>
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}
