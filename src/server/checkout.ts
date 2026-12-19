import { allowFields, readBytes } from "./request-safety.ts";
import { attribute } from "./affiliates.ts";
import { membershipEvent, passRefund } from "./memberships.ts";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { database, StudioError, type DB } from "./studio-db.ts";
import type { User } from "./studio-auth.ts";
import { credentials, provider, signature, type Credentials } from "./gateway.ts";
import { issueAutomaticKey } from "./library.ts";
import { currentCommission, recordSellerSale, reverseSellerSale, sellerCanAcceptPayments } from "./marketplace.ts";
import { dayIST } from "../lib/studio.ts";

const id = z.string().uuid();
const oid = z.string().regex(/^order_[a-zA-Z0-9]{4,64}$/);
const pid = z.string().regex(/^pay_[a-zA-Z0-9]{4,64}$/);
type Line = {
  fee: number;
  title: string;
  job: string;
  product: string;
  original: number;
  coupon: string;
  file: string;
  seller?: string;
  sellerRate?: number;
};
type Order = {
  id: string;
  client: string;
  provider: string;
  amount: number;
  summary: string;
  lines: string;
  state: string;
  payment: string | null;
  created: number;
};
const pending = "('pending','authorized','review')";
function check(v: unknown, reason: string, status = 400): asserts v {
  if (!v) throw new StudioError(reason, status);
}
function currentJob(db: DB, job: string, client: string) {
  return db
    .prepare(
      "SELECT j.id,j.product,j.title,j.fee-COALESCE((SELECT SUM(amount) FROM payments WHERE job=j.id AND voided=0),0) AS due FROM jobs j WHERE j.id=? AND j.client=?",
    )
    .get(job, client);
}
export function outstanding(db: DB, user: User) {
  return db
    .prepare(
      "SELECT id,client,summary,amount,created,state,json_extract(lines,'$[0].product')!='' AS digital FROM pay_orders WHERE state IN ('pending','authorized','review')" +
        (user.role === "admin" ? "" : " AND client=?") +
        " ORDER BY created DESC",
    )
    .all(...(user.role === "admin" ? [] : [user.id]));
}
export function couponPercent(db: DB, input: unknown) {
  const coupon = db
    .prepare("SELECT percent FROM coupons WHERE code=? AND active=1 AND expires>=?")
    .get(couponCode.parse(input), dayIST());
  check(coupon, "Coupon is invalid or expired.");
  return Number(coupon.percent);
}
export const couponCode = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z0-9_-]{3,24}$/);

// One discounted order per client and code. The full cart is one redemption.
// Job rows and all its receipt lines commit in the same snapshot. Keep the
// redemption after a refund. No new table or import of customer data is needed.
function usedCoupon(db: DB, client: string, coupon: string) {
  return !!db.prepare("SELECT 1 FROM jobs WHERE client=? AND coupon=? LIMIT 1").get(client, coupon);
}

export function availableCoupon(db: DB, client: string, coupon: string) {
  coupon = couponCode.parse(coupon);
  const rate = couponPercent(db, coupon);
  check(Number.isInteger(rate) && rate > 0 && rate < 100, "Invalid coupon.");
  check(!usedCoupon(db, client, coupon), "You already used this coupon.", 409);
  return rate;
}

