import { profileFields, profileJoin, usernameField, followerCount } from "./seller-profile.ts";
import { publicProduct, publicSeller as visibleSeller, sellerJoins } from "./public-listings.ts";
import { createHash } from "node:crypto";
import { z } from "zod";
import { authorize, type User } from "./studio-auth.ts";
import { database, StudioError, type DB } from "./studio-db.ts";

const id = z.string().uuid();
const sellerId = z.string().regex(/^PS-[A-F0-9]{12}$/);
const shopKey = sellerId.or(z.string().regex(/^@[a-z0-9_]{3,24}$/i));
const liveShop = `${visibleSeller} AND EXISTS (SELECT 1 FROM users owner WHERE owner.id=s.person AND owner.enabled=1)
  AND (s.status='approved' OR EXISTS (
    SELECT 1 FROM seller_products sp JOIN products p ON p.id=sp.product
    WHERE sp.seller=s.person AND sp.status='approved' AND p.active=1
  ))`;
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
function publicSeller(db: DB, code: string, user: User|null) {
  const byName = code.startsWith("@");
  const seller = db.prepare(
    `SELECT s.person,${profileFields},s.created,s.status,(${liveShop}) AS isPublic,
     EXISTS(SELECT 1 FROM seller_follows WHERE seller=s.person AND follower=?) AS following
     FROM sellers s ${profileJoin}
     WHERE ${byName ? usernameField : "s.sellerId"}=? AND
     ((${liveShop}) OR (s.person=? AND s.status='pending' AND NOT EXISTS
       (SELECT 1 FROM seller_otp_access a WHERE a.person=s.person AND a.restricted=1)))`
  ).get(user?.id??null, byName?code.slice(1).toLowerCase():code, user?.id??null);
  check(seller, "Creator shop is unavailable.", 404);
  const owner = seller.person === user?.id;
  const products = !seller.isPublic ? [] : db.prepare(
    "SELECT p.id,p.name,p.price,p.kind,p.tool,p.description,d.demo!='' AS demo," +
    "COALESCE((SELECT COUNT(*) FROM product_reviews r WHERE r.product=p.id " +
    "AND r.status='published' AND " + verifiedFilter + "),0) ratingCount," +
    "COALESCE((SELECT ROUND(AVG(r.rating),1) FROM product_reviews r " +
    "WHERE r.product=p.id AND r.status='published' AND " + verifiedFilter + "),0) avgRating " +
    "FROM seller_products sp JOIN products p ON p.id=sp.product " +
    "LEFT JOIN product_details d ON d.product=p.id " +
    "WHERE sp.seller=? AND sp.status='approved' AND p.active=1 ORDER BY p.created DESC"
  ).all(seller.person);
  const {sellerId, brand, username, bio, avatar, banner, instagram, youtube, followers} = seller;
  return {
    seller: {sellerId, brand, username, bio, avatar, banner, instagram, youtube, followers,
      productCount:products.length, joined:seller.created, isPublic:!!seller.isPublic,
      reviewStatus:seller.status==="approved"?"PreStore seller":seller.isPublic?"OTP verified":""},
    products, owner, signedIn:!!user, following:!!seller.following
  };
}

function followShop(db: DB, user: User, input: unknown) {
  const change = z.object({action:z.literal("follow"),sellerId,following:z.boolean()}).strict().parse(input);
  const shop = db.prepare(`SELECT s.person FROM sellers s WHERE s.sellerId=? AND ${liveShop}`).get(change.sellerId);
  check(shop,"Creator shop is unavailable.",404);
  check(user.id!==shop.person,"You cannot follow your own shop.",403);
  if(change.following) {
    db.prepare("INSERT INTO seller_follows(seller,follower,created) VALUES(?,?,?) ON CONFLICT(seller,follower) DO NOTHING")
      .run(shop.person,user.id,Date.now());
  } else {
    db.prepare("DELETE FROM seller_follows WHERE seller=? AND follower=?").run(shop.person,user.id);
  }
  const row = db.prepare(`SELECT ${followerCount} AS followers FROM sellers s WHERE s.person=?`).get(shop.person);
  return {following:change.following, followers:row?.followers};
}

function followingShops(db: DB, user: User) {
  return db.prepare(`SELECT s.brand,s.sellerId,${usernameField} AS username
    FROM seller_follows sf JOIN sellers s ON s.person=sf.seller ${profileJoin}
    WHERE sf.follower=? AND ${liveShop} ORDER BY sf.created DESC`).all(user.id);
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
        if(url.searchParams.has("seller"))return response(publicSeller(db,shopKey.parse(url.searchParams.get("seller")),user));
        if(url.searchParams.has("following")){
          check(user,"Please sign in.",401);
          return response({shops:followingShops(db,user)});
        }
        if(url.searchParams.has("moderation")) {
          check(user?.role==="admin","Admin required.",403);
          return response({pending:moderationQueue(db)});
        }
        return response(getReview(db,user,id.parse(url.searchParams.get("product"))));
      }
      if(body.action==="follow"){
        check(user,"Sign in to follow a seller.",401);
        return response(followShop(db,user,body));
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
    }, body.action==="follow" ? 3 : 0);
  }catch(e){
    if(e instanceof StudioError)return response({error:e.message},e.status);
    if(e instanceof z.ZodError||e instanceof SyntaxError)return response({error:"Please check the form fields."},400);
    console.error("Product experience error",e instanceof Error?e.name:"Error");
    return response({error:"Product reviews are temporarily unavailable."},503);
  }
}
