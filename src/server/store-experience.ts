import { profileFields, profileJoin } from "./seller-profile.ts";
import { publicProduct, publicSeller as visibleSeller, sellerJoins } from "./public-listings.ts";
import { createHash } from "node:crypto";
import { z } from "zod";
import { authorize, type User } from "./studio-auth.ts";
import { database, StudioError, type DB } from "./studio-db.ts";

const id = z.string().uuid();
const sellerId = z.string().regex(/^PS-[A-F0-9]{12}$/);
const response = (body: unknown, status = 200) =>
  Response.json(body, {
    status, headers: {
      "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "no-referrer",
    },
  });
function check(value: unknown, error: string, status = 400): asserts value {
  if (!value) throw new StudioError(error, status);
}
function verifiedPurchase(db: DB, person: string, product: string) {
  return !!db.prepare(
    "SELECT 1 FROM jobs j JOIN payments p ON p.job=j.id " +
    "WHERE j.client=? AND j.product=? AND j.stage=4 AND p.voided=0 LIMIT 1"
  ).get(person, product);
}
const verifiedFilter =
  "EXISTS(SELECT 1 FROM jobs j JOIN payments pay ON pay.job=j.id " +
  "WHERE j.client=r.person AND j.product=r.product AND j.stage=4 AND pay.voided=0)";
