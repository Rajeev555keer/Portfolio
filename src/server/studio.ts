import { inspectStored } from "./upload-check.ts";
import { allowFields, parseFields, readBytes, sameOrigin } from "./request-safety.ts";
import { sellerProfile } from "./seller-profile.ts";
import { googleAuth, googleOptions, googleStatus } from "./google-auth.ts";
import { publicProduct, sellerJoins } from "./public-listings.ts";
import { offeredPass, memberships, passAction, passDownload } from "./memberships.ts";
import { partnerData, partnerAction, affiliateSettings, referralLink } from "./affiliates.ts";
import { launchFiles } from "./launch-files.ts";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { head, issueSignedToken, presignUrl, getDownloadUrl } from "@vercel/blob";
import { generateClientTokenFromReadWriteToken } from "@vercel/blob/client";
import { b2DownloadUrl, isB2Asset } from "./b2-storage.ts";
import { database, StudioError, type DB } from "./studio-db.ts";
import {
  authenticate,
  authorize,
  cookie,
  code,
  digest,
  email,
  session,
  type User,
} from "./studio-auth.ts";
import { demoPath, saveDetails, listings, savedItems, updateWishlist } from "./merchandise.ts";
import { configure, gateway, verifyConnection } from "./gateway.ts";
import {
  availableCoupon,
  startPayment,
  checkPayment,
  outstanding,
  couponCode as discount,
  couponPercent as percent,
} from "./checkout.ts";
import {
  managedProducts,
  libraryItems,
  publishRelease,
  assignLicence,
  issueAutomaticKey,
  revealLicence,
  productFile,
  requestDownload,
} from "./library.ts";
import { dayIST } from "../lib/studio.ts";

const id = z.string().uuid();
const title = z.string().trim().min(1).max(100);
const text = z.string().trim().max(1000);
const day = z.string().date();
const amount = z.number().int().min(0).max(100000000);
const base = {
  "Cache-Control": "private, no-store",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
  "X-Robots-Tag": "noindex",
};
function json(data: unknown, status = 200, sessionCookie?: string) {
  return Response.json(data, {
    status,
    headers: { ...base, ...(sessionCookie ? { "Set-Cookie": sessionCookie } : {}) },
  });
}
function check(condition: unknown, message: string, status = 400): asserts condition {
  if (!condition) throw new StudioError(message, status);
}
const forbid = () => {
  throw new StudioError("Access denied.", 403);
};
const filePattern =
  /^assets\/[0-9a-f-]{36}\/[A-Za-z0-9_-]{1,72}\.(mp4|webm|mov|zip|cube|prfpset|mogrt|ffx|drfx|pdf|rar|7z)$/i;
const file = z.string().regex(filePattern);
const projectData = z.object({
  title,
  stage: z.number().int().min(0).max(4),
  due: day.or(z.literal("")),
  notes: text,
  fee: amount,
  preview: file.optional(),
  delivery: file.optional(),
  version: z.number().int().positive().optional(),
  id: id.optional(),
  client: id,
  imported: id.optional(),
});

function offers(db: DB) {
  return { plan: offeredPass(db), affiliates: affiliateSettings(db) };
}

