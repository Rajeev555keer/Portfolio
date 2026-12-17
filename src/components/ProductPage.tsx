import { useId, useState } from "react";
import { Link } from "@tanstack/react-router";
import {
  Check,
  ArrowUpRight,
  Share2,
  ArrowRight,
  ShoppingCart,
  Film,
  CheckCircle2,
  CircleHelp,
} from "lucide-react";
import { usePreferences } from "@/lib/app-preferences";
import { tr } from "@/lib/prestore-i18n";
import { software, sellerPaymentBlocked, type Pack } from "@/lib/store";
import { money } from "@/lib/studio";
import { colorMatrix, lookAsset } from "@/lib/color-presets";
import { site } from "@/data/site";
import { FloatingPreview } from "./StoreMotion";
import { DownloadPreset, CompareGrades } from "./ColorPresets";
import { WishButton } from "./Wishlist";
import { VerifiedReviews } from "./ProductExperience";
import { useEffect } from "react";

export function ShopLinks() {
  return (
    <nav className="shop-links" aria-label="Store help">
      <Link to="/refunds">Refund policy</Link>
      <span aria-hidden="true">·</span>
      <Link to="/support">Product support</Link>
    </nav>
  );
}

function VideoDemo({ pack }: { pack: Pack }) {
  const id = "demo" + useId().replace(/[^a-z0-9]/gi, "");
  const [original, setOriginal] = useState(false);
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  const grade = pack.grade;
  if (!grade && !pack.page?.demo) return <FloatingPreview pack={pack} />;
  return (
    <section className="shop-demo">
      {grade && (
        <svg aria-hidden="true" width="0" height="0" className="absolute">
          <filter id={id} colorInterpolationFilters="sRGB">
            <feColorMatrix type="matrix" values={colorMatrix(grade)} />
          </filter>
        </svg>
      )}
      {failed ? (
        <div className="shop-video-error">
          <p>Couldn’t load the demo.</p>
          <button
            type="button"
            onClick={() => {
              setFailed(false);
              setRetry(retry + 1);
            }}
          >
            Retry video
          </button>
        </div>
      ) : (
        <video
          key={retry}
          controls
          controlsList={grade ? "nodownload" : undefined}
          muted
          playsInline
          preload="metadata"
          poster={grade ? lookAsset(grade) : undefined}
          loop={!!grade}
          aria-label={pack.name + " product demo"}
          onError={() => setFailed(true)}
          src={grade ? undefined : "/api/studio?demo=" + encodeURIComponent(pack.id)}
          style={{ filter: grade && !original ? "url(#" + id + ")" : undefined }}
        >
          {grade && (
            <>
              <source type="video/webm" src={lookAsset(grade, "webm")} />
              <source type="video/mp4" src={lookAsset(grade, "mp4")} />
            </>
          )}
        </video>
      )}
      <div className="shop-switch">
        <span>
          <Film /> Demo
        </span>
        {grade && (
          <div role="group" aria-label="Video look">
            <button onClick={() => setOriginal(true)} aria-pressed={original}>
              Original
            </button>
            <button onClick={() => setOriginal(false)} aria-pressed={!original}>
              {grade.name}
            </button>
          </div>
        )}
      </div>
    </section>
  );
}

function ShareProduct({ pack }: { pack: Pack }) {
  const [status, setStatus] = useState("");
  async function share() {
    const url = site.url + "/product/" + encodeURIComponent(pack.id);
    try {
      if (navigator.share)
        await navigator.share({ title: pack.name, text: pack.name + " by Rajeev Keer", url });
      else {
        await navigator.clipboard.writeText(url);
        setStatus("Link copied");
      }
    } catch (e) {
      if (!(e instanceof Error && e.name === "AbortError")) setStatus(url);
    }
  }
  return (
    <>
      <button
        className="shop-icon"
        type="button"
        aria-label="Share product"
        onClick={() => void share()}
      >
        <Share2 />
      </button>
      {status && (
        <button type="button" onClick={() => setStatus("")} className="shop-notice" role="status">
          {status}
        </button>
      )}
    </>
  );
}

