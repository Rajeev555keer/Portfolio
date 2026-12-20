import { inspectContent, inspectStored, smallUploadLimit } from "./upload-check.ts";
import { allowFields, parseFields, readBytes, sameOrigin } from "./request-safety.ts";
import { randomBytes, randomUUID } from "node:crypto";
import { z } from "zod";
import { head, issueSignedToken, presignUrl, getDownloadUrl } from "@vercel/blob";
import { generateClientTokenFromReadWriteToken } from "@vercel/blob/client";
import { editSellerProfile, sellerProfile } from "./seller-profile.ts";
import { googleOptions } from "./google-auth.ts";
import { otpChannels, sellerOtp, sellerSession } from "./seller-otp.ts";
import { database, StudioError, type DB } from "./studio-db.ts";
import { cleanTags } from "../lib/seller-draft.ts";
import { b2UploadUrl, b2DownloadUrl, hasB2Storage, inspectB2Asset, isB2Asset, newB2Asset, MAX_B2_ASSET_BYTES } from "./b2-storage.ts";

type User = ReturnType<typeof sellerSession>;
const uuid = z.string().uuid();
const validFile = /^(?:b2:)?assets\/[0-9a-f-]{36}\/[A-Za-z0-9_-]{1,72}\.(zip|rar|7z|cube|prfpset|mogrt|ffx|drfx|pdf|mp4|webm|mov)$/i;
const validExt = /\.(zip|rar|7z|cube|prfpset|mogrt|ffx|drfx|pdf|mp4|webm|mov)$/i;
const validDemo = /^demos\/[0-9a-f-]{36}\/[A-Za-z0-9_-]{1,72}\.(mp4|webm)$/;
const days30 = () => new Date(Date.now()-30*86400000).toISOString().slice(0,10);
const kinds = z.enum(["Plugin", "Presets", "LUTs", "Templates", "Transitions", "Overlays", "Motion Graphics", "Sound Effects", "Fonts", "Stock Footage"]);
const tools = z.enum(["pr", "ae", "dr", "cc"]);
const headers = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };
const reply = (data: unknown, status = 200) => Response.json(data, { status, headers });
function check(value: unknown, message: string, status = 400): asserts value {
  if (!value) throw new StudioError(message, status);
}
export function commissionSplit(amount: number, percent: number) {
  check(Number.isSafeInteger(amount) && amount > 0 && Number.isInteger(percent) && percent >= 1 && percent <= 50,
    "Invalid commission.");
  const commission = Math.round(amount * percent / 100);
  return { gross: amount, commission, sellerAmount: amount - commission };
}
export function currentCommission(db: DB) {
  return Number(db.prepare("SELECT commissionPercent FROM seller_settings WHERE id=1").get()?.commissionPercent ?? 10);
}
export function recordSellerSale(db: DB, receipt: string, product: string, seller: string, gross: number, percent: number) {
  const values = commissionSplit(gross, percent);
  db.prepare(
    "INSERT OR IGNORE INTO seller_sales(receipt,seller,product,gross,rate,commission,sellerAmount,status,created) " +
    "VALUES(?,?,?,?,?,?,?,'earned',?)"
  ).run(receipt, seller, product, values.gross, percent, values.commission, values.sellerAmount, Date.now());
}
export function reverseSellerSale(db: DB, receipt: string) {
  db.prepare("UPDATE seller_sales SET status='refunded' WHERE receipt=?").run(receipt);
}
function sellerData(db: DB, user: User) {
  const seller = sellerProfile(db, user.id);
  const verification = seller ? db.prepare("SELECT businessType,status,note,submitted,verifiedAt FROM seller_verification WHERE seller=?").get(user.id) ?? null : null;
  const analytics = seller ? db.prepare(
    "SELECT COUNT(DISTINCT sp.product) AS products," +
    "COALESCE((SELECT SUM(v.views) FROM product_view_totals v JOIN seller_products own ON own.product=v.product WHERE own.seller=? AND v.day>=?),0) AS views30," +
    "COALESCE((SELECT COUNT(*) FROM seller_sales sale WHERE sale.seller=? AND sale.status='earned'),0) AS sales," +
    "COALESCE((SELECT SUM(sale.commission) FROM seller_sales sale WHERE sale.seller=? AND sale.status='earned'),0) AS commissionTotal " +
    "FROM seller_products sp WHERE sp.seller=?"
  ).get(user.id,days30(),user.id,user.id,user.id) : null;
  return {
    seller: seller ?? null,
    verification,
    analytics,
    products: seller ? db.prepare(
      "SELECT p.id,p.name,p.description,p.kind,p.tool,p.price,p.active,sp.status,sp.note,sp.created," +
      "COALESCE((SELECT SUM(v.views) FROM product_view_totals v WHERE v.product=p.id AND v.day>=?),0) AS views30," +
      "COALESCE((SELECT COUNT(*) FROM seller_sales sale WHERE sale.product=p.id AND sale.status='earned'),0) AS salesCount " +
      "FROM seller_products sp JOIN products p ON p.id=sp.product " +
      "WHERE sp.seller=? ORDER BY sp.created DESC LIMIT 100"
    ).all(days30(),user.id) : [],
    sales: seller ? db.prepare(
      "SELECT s.receipt,s.product,p.name,s.gross,s.rate,s.commission,s.sellerAmount,s.status," +
      "s.created,s.payoutReference,s.settled FROM seller_sales s " +
      "JOIN products p ON p.id=s.product WHERE s.seller=? ORDER BY s.created DESC LIMIT 100"
    ).all(user.id) : [],
  };
}
function adminData(db: DB) {
  return {
    verifications: db.prepare(
      "SELECT v.seller,s.sellerId,s.brand,v.legalName,v.businessType,v.status,v.note,v.submitted,v.providerReference,v.verifiedAt " +
      "FROM seller_verification v JOIN sellers s ON s.person=v.seller ORDER BY v.submitted DESC LIMIT 100"
    ).all(),
    sellers: db.prepare(
      "SELECT s.person,s.sellerId,s.brand,s.bio,s.status,s.note,s.created,u.email,u.name " +
      "FROM sellers s JOIN users u ON u.id=s.person ORDER BY s.updated DESC LIMIT 150"
    ).all(),
    products: db.prepare(
      "SELECT sp.product,sp.seller,sp.status,sp.note,sp.created,p.name,p.description,p.kind," +
      "p.tool,p.price,s.brand,s.sellerId FROM seller_products sp " +
      "JOIN products p ON p.id=sp.product JOIN sellers s ON s.person=sp.seller " +
      "ORDER BY sp.updated DESC LIMIT 200"
    ).all(),
    sales: db.prepare(
      "SELECT ss.receipt,ss.seller,ss.product,ss.gross,ss.rate,ss.commission,ss.sellerAmount," +
      "ss.status,ss.created,ss.payoutReference,ss.settled,s.brand,p.name,po.state AS orderState " +
      "FROM seller_sales ss JOIN sellers s ON s.person=ss.seller " +
      "JOIN products p ON p.id=ss.product JOIN pay_lines pl ON pl.receipt=ss.receipt " +
      "JOIN pay_orders po ON po.id=pl.checkout ORDER BY ss.created DESC LIMIT 200"
    ).all(),
  };
}
function state(db: DB, user: User | null) {
  return {
    user,
    otpChannels: otpChannels(),
    smsTrial: process.env.PRESTORE_SMS_TRIAL === "1",
    rate: currentCommission(db),
    ...(user?.role === "client" && hasB2Storage() ? { smallUploadLimit } : {}),
    ...(user?.role === "client" ? sellerData(db, user) : {}),
    ...(user?.role === "admin" ? { admin: adminData(db) } : {}),
  };
}
export function sellerCanAcceptPayments(db: DB, seller: string) {
  return !!db.prepare("SELECT 1 FROM sellers s JOIN seller_verification v ON v.seller=s.person JOIN users owner ON owner.id=s.person AND owner.enabled=1 " +
    "WHERE s.person=? AND s.status='approved' AND v.status='verified' AND v.providerReference!=''").get(seller);
}
function mustBeSeller(user: User) {
  check(user.role === "client", "Please use a customer account.", 403);
  check(user.canUpload, "Verify by OTP or wait for seller approval.", 403);
}
async function createUpload(db: DB, user: User, raw: unknown, sizeRaw?: unknown, proxy = false) {
  mustBeSeller(user);
  const name = z.string().min(4).max(200).parse(raw);
  check(validExt.test(name), "Unsupported file. Upload a digital editing file.", 400);
  const dot = name.lastIndexOf(".");
  const safe = name.slice(0,dot).replace(/[^A-Za-z0-9_-]+/g,"-").slice(0,64) || "file";
  const path = hasB2Storage()
    ? newB2Asset(name)
    : "assets/" + randomUUID() + "/" + safe + name.slice(dot).toLowerCase();
  check(validFile.test(path), "Unsupported file type.");
  const today = Date.now() - 86400000;
  const count = Number(db.prepare("SELECT COUNT(*) AS n FROM seller_uploads WHERE seller=? AND created>?").get(user.id,today)?.n ?? 0);
  check(count < 15, "Daily upload limit reached.", 429);
  if (isB2Asset(path)) {
    const size = z.number().int().min(1).max(MAX_B2_ASSET_BYTES).parse(sizeRaw);
    check(proxy || size > smallUploadLimit, "Use the private small-file upload for this file.");
    const reserved = Number(db.prepare("SELECT COALESCE(SUM(bytes),0) AS total FROM seller_b2_budget").get()?.total ?? 0);
    const safeAllowance = 8 * 1024 * 1024 * 1024;
    check(reserved + size <= safeAllowance,
      "PreStore B2 safety limit reached (8 GiB reserved). New uploads are paused to avoid charges.",429);
    const uploadUrl = b2UploadUrl(path, size);
    db.prepare("INSERT INTO seller_uploads(path,seller,created) VALUES(?,?,?)").run(path,user.id,Date.now());
    db.prepare("INSERT INTO seller_b2_budget(path,bytes,created) VALUES(?,?,?)").run(path,size,Date.now());
    return { uploadUrl, path, type:"application/octet-stream", storage:"b2" };
  }
  const token = await generateClientTokenFromReadWriteToken({
    pathname: path, maximumSizeInBytes: 200 * 1024 * 1024,
    allowedContentTypes: ["application/octet-stream"], addRandomSuffix: false,
    allowOverwrite: false, validUntil: Date.now() + 3600000,
  });
  db.prepare("INSERT INTO seller_uploads(path,seller,created) VALUES(?,?,?)").run(path,user.id,Date.now());
  return { token, path, type:"application/octet-stream", storage:"blob" };
}
async function createDemoUpload(db: DB,user:User,raw:unknown){
  mustBeSeller(user);
  check(Number(db.prepare("SELECT COUNT(*) n FROM seller_uploads WHERE seller=? AND created>?")
    .get(user.id, Date.now() - 86400000)?.n ?? 0) < 15, "Daily upload limit reached.", 429);
  const name=z.string().min(5).max(180).regex(/\.(mp4|webm)$/i).parse(raw);
  const path="demos/"+randomUUID()+"/"+name.replace(/[^a-zA-Z0-9_-]+/g,"-").replace(/-mp4$/i,".mp4").replace(/-webm$/i,".webm").slice(0,76);
  check(validDemo.test(path),"Choose an MP4 or WebM demo.");
  const type=path.endsWith(".mp4")?"video/mp4":"video/webm";
  const token=await generateClientTokenFromReadWriteToken({
    pathname:path,maximumSizeInBytes:30*1024*1024,
    allowedContentTypes:[type],addRandomSuffix:false,allowOverwrite:false,validUntil:Date.now()+3600000,
  });
  db.prepare("INSERT INTO seller_uploads(path,seller,created) VALUES(?,?,?)").run(path,user.id,Date.now());
  return {token,path,type};
}
async function uploadedAsset(path: string) {
  if (!isB2Asset(path)) return head(path);
  const file = await inspectB2Asset(path);
  return file ? { pathname: path, size: file.size, contentType: file.contentType } : null;
}
async function validateDemo(db:DB,user:User,raw:unknown){
  if(!raw)return "";
  const name=z.string().regex(validDemo).parse(raw);
  check(!!db.prepare("SELECT 1 FROM seller_uploads WHERE path=? AND seller=?").get(name,user.id),"Demo must belong to this seller.",403);
  check(!db.prepare("SELECT 1 FROM product_details WHERE demo=?").get(name),"Demo already belongs to a product.",409);
  const uploaded=await head(name);
  check(uploaded.pathname===name&&uploaded.size>0&&uploaded.size<=30*1024*1024&&
    uploaded.contentType===(name.endsWith(".mp4")?"video/mp4":"video/webm"),"Demo was not uploaded as a supported video.");
  await inspectStored(name, uploaded.size);
  return name;
}
async function mutate(db: DB, user: User, b: Record<string,unknown>) {
  const now=Date.now();
  switch(b.action) {
    case "openSeller": {
      check(user.canCreateSeller,"Verify your account before creating a Seller ID.",403);
      const sellerId = "PS-" + randomBytes(6).toString("hex").toUpperCase();
      const brand = z.string().trim().max(65).refine(value => !value || value.length>=3).default("").parse(b.brand);
      db.prepare("INSERT INTO sellers(person,sellerId,brand,bio,status,created,updated) VALUES(?,?,?,'','pending',?,?)")
        .run(user.id,sellerId,brand || "Creator " + sellerId.slice(-6),now,now);
      return {};
    }
    case "sellerProfile": {
      check(user.role==="client","Seller account required.",403);
      editSellerProfile(db,user.id,b);
      return {};
    }
    case "sellerApply": {
      check(user.role==="client","Please create a customer account to become a seller.",403);
      const v=z.object({brand:z.string().trim().min(3).max(65),bio:z.string().trim().min(20).max(500),rights:z.literal(true)}).parse(b);
      const existing=db.prepare("SELECT status FROM sellers WHERE person=?").get(user.id);
      check(!existing || existing.status==="rejected","Seller application is already submitted.",409);
      if(existing) db.prepare("DELETE FROM seller_profiles WHERE person=?").run(user.id);
      // Re-applications after an owner rejection still require explicit approval.
      if(existing) db.prepare("INSERT INTO seller_otp_access(person,restricted) VALUES(?,1) ON CONFLICT(person) DO UPDATE SET restricted=1").run(user.id);
      if(existing) db.prepare("UPDATE sellers SET brand=?,bio=?,status='pending',note='',updated=? WHERE person=?")
        .run(v.brand,v.bio,now,user.id);
      else db.prepare("INSERT INTO sellers(person,sellerId,brand,bio,status,created,updated) VALUES(?,?,?,?,'pending',?,?)")
        .run(user.id,"PS-"+randomBytes(6).toString("hex").toUpperCase(),v.brand,v.bio,now,now);
      return {};
    }
    case "sellerUpload": return createUpload(db,user,b.name,b.size);
    case "sellerDemoUpload": return createDemoUpload(db,user,b.name);
    case "sellerVerification": {
      check(user.role==="client","Seller account required.",403);
      check(!!db.prepare("SELECT 1 FROM sellers WHERE person=?").get(user.id),"Apply for a Seller ID first.",403);
      const info=z.object({legalName:z.string().trim().min(3).max(120),businessType:z.enum(["individual","registered_business"]),consent:z.literal(true)}).parse(b);
      const previous=db.prepare("SELECT status FROM seller_verification WHERE seller=?").get(user.id);
      check(!previous || previous.status==="needs_changes","Verification has already been submitted.",409);
      db.prepare("INSERT INTO seller_verification(seller,legalName,businessType,status,submitted) VALUES(?,?,?,'submitted',?) " +
        "ON CONFLICT(seller) DO UPDATE SET legalName=excluded.legalName,businessType=excluded.businessType," +
        "status='submitted',note='',providerReference='',verifiedAt=0,submitted=excluded.submitted")
        .run(user.id,info.legalName,info.businessType,now);
      return {};
    }
    case "sellerProduct": {
      mustBeSeller(user);
      const v=z.object({
        name:z.string().trim().min(4).max(100),description:z.string().trim().min(30).max(1000),
        kind:kinds,tool:tools,price:z.number().int().min(29).max(50000),
        file:z.string().regex(validFile),rights:z.literal(true),
        tags:z.array(z.string().trim().min(2).max(30)).max(8).optional(),
      }).parse(b);
      // Older clients promise a private review. Publish only when the UI
      // explicitly requested it and this session is still eligible.
      const requested=b.publishNow===true;
      check(!requested || user.canPublish,"Verify by OTP to publish directly.",403);
      allowFields(b, ["name", "description", "kind", "tool", "price", "file", "rights", "tags", "demo", "publishNow"]);
      const count=Number(db.prepare("SELECT COUNT(*) AS n FROM seller_products WHERE seller=?").get(user.id)?.n??0);
      check(count<60,"Seller listing limit reached.",429);
      check(!!db.prepare("SELECT 1 FROM seller_uploads WHERE path=? AND seller=?").get(v.file,user.id),"Upload the file from your own seller account.",403);
      check(!db.prepare("SELECT 1 FROM products WHERE file=?").get(v.file),"File already listed.",409);
      const uploaded=await uploadedAsset(v.file);
      check(uploaded && uploaded.pathname===v.file && uploaded.size>0 && uploaded.size<=MAX_B2_ASSET_BYTES,
        "Complete the private file upload before submitting.");
      check(uploaded.contentType === "application/octet-stream", "Invalid private file type.");
      if (isB2Asset(v.file)) {
        const reservation = db.prepare("SELECT bytes FROM seller_b2_budget WHERE path=?").get(v.file);
        check(reservation?.bytes === uploaded.size, "File size does not match the upload.",409);
      }
      const verifiedLut = await inspectStored(v.file, uploaded.size);
      const published = requested && verifiedLut;
      const demo=await validateDemo(db,user,b.demo);
      const id=randomUUID();
      db.prepare("INSERT INTO products(id,name,description,kind,tool,price,file,active,created) VALUES(?,?,?,?,?,?,?,?,?)")
        .run(id,v.name,v.description,v.kind,v.tool,v.price,v.file,published?1:0,now);
      db.prepare("INSERT INTO product_details(product,compatibility,contents,demo,bytes) VALUES(?,?,?,?,?)")
        .run(id,"","Digital editing asset submitted by seller",demo,uploaded.size);
      db.prepare("INSERT INTO seller_products(product,seller,status,created,updated) VALUES(?,?,?,?,?)")
        .run(id,user.id,published?"approved":"pending",now,now);
      db.prepare("INSERT INTO seller_product_tags(product,tags) VALUES(?,?)").run(id,JSON.stringify(cleanTags(v.tags??[])));
      db.prepare("INSERT INTO product_releases(product,version,notes,created) VALUES(?,'1.0','Seller original',?)").run(id,now);
      db.prepare("INSERT INTO library_settings(product,guide,licensing,revision) VALUES(?,'Follow the creator installation instructions.','none',1)").run(id);
      return {product:id,published};
    }
    case "sellerWithdraw": {
      mustBeSeller(user);
      const product=uuid.parse(b.product);
      check(!!db.prepare("SELECT 1 FROM seller_products WHERE product=? AND seller=? AND status IN ('pending','approved')").get(product,user.id),
        "Listing not found.",404);
      db.prepare("UPDATE products SET active=0 WHERE id=?").run(product);
      db.prepare("UPDATE seller_products SET status='withdrawn',updated=? WHERE product=?").run(now,product);
      return {};
    }
    case "adminSeller": {
      check(user.role==="admin","Admin required.",403);
      const person=uuid.parse(b.person),status=z.enum(["approved","rejected","suspended"]).parse(b.status);
      const note=z.string().trim().max(350).parse(b.note??"");
      const row=db.prepare("UPDATE sellers SET status=?,note=?,updated=? WHERE person=?").run(status,note,now,person);
      check(row.changes,"Seller not found.",404);
      if(status==="approved")db.prepare("UPDATE seller_otp_access SET restricted=0 WHERE person=?").run(person);
      else db.prepare("UPDATE products SET active=0 WHERE id IN (SELECT product FROM seller_products WHERE seller=?)").run(person);
      return {};
    }
    case "adminProduct": {
      check(user.role==="admin","Admin required.",403);
      const product=uuid.parse(b.product),status=z.enum(["approved","rejected"]).parse(b.status);
      const note=z.string().trim().max(350).parse(b.note??"");
      const row=db.prepare("SELECT p.file,sp.status,s.status sellerStatus FROM products p JOIN seller_products sp ON sp.product=p.id JOIN sellers s ON s.person=sp.seller WHERE p.id=?").get(product);
      check(row && ["pending","approved","rejected"].includes(String(row.status)),"Seller product not found.",404);
      if(status==="approved"){
        check(row.sellerStatus==="approved","Approve the seller first.",409);
        check(b.scanConfirmed===true,"Confirm that you scanned and reviewed the private file before publishing.",409);
        const file=await uploadedAsset(String(row.file));
        check(file && file.pathname===row.file && file.size>0 && file.size<=MAX_B2_ASSET_BYTES,"Seller file is unavailable.",409);
        check(file.contentType === "application/octet-stream", "Invalid private file type.");
        if (isB2Asset(row.file)) {
          const budget = db.prepare("SELECT bytes,created FROM seller_b2_budget WHERE path=?").get(row.file);
          check(budget && budget.bytes === file.size, "Check the original upload.", 409);
          // A direct B2 PUT can be reused until its ten-minute signature expires.
          check(file.size <= smallUploadLimit || now > Number(budget.created) + 600000,
            "Wait ten minutes from the upload before approving the file.",409);
        }
        await inspectStored(String(row.file), file.size);
      }
      db.prepare("UPDATE products SET active=? WHERE id=?").run(status==="approved"?1:0,product);
      db.prepare("UPDATE seller_products SET status=?,note=?,updated=? WHERE product=?").run(status,note,now,product);
      return {};
    }
    case "adminVerification": {
      check(user.role==="admin","Admin required.",403);
      const person=uuid.parse(b.seller),status=z.enum(["verified","needs_changes"]).parse(b.status);
      const note=z.string().trim().max(350).parse(b.note??"");
      const ref=z.string().trim().max(120).parse(b.reference??"");
      if(status==="verified")check(ref.length>=8 && note.length>=15,
        "Record an external KYC provider reference and a verification note before marking verified.");
      const row=db.prepare("UPDATE seller_verification SET status=?,note=?,providerReference=?,verifiedAt=? " +
        "WHERE seller=? AND status='submitted'").run(status,note,status==="verified"?ref:"",status==="verified"?now:0,person);
      check(row.changes,"Verification request not found.",409);
      return {};
    }
    case "adminRate": {
      check(user.role==="admin","Admin required.",403);
      const rate=z.number().int().min(1).max(50).parse(b.rate);
      db.prepare("UPDATE seller_settings SET commissionPercent=? WHERE id=1").run(rate);
      return {};
    }
    case "adminReviewFile": {
      check(user.role==="admin","Admin required.",403);
      const product=uuid.parse(b.product);
      const row=db.prepare("SELECT p.file FROM products p JOIN seller_products sp ON sp.product=p.id WHERE p.id=?").get(product);
      check(row && validFile.test(String(row.file)),"Seller file not found.",404);
      if(isB2Asset(row.file)) return {reviewUrl:b2DownloadUrl(String(row.file),300)};
      const token=await issueSignedToken({pathname:String(row.file),operations:["get"],validUntil:now+300000});
      const signed=await presignUrl(token,{operation:"get",pathname:String(row.file),access:"private"});
      return {reviewUrl:getDownloadUrl(signed.presignedUrl)};
    }
    case "adminSettle": {
      check(user.role==="admin","Admin required.",403);
      const receipt=uuid.parse(b.receipt),reference=z.string().trim().min(6).max(120).parse(b.reference);
      const row=db.prepare(
        "SELECT s.status,s.settled,s.created,p.voided,po.state FROM seller_sales s JOIN payments p ON p.id=s.receipt " +
        "JOIN pay_lines pl ON pl.receipt=s.receipt JOIN pay_orders po ON po.id=pl.checkout WHERE s.receipt=?"
      ).get(receipt);
      check(row && row.status==="earned"&&!row.settled&&!row.voided&&row.state==="paid"&&Number(row.created)<now-7*86400000,
        "Only eligible sales older than 7 days can be marked as externally paid.",409);
      db.prepare("UPDATE seller_sales SET payoutReference=?,settled=? WHERE receipt=? AND settled=0").run(reference,now,receipt);
      return {};
    }
    default: throw new StudioError("Unknown marketplace action.");
  }
}
export async function marketplace(req: Request) {
  try {
    const url=new URL(req.url), post=req.method==="POST";
    if(!post&&req.method!=="GET")return reply({error:"Method not allowed."},405);
    if(!post && url.searchParams.has("login")) {
      return reply({...googleOptions(req),otpChannels:otpChannels(),smsTrial:process.env.PRESTORE_SMS_TRIAL==="1"});
    }
    if (post) {
      const binary = req.headers.get("content-type") === "application/octet-stream";
      sameOrigin(req, "x-prestore-marketplace", binary);
      if (binary) return await uploadSmallFile(req);
    }
    const raw = post ? await readBytes(req, 87999) : null;
    const bytes = raw?.byteLength ?? 0;
    const body = raw ? parseFields(raw) : {};
    if (post && typeof body.action !== "string") throw new StudioError("Invalid action.");
    if (body.action === "sellerOtpStart" || body.action === "sellerOtpVerify")
      allowFields(body, ["contact", "challenge", "code", "purpose", "brand"]);
    if(body.action!=="sellerProfile")
      check(Math.max(bytes, Number(req.headers.get("content-length")??0))<24000,"Request too large.",413);
    if(body.action==="sellerOtpStart" || body.action==="sellerOtpVerify"){
      check(req.headers.get("origin")===url.origin,"Invalid request origin.",403);
      return await sellerOtp(req,body);
    }
    return await database(async db=>{
      let user:User|null=null;
      try{user=sellerSession(db,req)}catch(e){if(!(e instanceof StudioError&&e.status===401))throw e}
      if(!post)return reply({...state(db,user),...googleOptions(req)});
      check(user,"Sign in to manage a seller account.",401);
      const extra=await mutate(db,user,body);
      const current = body.action==="openSeller" || body.action==="sellerApply" ? sellerSession(db,req) : user;
      return reply({...state(db,current),...extra});
    }, !post ? 8 : 0);
  }catch(e){
    if(e instanceof StudioError)return reply({error:e.message},e.status);
    if(e instanceof z.ZodError||e instanceof SyntaxError)return reply({error:"Check the form values."},400);
    console.error("Marketplace error",e instanceof Error?e.name:"Error");
    return reply({error:"Marketplace unavailable. Try again."},503);
  }
}