function state(db: DB, user: User) {
  const profile = user.role === "client" ? sellerProfile(db, user.id) : null;
  const admin = user.role === "admin";
  const scope = admin ? "" : " WHERE j.client=?";
  const params = admin ? [] : [user.id];
  const jobs = db
    .prepare(
      `SELECT j.id,j.client,j.title,j.stage,j.fee,j.original,j.due,j.product,j.coupon,j.created,j.updated,j.version,
     j.previewFile!='' AS preview,j.finalFile!='' AND j.stage=4 AS delivery,
     COALESCE((SELECT SUM(amount) FROM payments WHERE job=j.id AND voided=0),0) AS paid
     ${admin ? ",j.notes,j.imported,j.finalFile!='' AS attached,EXISTS(SELECT 1 FROM licence_keys WHERE job=j.id) AS keyAssigned" : ""} FROM jobs j${scope} ORDER BY j.updated DESC`,
    )
    .all(...params);
  const connection = gateway(db);
  return {
    user,
    ...(profile ? { sellerProfile: profile } : {}),
    programmes: { ...offers(db), memberships: memberships(db, user), ...partnerData(db, user) },
    paymentsOnline: connection.enabled,
    ...(admin ? { gateway: connection } : {}),
    openOrders: outstanding(db, user),
    jobs,
    clients: admin
      ? db
          .prepare(
            "SELECT id,email,name,enabled,joined,inviteUntil,EXISTS(SELECT 1 FROM shoppers WHERE person=users.id) AS shopper FROM users WHERE role='client' ORDER BY name COLLATE NOCASE",
          )
          .all()
      : [],
    products: admin ? managedProducts(db) : [],
    library: libraryItems(db, user),
    coupons: admin ? db.prepare("SELECT * FROM coupons ORDER BY rowid DESC").all() : [],
    payments: db
      .prepare(
        "SELECT p.id,p.job,p.amount,p.day,p.method,p.created,p.voided," +
          (admin
            ? "(SELECT checkout FROM pay_lines WHERE receipt=p.id) AS checkout,p.reference"
            : "'' AS reference") +
          " FROM payments p JOIN jobs j ON p.job=j.id" +
          scope +
          " ORDER BY p.day DESC,p.created DESC",
      )
      .all(...params),
    revisions: db
      .prepare(
        "SELECT r.* FROM revisions r JOIN jobs j ON r.job=j.id" +
          scope +
          " ORDER BY r.created DESC",
      )
      .all(...params),
  };
}
function owned(db: DB, user: User, key: unknown) {
  const job = db.prepare("SELECT * FROM jobs WHERE id=?").get(id.parse(key));
  check(job && (user.role === "admin" || job.client === user.id), "Project not found.", 404);
  return job;
}
async function verifyFile(path: string, preview = false) {
  file.parse(path);
  if (preview) check(/\.(mp4|webm)$/i.test(path), "Choose an MP4 or WebM preview.");
  const uploaded = await head(path);
  check(uploaded.pathname === path && uploaded.size > 0 && uploaded.size <= 512 * 1024 ** 2, "Upload has not finished.");
  if (preview)
    check(["video/mp4", "video/webm"].includes(uploaded.contentType), "Invalid video format.");
  await inspectStored(path, uploaded.size);
  return uploaded.size;
}
async function download(db: DB, user: User, url: URL) {
  const job = owned(db, user, url.searchParams.get("job"));
  const preview = url.searchParams.get("part") === "preview";
  const path = preview
    ? job.previewFile
    : job.product
      ? productFile(db, job.id, user.role === "client" ? user.id : undefined)
      : job.finalFile;
  check(path && (preview || job.stage === 4), "File unavailable.", 404);
  const location = await signedFile(path, preview);
  return new Response(null, { status: 302, headers: { ...base, Location: location } });
}
async function signedFile(
  path: unknown,
  preview = false,
  demo = false,
  expires = Number.MAX_SAFE_INTEGER,
) {
  if (expires <= Date.now()) throw new StudioError("Download access expired.", 403);
  if (!demo && isB2Asset(path)) {
    return b2DownloadUrl(path, Math.max(1, Math.min(preview ? 1800 : 300, Math.floor((expires - Date.now()) / 1000))));
  }
  const pathname = demo ? demoPath.parse(path) : file.parse(path);
  const token = await issueSignedToken({
    pathname,
    operations: ["get"],
    validUntil: Math.min(expires, Date.now() + (preview ? 1800 : 300) * 1000),
  });
  const { presignedUrl } = await presignUrl(token, {
    operation: "get",
    pathname,
    access: "private",
  });
  return preview ? presignedUrl : getDownloadUrl(presignedUrl);
}