function quote(db: DB, user: User, input: Record<string, unknown>) {
  if (input.job) {
    check(!input.products && !input.coupon && !input.referral, "Select one payment type.");
    const job = currentJob(db, id.parse(input.job), user.id);
    check(job, "Project or order unavailable.", 404);
    check(Number(job.due) > 0, "This bill is already paid.", 409);
    return [
      {
        job: String(job.id),
        fee: Number(job.due),
        title: String(job.title),
        product: String(job.product),
        original: 0,
        coupon: "",
        file: "",
      },
    ];
  }
  const list = z.array(id).nonempty().max(30).parse(input.products);
  check(new Set(list).size === list.length, "Remove duplicate products.");
  const coupon = input.coupon ? couponCode.parse(input.coupon) : "";
  const rate = coupon ? availableCoupon(db, user.id, coupon) : 0;
  return [...list].sort().map((product) => {
    const item = db.prepare("SELECT * FROM products WHERE id=? AND active=1").get(product);
    const seller = db.prepare("SELECT sp.seller FROM seller_products sp JOIN sellers s ON s.person=sp.seller WHERE sp.product=? AND sp.status='approved' AND s.status='approved'").get(product); 
    const isSellerListing = !!db.prepare("SELECT 1 FROM seller_products WHERE product=?").get(product);
    check(!isSellerListing || seller, "Seller listing is not approved. Refresh your cart.", 409);
    check(!isSellerListing || sellerCanAcceptPayments(db,String(seller?.seller)), "Seller verification is required for checkout.",409);
    check(!isSellerListing || (process.env.PRESTORE_SELLER_CHECKOUT_ENABLED === "true" && process.env.PRESTORE_PAYOUT_PROVIDER_APPROVED === "true"),
      "Seller checkout is not available yet. Please try again after seller payments launch.", 409);
    check(!seller || seller.seller !== user.id, "You cannot purchase your own seller product.", 403);
    check(item, "A selected product is unavailable. Refresh your cart.", 409);
    check(Number.isSafeInteger(item.price) && Number(item.price) > 0, "Invalid product price.", 409);
    const existing = db
      .prepare("SELECT stage FROM jobs WHERE client=? AND product=? ORDER BY stage DESC LIMIT 1")
      .get(user.id, product);
    check(
      !existing,
      existing?.stage === 4
        ? "Already purchased. Open My Library to download " + item.name + "."
        : "An order already exists for " + item.name + ". Open Projects to pay.",
      409,
    );
    return {
      job: "",
      product,
      original: Number(item.price),
      fee: Math.max(1, Math.round((Number(item.price) * (100 - rate)) / 100)),
      title: String(item.name),
      file: String(item.file),
      ...(seller ? { seller: String(seller.seller), sellerRate: currentCommission(db) } : {}),
      coupon,
    };
  });
}

export async function startPayment(db: DB, user: User, input: Record<string, unknown>) {
  check(user.role === "client", "Use a customer account to pay.", 403);
  allowFields(input, ["job", "products", "amount", "coupon", "referral"]);
  const keys = credentials(db);
  const lines = quote(db, user, input);
  const amount = lines.reduce((n, l) => n + l.fee, 0);
  check(
    input.amount === amount && Number.isSafeInteger(amount * 100) && amount >= 1,
    "Price or balance changed. Refresh before paying.",
    409,
  );
  const now = Date.now(),
    json = JSON.stringify(lines);
  const open = db
    .prepare(
      "SELECT * FROM pay_orders WHERE client=? AND state IN " + pending + " ORDER BY created DESC",
    )
    .all(user.id) as unknown as Order[];
  function reply(order: Order) {
    return {
      checkout: {
        id: order.id,
        order: order.provider,
        amount: order.amount * 100,
        key: keys.key,
        name: user.name,
        email: user.email,
        description: order.summary,
      },
    };
  }
  for (const order of open) {
    const previous = JSON.parse(order.lines) as Line[];
    const intersects = previous.some((l) =>
      lines.some((v) => (l.job && l.job === v.job) || (l.product && l.product === v.product)),
    );
    const sharesCoupon = lines[0].coupon && previous.some(l => l.coupon === lines[0].coupon);
    if (!intersects) {
      check(!sharesCoupon || (order.state === "pending" && order.created < now - 15 * 60000),
        "This coupon is in another checkout. Check its payment status first.", 409);
      continue;
    }
    if (order.state === "review")
      return { status: "review", id: order.id, previous: order.lines !== json };
    // Never issue a second charge while a previous attempt is captured or awaiting capture.
    const status = await reconcile(db, keys, order);
    if (status !== "pending") return { status, id: order.id, previous: order.lines !== json };
    if (order.lines === json) return reply(order);
    check(
      order.created < now - 15 * 60000,
      "A recent checkout includes this item. Check its status in Projects or wait 15 minutes.",
      409,
    );
  }
  check(
    open.filter((o) => o.created > now - 3600000).length < 12,
    "Too many checkouts. Try again later.",
    429,
  );
  const local = randomUUID();
  const summary =
    lines.length === 1
      ? lines[0].title
      : lines.length +
        " products · " +
        lines
          .map((l) => l.title)
          .join(", ")
          .slice(0, 82);
  const response = await provider(keys, "orders", {
    amount: amount * 100,
    currency: "INR",
    receipt: local,
    partial_payment: false,
  });
  const result = await response.json();
  check(
    oid.safeParse(result?.id).success &&
      result?.currency === "INR" &&
      result?.amount === amount * 100 &&
      result.receipt === local &&
      result.status === "created",
    "Could not validate the payment order.",
    502,
  );
  db.prepare(
    "INSERT INTO pay_orders(id,client,provider,summary,amount,lines,created,updated) VALUES(?,?,?,?,?,?,?,?)",
  ).run(local, user.id, result.id, summary, amount, json, now, now);
  if (!input.job && lines.every((line) => line.product))
    attribute(db, user, local, amount, input.referral);
  return reply({
    id: local,
    client: user.id,
    provider: result.id,
    amount,
    summary,
    lines: json,
    created: now,
    state: "pending",
    payment: null,
  });
}