function size(bytes: number) {
  return bytes >= 1048576
    ? (bytes / 1048576).toFixed(1) + " MB"
    : Math.max(1, Math.round(bytes / 1024)) + " KB";
}
export function ProductPage({
  pack,
  inCart,
  online,
  sellerCheckoutEnabled = false,
  add,
  buy,
  related,
}: {
  pack: Pack;
  inCart: boolean;
  online: boolean;
  sellerCheckoutEnabled?: boolean;
  add: (p: Pack, element: HTMLElement) => void;
  buy: () => void;
  related: Pack[];
}) {
  const { grade, page } = pack;
  const { language } = usePreferences();
  const blocked = sellerPaymentBlocked(pack, online && sellerCheckoutEnabled);
  useEffect(() => {
    if (!pack.published) return;
    let visitor: string;
    try {
      visitor = sessionStorage.getItem("ps.visitor.v1") || crypto.randomUUID();
      sessionStorage.setItem("ps.visitor.v1", visitor);
    } catch { visitor = crypto.randomUUID(); }
    void fetch("/api/experience", {
      method:"POST",credentials:"same-origin",
      headers:{"Content-Type":"application/json","X-PreStore-Experience":"1"},
      body:JSON.stringify({action:"view",product:pack.id,visitor})
    }).catch(() => {});
  }, [pack.id, pack.published]);
  const includes = grade
    ? ["One 33-point RGB LUT in .cube format", grade.detail + " for standard SDR footage"]
    : (page?.contents?.split("\n").filter(Boolean) ?? []);
  return (
    <article className="shop-product">
      <div className="shop-title">
        <div>
          <span>{grade ? "Free preset" : pack.kind} · {pack.page?.sellerName || "RK EDITS"}</span>
          <h1>{pack.name}</h1>
        </div>
        <ShareProduct pack={pack} />
        <WishButton pack={pack} />
      </div>
      <VideoDemo pack={pack} />
      {grade ? (
        <Link className="hub-secondary finder-product-link" to="/finder" search={{ look: grade.id }}>
          <Film /> Try this LUT on my footage <ArrowRight />
        </Link>
      ) : (
        <section className="ps-paid-preview-note" aria-label="Preview availability">
          <strong>{page?.demo ? "Watch the product demo above" : "Exact product preview unavailable"}</strong>
          <p>{page?.demo
            ? "This seller demo shows the product, but we don't have an original comparison file."
            : "An exact before/after needs a verified preview from the creator. We won't simulate a paid preset."}</p>
          <Link to="/ai-studio"><Film aria-hidden="true" /> Try free sample LUTs on my video <ArrowRight aria-hidden="true" /></Link>
          <small>Free LUT examples are not a preview of this paid product.</small>
        </section>
      )}
      <p className="shop-description">{pack.description}</p>
      {blocked && <p className="store-note" role="status">{tr(language, "sellerPaymentOff")}</p>}
      <section className="shop-specs">
        <dl>
          <div>
            <dt>Software</dt>
            <dd>{pack.tools.map((t) => software[t]).join(" / ")}</dd>
          </div>
          <div>
            <dt>File</dt>
            <dd>
              {grade
                ? ".CUBE · 948 KB"
                : (page?.format ?? pack.kind) + (page?.bytes ? " · " + size(page.bytes) : "")}
            </dd>
          </div>
          <div>
            <dt>Version</dt>
            <dd>v{page?.version ?? "1.0"}</dd>
          </div>
          <div>
            <dt>Delivery</dt>
            <dd>{grade ? "Direct download" : online ? "My Library" : "Contact Rajeev"}</dd>
          </div>
        </dl>
        <p>
          {grade
            ? "Windows or macOS · Requires an editor with 33-point .cube import."
            : page?.compatibility ||
              "Check compatibility with your editor and version before ordering."}
        </p>
      </section>
      {grade && <CompareGrades preset={grade} />}
      <section className="shop-includes">
        <h2>What’s included</h2>
        {[
          ...includes,
          ...(page
            ? [
                "Product file and available updates in My Library",
                ...(page.licensing === "automatic"
                  ? ["Plugin licence key"]
                  : page.licensing === "provided"
                    ? ["Licence key issued by Rajeev"]
                    : []),
              ]
            : []),
        ].map((s, i) => (
          <div key={i}>
            <CheckCircle2 />
            {s}
          </div>
        ))}
      </section>
      <details className="shop-how" open={!!grade}>
        <summary>{grade ? "How to use this LUT" : "Installation & access"}</summary>
        {grade ? (
          <ol>
            <li>Download the .cube file to your editing computer.</li>
            <li>
              Balance exposure and white balance first. For log footage, convert to standard SDR
              before applying the look.
            </li>
            <li>
              Load the file as a creative LUT in your editor. Start at half strength and adjust to
              taste.
            </li>
          </ol>
        ) : (
          <p>
            Sign in with your purchase email on your editing computer. Open My Library and select
            the product for download, setup instructions and available licence details.
          </p>
        )}
        <Link
          to="/finder"
          search={{
            tab: "install",
            editor: pack.tools[0],
            format: grade ? "cube" : page?.format || pack.kind.toLowerCase(),
          }}
          className="shop-question"
        >
          Installation assistant <ArrowRight />
        </Link>
      </details>
      <Link
        className="shop-question"
        to="/support"
        search={{ product: pack.name, topic: "compatibility" }}
      >
        <CircleHelp />
        Ask about compatibility <ArrowRight />
      </Link>
      {pack.published && <VerifiedReviews product={pack.id} />}
      {page?.sellerId && <Link className="ps-creator-inline-link" to="/creator/$sellerId" params={{sellerId:page.sellerId}}><span><strong>Visit {page.sellerName}’s shop</strong><small>Explore the creator’s published products</small></span><ArrowRight /></Link>}
      {!!related.length && (
        <section className="shop-related">
          <h2>More to explore</h2>
          {related.map((p) => (
            <Link key={p.id} to="/product/$productId" params={{ productId: p.id }}>
              <span>{p.name}</span>
              <strong>{p.grade ? "Free" : money(p.price)}</strong>
              <ArrowRight />
            </Link>
          ))}
        </section>
      )}
      <ShopLinks />
      <div className="shop-dock">
        {grade ? (
          <DownloadPreset grade={grade} cta />
        ) : blocked ? (
          <button className="shop-primary" onClick={(e) => add(pack, e.currentTarget)}>
            <ShoppingCart /> {tr(language, inCart ? "viewCart" : "addToCart")} · {money(pack.price)}
          </button>
        ) : (
          <>
            <button
              className="shop-icon"
              aria-label={inCart ? "View cart" : "Add to cart"}
              onClick={(e) => add(pack, e.currentTarget)}
            >
              {inCart ? <Check /> : <ShoppingCart />}
            </button>
            {online ? (
              <button className="shop-primary" onClick={buy}>
                Buy now · {money(pack.price)} <ArrowRight />
              </button>
            ) : (
              <a
                className="shop-primary"
                href={
                  site.whatsapp +
                  "?text=" +
                  encodeURIComponent(
                    "Hi Rajeev, I’d like to order " + pack.name + " for " + money(pack.price) + ".",
                  )
                }
                target="_blank"
                rel="noreferrer"
              >
                Enquire · {money(pack.price)} <ArrowUpRight />
              </a>
            )}
          </>
        )}
      </div>
    </article>
  );
}