async function manage(db: DB, body: Record<string, unknown>) {
  const now = Date.now();
  const key = randomUUID();
  switch (body.action) {
    case "verifyGateway": {
      await verifyConnection(db);
      break;
    }
    case "upload": {
      const name = z.string().max(230).parse(body.name);
      const dot = name.lastIndexOf(".");
      const safe =
        name
          .slice(0, dot)
          .replace(/[^a-zA-Z0-9_-]+/g, "-")
          .slice(0, 72) || "file";
      const demo = body.demo === true;
      const path = (demo ? "demos/" : "assets/") + key + "/" + safe + name.slice(dot).toLowerCase();
      check(
        demo ? demoPath.safeParse(path).success : filePattern.test(path),
        "Choose an MP4, WebM, MOV, PDF, ZIP, RAR, 7z or supported preset.",
      );
      const type = path.endsWith(".mp4")
        ? "video/mp4"
        : path.endsWith(".webm")
          ? "video/webm"
          : "application/octet-stream";
      const token = await generateClientTokenFromReadWriteToken({
        pathname: path,
        maximumSizeInBytes: 512 * 1024 ** 2,
        allowedContentTypes: [type],
        addRandomSuffix: false,
        allowOverwrite: false,
        validUntil: now + 3600000,
      });
      return { token, path, type };
    }
    case "invite": {
      const secret = code();
      const until = now + 48 * 3600000;
      if (body.id) {
        const client = id.parse(body.id);
        check(
          db
            .prepare(
              "UPDATE users SET invite=?,inviteUntil=?,password=NULL,joined=0 WHERE id=? AND role='client' AND enabled=1",
            )
            .run(digest(secret), until, client).changes,
          "Client unavailable.",
        );
        db.prepare("DELETE FROM sessions WHERE person=?").run(client);
      } else {
        const address = email.parse(body.email);
        check(
          !db.prepare("SELECT 1 FROM users WHERE email=?").get(address) &&
            !db.prepare("SELECT 1 FROM google_accounts WHERE address=?").get(address),
          "This email already has an account.",
        );
        db.prepare(
          "INSERT INTO users(id,email,name,role,invite,inviteUntil) VALUES(?,?,?,'client',?,?)",
        ).run(key, address, title.parse(body.name), digest(secret), until);
      }
      return { invite: secret };
    }
    case "client": {
      const client = id.parse(body.id);
      const enabled = z.boolean().parse(body.enabled);
      if (!enabled)
        check(
          !db
            .prepare(
              "SELECT 1 FROM memberships WHERE person=? AND ending=0 AND status NOT IN ('completed','expired','cancelled') LIMIT 1",
            )
            .get(client),
          "This customer has a subscription. Stop renewal before disabling the account.",
          409,
        );
      check(
        db
          .prepare("UPDATE users SET name=?,enabled=? WHERE role='client' AND id=?")
          .run(title.parse(body.name), +enabled, client).changes,
        "Client not found.",
      );
      if (!enabled) {
        db.prepare("DELETE FROM sessions WHERE person=?").run(client);
        db.prepare("UPDATE users SET invite=NULL,inviteUntil=0 WHERE id=?").run(client);
      }
      break;
    }
    case "project": {
      const v = projectData.parse(body);
      check(
        !db.prepare("SELECT 1 FROM shoppers WHERE person=?").get(v.client),
        "Send a private invitation and have the buyer activate it before sharing a client project.",
      );
      const current = v.id
        ? db
            .prepare("SELECT * FROM jobs WHERE id=? AND product='' AND client=?")
            .get(v.id, v.client)
        : null;
      check(
        !v.id || (current && current.version === v.version),
        "Refresh to get the latest project before editing.",
        409,
      );
      check(
        db.prepare("SELECT 1 FROM users WHERE role='client' AND id=? AND enabled=1").get(v.client),
        "Choose an active client.",
      );
      if (v.imported)
        check(
          !db.prepare("SELECT id FROM jobs WHERE imported=?").get(v.imported),
          "This local project has already been imported.",
          409,
        );
      if (v.preview) await verifyFile(v.preview, true);
      if (v.delivery) await verifyFile(v.delivery);
      check(
        v.stage !== 4 || current?.finalFile || v.delivery,
        "Attach the final file before marking this project delivered.",
      );
      if (current && v.id) {
        check(v.fee >= paid(db, v.id), "Fee cannot be below the amount already paid.");
        db.prepare(
          "UPDATE jobs SET title=?,stage=?,fee=?,original=?,due=?,notes=?,previewFile=?,finalFile=?,updated=?,version=version+1 WHERE id=?",
        ).run(
          v.title,
          v.stage,
          v.fee,
          v.fee,
          v.due,
          v.notes,
          v.preview ?? current.previewFile,
          v.delivery ?? current.finalFile,
          now,
          v.id,
        );
      } else {
        db.prepare(
          "INSERT INTO jobs(id,client,title,stage,fee,original,due,notes,previewFile,finalFile,imported,created,updated) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)",
        ).run(
          key,
          v.client,
          v.title,
          v.stage,
          v.fee,
          v.fee,
          v.due,
          v.notes,
          v.preview ?? "",
          v.delivery ?? "",
          v.imported ?? null,
          now,
          now,
        );
      }
      break;
    }
    case "resolve": {
      check(
        db
          .prepare("UPDATE revisions SET resolved=? WHERE id=? AND resolved=0")
          .run(now, id.parse(body.id)).changes,
        "Request already resolved.",
      );
      break;
    }
    case "product": {
      if (body.useDraft === true) {
        check(body.kind === "LUTs", "The prepared product is a LUT pack.");
        check(
          !db.prepare("SELECT 1 FROM products WHERE file=?").get(launchFiles.file),
          "This pack has already been published.",
          409,
        );
        body = { ...body, file: launchFiles.file, demo: launchFiles.demo };
      }
      const v = z
        .object({
          name: title,
          kind: z.enum(["Plugin", "Presets", "LUTs"]),
          tool: z.enum(["ae", "pr", "dr", "cc"]),
          price: amount.min(1),
          description: text.min(1),
          file,
        })
        .parse(body);
      const bytes = await verifyFile(v.file);
      db.prepare(
        "INSERT INTO products(id,name,price,tool,kind,description,file,created) VALUES(?,?,?,?,?,?,?,?)",
      ).run(key, v.name, v.price, v.tool, v.kind, v.description, v.file, now);
      publishRelease(db, key, body, undefined, true);
      await saveDetails(db, key, body, bytes);
      break;
    }
    case "release": {
      const path = file.optional().parse(body.file);
      const bytes = path ? await verifyFile(path) : undefined;
      const product = id.parse(body.product);
      publishRelease(db, product, body, path);
      await saveDetails(db, product, body, bytes);
      break;
    }
    case "assignLicence": {
      assignLicence(db, body);
      break;
    }
    case "coupon": {
      const v = z
        .object({ code: discount, expires: day, percent: z.number().int().min(1).max(99) })
        .parse(body);
      check(v.expires >= dayIST(), "Choose a current or future expiry date.");
      check(
        !db.prepare("SELECT 1 FROM coupons WHERE code=?").get(v.code),
        "This coupon code already exists.",
      );
      db.prepare("INSERT INTO coupons(code,percent,expires) VALUES(?,?,?)").run(
        v.code,
        v.percent,
        v.expires,
      );
      break;
    }
    case "toggle": {
      const on = +z.boolean().parse(body.active);
      const result =
        body.kind === "coupon"
          ? db
              .prepare("UPDATE coupons SET active=? WHERE code=?")
              .run(on, discount.parse(body.code))
          : db.prepare("UPDATE products SET active=? WHERE id=?").run(on, id.parse(body.id));
      check(result.changes, "Entry not found.");
      break;
    }
    case "order": {
      const client = id.parse(body.client);
      check(
        db.prepare("SELECT 1 FROM users WHERE role='client' AND id=? AND enabled=1").get(client),
        "Choose an active client.",
      );
      const product = db
        .prepare("SELECT * FROM products WHERE id=? AND active=1")
        .get(id.parse(body.product));
      check(product, "Choose a published product.");
      const coupon = body.coupon ? discount.parse(body.coupon) : "";
      const price = Math.max(
        1,
        Math.round((Number(product.price) * (100 - (coupon ? availableCoupon(db, client, coupon) : 0))) / 100),
      );
      db.prepare(
        "INSERT INTO jobs(id,client,title,stage,fee,original,product,coupon,finalFile,created,updated) VALUES(?,?,?,0,?,?,?,?,?,?,?)",
      ).run(
        key,
        client,
        product.name,
        price,
        product.price,
        product.id,
        coupon,
        product.file,
        now,
        now,
      );
      return { order: key };
    }
    case "payment":
    case "void": {
      const job = id.parse(body.job);
      const entry = db.prepare("SELECT * FROM jobs WHERE id=?").get(job);
      check(entry, "Project not found.");
      if (body.action === "void") {
        check(
          !db.prepare("SELECT 1 FROM pay_lines WHERE receipt=?").get(id.parse(body.id)),
          "Manage gateway refunds in Razorpay.",
          409,
        );
        check(
          db
            .prepare("UPDATE payments SET voided=? WHERE job=? AND id=? AND voided=0")
            .run(now, job, id.parse(body.id)).changes,
          "Already reversed.",
        );
      } else {
        const v = z
          .object({
            id,
            amount: amount.min(1),
            day,
            method: z.enum(["UPI", "Cash", "Bank", "Card", "Other"]),
            reference: text.max(120),
          })
          .parse(body);
        check(v.day <= dayIST(), "Payment date cannot be in the future.");
        check(
          !db.prepare("SELECT 1 FROM payments WHERE id=?").get(v.id),
          "This payment is already recorded.",
        );
        check(
          v.amount + paid(db, job) <= Number(entry.fee),
          "Payment exceeds the outstanding balance.",
        );
        db.prepare(
          "INSERT INTO payments(id,job,amount,day,method,reference,created) VALUES(?,?,?,?,?,?,?)",
        ).run(v.id, job, v.amount, v.day, v.method, v.reference, now);
      }
      const stage = entry.product ? (paid(db, job) >= Number(entry.fee) ? 4 : 0) : entry.stage;
      db.prepare("UPDATE jobs SET stage=?,updated=?,version=version+1 WHERE id=?").run(
        stage,
        now,
        job,
      );
      if (entry.product && stage === 4) issueAutomaticKey(db, job);
      break;
    }
    default:
      throw new StudioError("Unknown action.");
  }
  return {};
}
function paid(db: DB, job: string) {
  return Number(
    db
      .prepare("SELECT COALESCE(SUM(amount),0) AS total FROM payments WHERE job=? AND voided=0")
      .get(job)?.total,
  );
}

