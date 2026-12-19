import { inspectStored } from "./upload-check.ts";
import { publicProduct, sellerJoins } from "./public-listings.ts";
import { z } from "zod";
import { head } from "@vercel/blob";
import { StudioError, type DB } from "./studio-db.ts";
import type { User } from "./studio-auth.ts";

// Public previews live in their own prefix. Never sign a customer deliverable as a demo.
export const demoPath = z.string().regex(/^demos\/[0-9a-f-]{36}\/[A-Za-z0-9_-]{1,72}\.(mp4|webm)$/);
const details = z.object({
  compatibility: z.string().trim().max(180).optional(),
  contents: z.string().trim().max(600).optional(),
  demo: demoPath.or(z.literal("")).optional(),
});

export async function saveDetails(
  db: DB,
  product: string,
  input: Record<string, unknown>,
  bytes?: number,
) {
  const v = details.parse(input);
  if (v.demo) {
    const asset = await head(v.demo);
    if (
      asset.pathname !== v.demo ||
      !asset.size ||
      asset.contentType !== (v.demo.endsWith(".mp4") ? "video/mp4" : "video/webm")
    )
      throw new StudioError("Upload an MP4 or WebM product demo.");
    await inspectStored(v.demo, asset.size);
  }
  const previous = db.prepare("SELECT * FROM product_details WHERE product=?").get(product);
  db.prepare(
    "INSERT OR REPLACE INTO product_details(product,compatibility,contents,demo,bytes) VALUES(?,?,?,?,?)",
  ).run(
    product,
    v.compatibility ?? previous?.compatibility ?? "",
    v.contents ?? previous?.contents ?? "",
    v.demo ?? previous?.demo ?? "",
    bytes ?? previous?.bytes ?? 0,
  );
}

export function listings(db: DB, sellerPayments = false) {
  return db
    .prepare(
      `SELECT p.id,p.name,p.price,p.tool,p.kind,p.description,p.active,p.created,
  COALESCE(d.compatibility,'') compatibility,COALESCE(d.contents,'') contents,COALESCE(d.bytes,0) bytes,
  COALESCE(d.demo,'')!='' demo,COALESCE(ls.licensing,'none') licensing,
  COALESCE((SELECT version FROM product_releases WHERE product=p.id ORDER BY id DESC LIMIT 1),'1.0') version,
  p.file,COALESCE(s.sellerId,'') sellerOwner,COALESCE(s.brand,'') sellerName,
  COALESCE(s.sellerId,'') sellerId,
  CASE WHEN ? AND s.status='approved' AND v.status='verified' AND v.providerReference!=''
    THEN 1 ELSE 0 END sellerPaymentReady FROM products p LEFT JOIN product_details d ON d.product=p.id
  LEFT JOIN library_settings ls ON ls.product=p.id ${sellerJoins}
  LEFT JOIN seller_verification v ON v.seller=sp.seller
  WHERE ${publicProduct} ORDER BY p.created DESC`,
    )
    .all(sellerPayments ? 1 : 0)
    .map(({ file, ...listing }) => ({
      ...listing,
      format: String(file).split(".").pop()?.toUpperCase(),
    }));
}

export function savedItems(db: DB, user: User) {
  return db
    .prepare("SELECT product FROM wishlist WHERE person=? ORDER BY saved DESC,rowid DESC")
    .all(user.id)
    .map((r) => String(r.product));
}

export function updateWishlist(db: DB, user: User, input: Record<string, unknown>) {
  const product = z
    .string()
    .uuid()
    .or(z.string().regex(/^[a-z][a-z0-9-]{0,45}$/));
  const { ids, save } = z
    .object({ ids: z.array(product).min(1).max(100), save: z.boolean() })
    .parse(input);
  const change = db.prepare(
    save
      ? "INSERT OR IGNORE INTO wishlist(person,product,saved) VALUES(?,?,?)"
      : "DELETE FROM wishlist WHERE person=? AND product=?",
  );
  for (const key of new Set(ids)) {
    if (save) change.run(user.id, key, Date.now());
    else change.run(user.id, key);
  }
  const wishlist = savedItems(db, user);
  if (wishlist.length > 100) throw new StudioError("Your wishlist is full. Remove an item first.");
  return { wishlist };
}