function mark(db: DB, o: Order, state: string, payment: string | null) {
  if (o.state !== state || o.payment !== payment)
    db.prepare("UPDATE pay_orders SET state=?,payment=?,updated=? WHERE id=?").run(
      state,
      payment,
      Date.now(),
      o.id,
    );
  return state;
}
function refund(db: DB, o: Order) {
  const now = Date.now();
  const rows = db
    .prepare(
      "SELECT p.job,p.id FROM payments p JOIN pay_lines l ON l.receipt=p.id WHERE l.checkout=? AND p.voided=0",
    )
    .all(o.id);
  for (const p of rows) {
    db.prepare("UPDATE payments SET voided=? WHERE id=?").run(now, p.id);
    reverseSellerSale(db, String(p.id));
    db.prepare(
      "UPDATE jobs SET stage=CASE WHEN product!='' THEN 0 ELSE stage END,updated=?,version=version+1 WHERE id=?",
    ).run(now, p.job);
  }
}

function credit(db: DB, o: Order, payment: string, when: number) {
  const lines = JSON.parse(o.lines) as Line[];
  const now = Date.now();
  check(
    lines.length && lines.reduce((n, l) => n + l.fee, 0) === o.amount,
    "Invalid order details.",
    409,
  );
  // Two captures may arrive out of order. Never grant the second discounted
  // purchase automatically. Retain its payment ID for manual reconciliation.
  if (lines.some(l => l.coupon && usedCoupon(db, o.client, l.coupon)))
    return mark(db, o, "review", payment);
  // A simultaneous manual payment or a changed bill must not double-credit a client.
  for (const line of lines) {
    if (line.job) {
      if (currentJob(db, line.job, o.client)?.due !== line.fee)
        return mark(db, o, "review", payment);
    } else if (
      db.prepare("SELECT 1 FROM jobs WHERE client=? AND product=?").get(o.client, line.product)
    )
      return mark(db, o, "review", payment);
  }
  for (const l of lines) {
    if (!l.seller) continue;
    const approved = db.prepare(
      "SELECT sp.seller FROM seller_products sp JOIN sellers s ON s.person=sp.seller " +
      "WHERE sp.product=? AND sp.status='approved' AND s.status='approved'"
    ).get(l.product);
    if (!approved || approved.seller !== l.seller || !sellerCanAcceptPayments(db, l.seller))
      return mark(db, o, "review", payment);
  }
  // The mark and receipt rows are still private to this transaction. Licence
  // checks can now require the verified provider reference before issuing.
  mark(db, o, "paid", payment);
  for (const l of lines) {
    const receipt = randomUUID(),
      job = l.job || randomUUID();
    if (!l.job)
      db.prepare(
        "INSERT INTO jobs(id,client,title,stage,fee,original,product,coupon,finalFile,created,updated) VALUES(?,?,?,4,?,?,?,?,?,?,?)",
      ).run(job, o.client, l.title, l.fee, l.original, l.product, l.coupon, l.file, now, now);
    else
      db.prepare(
        "UPDATE jobs SET stage=CASE WHEN product!='' THEN 4 ELSE stage END,updated=?,version=version+1 WHERE id=?",
      ).run(now, job);
    db.prepare(
      "INSERT INTO payments(id,job,amount,day,method,reference,created) VALUES(?,?,?,?,'Razorpay',?,?)",
    ).run(receipt, job, l.fee, dayIST(when), payment, now);
    db.prepare("INSERT INTO pay_lines(receipt,checkout) VALUES(?,?)").run(receipt, o.id);
    if (l.product && l.seller && l.sellerRate) recordSellerSale(db, receipt, l.product, l.seller, l.fee, l.sellerRate);
    if (l.product) issueAutomaticKey(db, job);
  }
  return "paid";
}