export async function studio(req: Request) {
  try {
    const url = new URL(req.url);
    const post = req.method === "POST";
    if (!post && req.method !== "GET") return json({ error: "Method not supported." }, 405);
    if (post) sameOrigin(req, "x-rk-studio");
    const body = post ? parseFields(await readBytes(req, 23999)) : {};
    if (post && typeof body.action !== "string") throw new StudioError("Invalid action.");
    if (body.action === "register" || body.action === "login")
      allowFields(body, ["email", "password", "name", "programme", "code"]);
    if (body.action === "googleStart" || body.action === "googleLogin")
      allowFields(body, ["purpose", "credential", "challenge"]);
    if (body.action === "gateway") allowFields(body, ["enabled", "password", "key", "secret", "webhook"]);
    if (body.action === "order") allowFields(body, ["client", "product", "coupon"]);
    if (body.action === "startPass") allowFields(body, ["plan", "amount", "cycles"]);
    if (body.action === "libraryDownload") allowFields(body, ["job", "release"]);
    if (body.action === "licence") allowFields(body, ["job"]);
    if (post && (body.action === "googleStart" || body.action === "googleLogin"))
      return await googleAuth(req,body);
    if (
      !post &&
      !url.searchParams.has("catalog") &&
      !url.searchParams.has("demo") &&
      !req.headers.get("cookie")?.includes("rk_sid=")
    ) {
      if (url.searchParams.has("job") || url.searchParams.has("draft"))
        throw new StudioError("Please sign in to open this file.", 401);
      return json({ workspace: null });
    }
    return await database(async (db) => {
      if (!post && url.searchParams.has("demo")) {
        const row = db
          .prepare(
            `SELECT d.demo FROM product_details d JOIN products p ON p.id=d.product ${sellerJoins} WHERE p.id=? AND ${publicProduct}`,
          )
          .get(id.parse(url.searchParams.get("demo")));
        check(row?.demo, "Demo unavailable.", 404);
        return new Response(null, {
          status: 302,
          headers: { ...base, Location: await signedFile(row.demo, true, true) },
        });
      }
      if (!post && url.searchParams.has("catalog")) {
        let wishlist: string[] | undefined;
        if (req.headers.has("cookie")) {
          try {
            wishlist = savedItems(db, authorize(db, req));
          } catch (err) {
            if (!(err instanceof StudioError && err.status === 401)) throw err;
          }
        }
        const paymentsOnline = gateway(db).enabled;
        const sellerCheckoutEnabled = paymentsOnline && process.env.PRESTORE_SELLER_CHECKOUT_ENABLED === "true" &&
          process.env.PRESTORE_PAYOUT_PROVIDER_APPROVED === "true";
        return json({
          paymentsOnline,
          sellerCheckoutEnabled,
          products: listings(db, sellerCheckoutEnabled),
          offers: offers(db),
          wishlist,
        });
      }
      if (!post && url.searchParams.has("draft")) {
        if (authorize(db, req).role !== "admin") return forbid();
        const part = url.searchParams.get("draft");
        if (part === "status") {
          if (
            !process.env.RK_COLOR_STUDIO_V1 ||
            db.prepare("SELECT 1 FROM products WHERE file=?").get(launchFiles.file)
          )
            return json({ ready: false });
          const [zip, clip] = await Promise.all([head(launchFiles.file), head(launchFiles.demo)]);
          return json({
            ready:
              zip.pathname === launchFiles.file &&
              zip.size > 0 &&
              clip.pathname === launchFiles.demo &&
              clip.size > 0,
          });
        }
        check(part === "demo" || part === "file", "Unknown preview.", 404);
        const location = await signedFile(launchFiles[part], part === "demo", part === "demo");
        return new Response(null, { status: 302, headers: { ...base, Location: location } });
      }
      if (body.action === "login" || body.action === "register") {
        if (body.action === "register") {
          check(
            (gateway(db).enabled && db.prepare("SELECT 1 FROM products WHERE active=1").get()) ||
              (body.programme === "affiliate" && affiliateSettings(db).enabled) ||
              body.programme === "seller" || body.programme === "app",
            "Store checkout is not available.",
            403,
          );
          check(
            !db
              .prepare("SELECT 1 FROM sessions WHERE token=? AND expires>?")
              .get(session(req), Date.now()),
            "Sign out before creating another account.",
            409,
          );
        }
        const auth = await authenticate(db, req, body, body.action === "register");
        if (!auth) return json({ error: "Check your email, password and activation code." }, 401);
        const user = db
          .prepare("SELECT id,email,name,role FROM users WHERE id=?")
          .get(auth.id) as User;
        return json({ workspace: state(db, user) }, 200, cookie(req, auth.token));
      }
      if (body.action === "logout") {
        db.prepare("DELETE FROM sessions WHERE token=?").run(session(req));
        return json({ workspace: null }, 200, cookie(req));
      }
      if (body.action === "referralLink") return json({ referral: referralLink(db, body.code) });
      if (body.action === "discount") return json({ percent: percent(db, body.code) });
      const user = authorize(db, req);
      if (!post && url.searchParams.has("job")) return download(db, user, url);
      let extra = {};
      if (post) {
        if (body.action === "memberDownload") {
          const item = passDownload(db, user, body);
          return json({ downloadUrl: await signedFile(item.file, false, false, item.through) });
        }
        if (
          [
            "configurePass",
            "closePass",
            "startPass",
            "cancelPass",
            "confirmPass",
            "refreshPass",
          ].includes(String(body.action))
        ) {
          const result = await passAction(db, user, body);
          return json({ ...result, workspace: state(db, user) });
        }
        if (
          ["applyAffiliate", "affiliateSettings", "affiliateStatus", "settleReferral"].includes(
            String(body.action),
          )
        ) {
          partnerAction(db, user, body);
          return json({ workspace: state(db, user) });
        }
        if (body.action === "wishlist") return json(updateWishlist(db, user, body));
        if (body.action === "gateway") {
          if (user.role !== "admin") return forbid();
          const auth = await authenticate(db, req, { email: user.email, password: body.password });
          if (!auth || auth.id !== user.id)
            return json({ error: "Check your admin password." }, 403);
          await configure(db, body);
          return json({ workspace: state(db, user) }, 200, cookie(req, auth.token));
        }
        if (body.action === "libraryDownload") {
          const path = requestDownload(db, user, body);
          return json({ downloadUrl: await signedFile(path) });
        }
        if (body.action === "licence") return json({ licence: revealLicence(db, user, body.job) });
        if (body.action === "checkout") return json(await startPayment(db, user, body));
        if (body.action === "confirm" || body.action === "checkPayment")
          return json(await checkPayment(db, user, body));
        if (body.action === "revision") {
          if (user.role !== "client") return forbid();
          const job = owned(db, user, body.job);
          check(!job.product && job.stage !== 4, "This project is closed.");
          const message = text.min(1).parse(body.message);
          const now = Date.now();
          db.prepare("INSERT INTO revisions(id,job,message,created) VALUES(?,?,?,?)").run(
            randomUUID(),
            job.id,
            message,
            now,
          );
          db.prepare("UPDATE jobs SET stage=3,updated=?,version=version+1 WHERE id=?").run(
            now,
            job.id,
          );
        } else {
          if (user.role !== "admin") return forbid();
          extra = await manage(db, body);
          if (body.action === "upload") return json(extra);
        }
      }
      const workspace = state(db, user);
      if (!post && user.role === "client" && googleOptions(req).googleEnabled) {
        const status = googleStatus(db,user.id);
        if (status) return json({ workspace: {...workspace, googleLinked:status.linked}, ...extra });
      }
      return json({ workspace, ...extra });
    }, !post || body.action === "login" || body.action === "register" ? 8 : 0);
  } catch (e) {
    if (e instanceof StudioError) return json({ error: e.message }, e.status);
    if (e instanceof z.ZodError || e instanceof SyntaxError)
      return json({ error: "Check the form fields and try again." }, 400);
    console.error("Studio request failed", e instanceof Error ? e.name : "Error");
    return json({ error: "Cloud save unavailable. Refresh to check the latest data." }, 503);
  }
}