// Never accept a client-supplied storage URL or object key. Reserve a new
// private object with the same approval, size and quota rules as direct PUT.
async function uploadSmallFile(req: Request) {
  check(hasB2Storage(), "Private upload is unavailable.", 503);
  const length = Number(req.headers.get("content-length"));
  check(Number.isSafeInteger(length) && length > 0 && length <= smallUploadLimit, "Invalid file size.", 413);
  let name: string;
  try {
    name = decodeURIComponent(req.headers.get("x-prestore-filename") || "");
  } catch {
    throw new StudioError("Invalid file name.");
  }
  const bytes = await readBytes(req, length);
  check(bytes.byteLength === length, "Incomplete upload.");
  const reservation = await database(async db => {
    const user = sellerSession(db, req);
    mustBeSeller(user);
    if (!validExt.test(name) || name.length > 200) throw new StudioError("Unsupported editing file.");
    inspectContent(name, bytes, length);
    return createUpload(db, user, name, length, true);
  });
  check(reservation.uploadUrl && reservation.storage === "b2", "Private upload is unavailable.", 503);
  // The database lock has been released before the network request.
  try {
    const stored = await fetch(reservation.uploadUrl, {
      method: "PUT", body: new Uint8Array(bytes), redirect: "error",
      headers: { "Content-Type": "application/octet-stream" },
      signal: AbortSignal.timeout(25000),
    });
    if (!stored.ok) throw new Error("Storage rejected upload.");
  } catch {
    throw new StudioError("Could not save the private file. Please try again.", 502);
  }
  return reply({ path: reservation.path, storage: "b2" });
}