async function reconcile(db: DB, keys: Credentials, o: Order, paymentId?: string) {
  if (o.state === "refunded") return o.state;
  if (o.payment && paymentId && o.payment !== paymentId)
    throw new StudioError("Payment does not match this order.", 409);
  let p;
  if (paymentId || o.payment) {
    const ref = pid.parse(paymentId || o.payment);
    p = await (await provider(keys, "payments/" + ref)).json();
    check(p?.id === ref, "Payment ID mismatch.", 409);
  } else {
    const list = await (
      await provider(keys, "orders/" + oid.parse(o.provider) + "/payments")
    ).json();
    check(Array.isArray(list?.items), "Cannot check the order yet.", 502);
    const entries = list.items as Record<string, unknown>[];
    p =
      entries.find((i) => i.status === "captured" || i.status === "refunded") ??
      entries.find((i) => i.status === "authorized");
    if (!p) return o.state;
  }
  check(
    pid.safeParse(p.id).success &&
      p.order_id === o.provider &&
      p.currency === "INR" &&
      p.amount === o.amount * 100,
    "The payment details do not match this order.",
    409,
  );
  if (p.status === "refunded" && p.amount_refunded === p.amount) {
    refund(db, o);
    return mark(db, o, "refunded", p.id);
  }
  if (p.status === "authorized")
    return o.state === "pending" ? mark(db, o, "authorized", null) : o.state;
  if (p.status !== "captured" || p.captured !== true) return o.state;
  if (p.amount_refunded !== 0) return mark(db, o, "review", p.id);
  if (o.state === "paid" || o.state === "review") return o.state;
  check(
    Number.isSafeInteger(p.created_at) && p.created_at > 0,
    "Cannot confirm the payment date.",
    502,
  );
  return credit(db, o, p.id, p.created_at * 1000);
}

export async function checkPayment(db: DB, user: User, input: Record<string, unknown>) {
  allowFields(input, input.action === "confirm"
    ? ["id", "razorpay_order_id", "razorpay_payment_id", "razorpay_signature"] : ["id"]);
  const o = db.prepare("SELECT * FROM pay_orders WHERE id=?").get(id.parse(input.id)) as unknown as
    Order | undefined;
  check(o && (user.role === "admin" || user.id === o.client), "Order not found.", 404);
  const keys = credentials(db, true);
  let ref: string | undefined;
  if (input.action === "confirm") {
    ref = pid.parse(input.razorpay_payment_id);
    check(
      input.razorpay_order_id === o.provider &&
        signature(keys.secret, o.provider + "|" + ref, input.razorpay_signature),
      "Payment signature could not be verified.",
      403,
    );
  }
  return { id: o.id, status: await reconcile(db, keys, o, ref) };
}

export async function receiveWebhook(req: Request) {
  const ack = (status: number) =>
    new Response(null, { status, headers: { "Cache-Control": "no-store" } });
  try {
    const header = req.headers.get("x-razorpay-signature");
    if (!header || !/^[a-f0-9]{64}$/i.test(header)) return ack(403);
    const raw = await readBytes(req, 262144);
    return await database(async (db) => {
      const keys = credentials(db, true);
      if (!signature(keys.webhook, raw, header)) return ack(403);
      const event = JSON.parse(raw.toString("utf8"));
      if (typeof event.event === "string" && event.event.startsWith("subscription.")) {
        await membershipEvent(
          db,
          keys,
          event.event,
          event.payload?.subscription?.entity?.id,
          event.payload?.payment?.entity?.id,
        );
        return ack(204);
      }
      if (!["order.paid", "payment.captured", "refund.processed"].includes(event.event))
        return ack(204);
      const refundEvent = event.event === "refund.processed";
      const pay = event.payload?.payment?.entity;
      const ref = pid.parse(refundEvent ? event.payload?.refund?.entity?.payment_id : pay?.id);
      if (refundEvent && (await passRefund(db, keys, ref))) return ack(204);
      const lookup = refundEvent ? "payment" : "provider";
      let order = db
        .prepare("SELECT * FROM pay_orders WHERE " + lookup + "=?")
        .get(refundEvent ? ref : oid.parse(pay.order_id)) as unknown as Order | undefined;
      if (!order && refundEvent) {
        const p = await (await provider(keys, "payments/" + ref)).json();
        if (p?.id === ref && oid.safeParse(p.order_id).success)
          order = db
            .prepare("SELECT * FROM pay_orders WHERE provider=?")
            .get(p.order_id) as unknown as Order | undefined;
      }
      if (!order) return ack(204);
      if (!refundEvent && order.payment === ref && order.state === "paid") return ack(204);
      const result = await reconcile(db, keys, order, ref);
      // Let Razorpay retry after a race with capture, a refund or another database writer.
      if (["pending", "authorized"].includes(result) || (refundEvent && result === "paid"))
        throw new StudioError("Retry later.", 503);
      return ack(204);
    });
  } catch (e) {
    if (e instanceof StudioError && [400, 413, 415].includes(e.status)) return ack(e.status);
    return ack(e instanceof z.ZodError || e instanceof SyntaxError ? 400 : 503);
  }
}