function productReviews(db: DB, product: string) {
  return db.prepare(
    "SELECT r.rating,r.title,r.body,r.updated FROM product_reviews r " +
    "WHERE r.product=? AND r.status='published' AND " + verifiedFilter +
    " ORDER BY r.updated DESC LIMIT 70"
  ).all(product);
}
function ratings(db: DB, product: string) {
  const stat = db.prepare(
    "SELECT COUNT(*) count,ROUND(AVG(r.rating),1) average FROM product_reviews r " +
    "WHERE r.product=? AND r.status='published' AND " + verifiedFilter
  ).get(product);
  return { count: Number(stat?.count ?? 0), average: Number(stat?.average ?? 0) };
}
function isPublished(db: DB, product: string) {
  return !!db.prepare(
    `SELECT 1 FROM products p ${sellerJoins} WHERE p.id=? AND ${publicProduct}`
  ).get(product);
}
function publicSeller(db: DB, code: string) {
  const seller = db.prepare(
    `SELECT s.person,${profileFields},s.created,s.status FROM sellers s ${profileJoin} ` +
    `WHERE s.sellerId=? AND ${visibleSeller}`
  ).get(code);
  check(seller, "Creator shop is unavailable.", 404);
  const products = db.prepare(
    "SELECT p.id,p.name,p.price,p.kind,p.tool,p.description,d.demo!='' AS demo," +
    "COALESCE((SELECT COUNT(*) FROM product_reviews r WHERE r.product=p.id " +
    "AND r.status='published' AND " + verifiedFilter + "),0) ratingCount," +
    "COALESCE((SELECT ROUND(AVG(r.rating),1) FROM product_reviews r " +
    "WHERE r.product=p.id AND r.status='published' AND " + verifiedFilter + "),0) avgRating " +
    "FROM seller_products sp JOIN products p ON p.id=sp.product " +
    "LEFT JOIN product_details d ON d.product=p.id " +
    "WHERE sp.seller=? AND sp.status='approved' AND p.active=1 ORDER BY p.created DESC"
  ).all(seller.person);
  // A private application alone should never expose a new creator profile.
  const reviewed = seller.status === "approved";
  check(reviewed || products.length, "Creator shop is unavailable.", 404);
  return { seller: { sellerId:seller.sellerId, brand:seller.brand, bio:seller.bio, avatar:seller.avatar, joined:seller.created, reviewStatus:reviewed?"PreStore seller":"OTP verified" }, products };
}
function moderationQueue(db: DB) {
  return db.prepare(
    "SELECT r.product,r.person,r.rating,r.title,r.body,r.created,r.updated," +
    "p.name AS productName FROM product_reviews r " +
    "JOIN products p ON p.id=r.product WHERE r.status='pending' ORDER BY r.updated ASC LIMIT 100"
  ).all();
}
function getReview(db: DB, user: User|null, product: string) {
  check(isPublished(db,product), "Product is not available.", 404);
  const mine = user?.role === "client" ? db.prepare(
    "SELECT rating,title,body,status,updated FROM product_reviews WHERE product=? AND person=?"
  ).get(product,user.id) : null;
  return {
    reviews: productReviews(db, product),
    rating: ratings(db, product),
    canReview: !!(user?.role==="client" && verifiedPurchase(db,user.id,product)),
    mine: mine ?? null,
  };
}
function track(db: DB, product: string, visitor: unknown) {
  check(isPublished(db,product), "Product unavailable.", 404);
  const token = id.parse(visitor);
  const day = new Date().toISOString().slice(0,10);
  const digest = createHash("sha256").update(product + ":" + day + ":" + token).digest("hex");
  const inserted = db.prepare("INSERT OR IGNORE INTO product_view_keys(product,day,digest) VALUES(?,?,?)")
    .run(product,day,digest);
  if (inserted.changes) {
    db.prepare("INSERT INTO product_view_totals(product,day,views) VALUES(?,?,1) " +
      "ON CONFLICT(product,day) DO UPDATE SET views=views+1").run(product,day);
    db.prepare("DELETE FROM product_view_keys WHERE day < ?")
      .run(new Date(Date.now()-35*86400000).toISOString().slice(0,10));
  }
}
function submit(db: DB, user:User, body:Record<string,unknown>) {
  check(user.role==="client", "Only buyers can review products.",403);
  const data=z.object({
    product:id, rating:z.number().int().min(1).max(5),
    title:z.string().trim().min(4).max(90),
    review:z.string().trim().min(20).max(800),
  }).parse(body);
  check(isPublished(db,data.product), "Product is not available.",404);
  check(verifiedPurchase(db,user.id,data.product),
    "Only customers with a verified, non-refunded purchase can review this product.",403);
  const now=Date.now();
  db.prepare(
    "INSERT INTO product_reviews(product,person,rating,title,body,status,created,updated) " +
    "VALUES(?,?,?,?,?,'pending',?,?) ON CONFLICT(product,person) DO UPDATE SET " +
    "rating=excluded.rating,title=excluded.title,body=excluded.body,status='pending',updated=excluded.updated"
  ).run(data.product,user.id,data.rating,data.title,data.review,now,now);
}
export async function experience(req: Request) {
  try {
    const url=new URL(req.url),post=req.method==="POST";
    if(!post && req.method!=="GET")return response({error:"Method not supported."},405);
    if(post) {
      const origin=req.headers.get("origin");
      check(origin && new URL(origin).host===url.host &&
        (!process.env.VERCEL || new URL(origin).protocol==="https:") &&
        req.headers.get("x-prestore-experience")==="1" &&
        req.headers.get("content-type")?.startsWith("application/json"),
        "Invalid request origin.",403);
      check(Number(req.headers.get("content-length")??0)<12000,"Request is too large.",413);
    }
    const body:Record<string,unknown>=post?z.record(z.unknown()).parse(await req.json()):{};
    return await database(async db=>{
      let user:User|null=null;
      try {user=authorize(db,req)}
      catch(e){if(!(e instanceof StudioError && e.status===401))throw e;}
      if(!post) {
        if(url.searchParams.has("seller"))return response(publicSeller(db,sellerId.parse(url.searchParams.get("seller"))));
        if(url.searchParams.has("moderation")) {
          check(user?.role==="admin","Admin required.",403);
          return response({pending:moderationQueue(db)});
        }
        return response(getReview(db,user,id.parse(url.searchParams.get("product"))));
      }
      if(body.action==="view"){
        track(db,id.parse(body.product),body.visitor);
        return response({ok:true});
      }
      if(body.action==="review"){
        check(user,"Sign in to review a purchased product.",401);
        submit(db,user,body);
        return response({...getReview(db,user,id.parse(body.product)),notice:"Review submitted for moderation."});
      }
      if(body.action==="moderate"){
        check(user?.role==="admin","Admin required.",403);
        const product=id.parse(body.product),person=id.parse(body.person);
        const status=z.enum(["published","hidden"]).parse(body.status);
        const row=db.prepare("UPDATE product_reviews SET status=?,updated=? WHERE product=? AND person=? AND status='pending'")
          .run(status,Date.now(),product,person);
        check(row.changes,"Review is no longer pending.",409);
        return response({pending:moderationQueue(db)});
      }
      throw new StudioError("Unknown review action.",404);
    });
  }catch(e){
    if(e instanceof StudioError)return response({error:e.message},e.status);
    if(e instanceof z.ZodError||e instanceof SyntaxError)return response({error:"Please check the form fields."},400);
    console.error("Product experience error",e instanceof Error?e.name:"Error");
    return response({error:"Product reviews are temporarily unavailable."},503);
  }
}
