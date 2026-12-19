import { z } from "zod";
import { credentials, gateway, provider, signature, type Credentials } from "./gateway.ts";
import { StudioError, type DB } from "./studio-db.ts";
import type { User } from "./studio-auth.ts";
import { ended, type Pass } from "../lib/programmes.ts";

const subId = z.string().regex(/^sub_[A-Za-z0-9]{4,64}$/);
const planId = z.string().regex(/^plan_[A-Za-z0-9]{4,64}$/);
const paymentId = z.string().regex(/^pay_[A-Za-z0-9]{4,64}$/);
const invoiceId = z.string().regex(/^inv_[A-Za-z0-9]{4,64}$/);
const second = z.number().int().positive();
type Subscription = {
  id: string;
  person: string;
  plan: string;
  status: string;
  ending: number;
  created: number;
  checked: number;
};
function check(ok: unknown, message: string, status = 400): asserts ok {
  if (!ok) throw new StudioError(message, status);
}
function loadPass(db: DB, id?: string, details = false): Pass | null {
  const plan = id
    ? db.prepare("SELECT * FROM pass_plans WHERE id=?").get(id)
    : db.prepare("SELECT * FROM pass_plans WHERE active=1").get();
  if (!plan) return null;
  const g = gateway(db);
  const items = db
    .prepare(
      `SELECT p.id,p.name,p.active,p.tool,COALESCE(s.licensing,'none') licensing,
 COALESCE(s.guide,'') guide,COALESCE((SELECT version FROM product_releases WHERE product=p.id ORDER BY id DESC LIMIT 1),'1.0') version
 FROM products p LEFT JOIN library_settings s ON s.product=p.id WHERE p.id IN (SELECT value FROM json_each(?)) ORDER BY p.name`,
    )
    .all(plan.products);
  const open = !!(
    g.enabled &&
    g.webhook &&
    plan.active &&
    items.length &&
    items.every((p) => p.active && p.licensing === "none")
  );
  return {
    id: String(plan.id),
    price: Number(plan.price),
    cycles: Number(plan.cycles),
    open,
    products: items.map((p) => ({
      id: String(p.id),
      name: String(p.name),
      tool: String(p.tool),
      ...(details ? { guide: String(p.guide), version: String(p.version) } : {}),
    })),
  };
}
export function offeredPass(db: DB) {
  return loadPass(db);
}
function paidThrough(db: DB, sub: string) {
  const now = Date.now();
  return Number(
    db
      .prepare(
        "SELECT MAX(ends) t FROM member_payments WHERE membership=? AND starts<=? AND ends>? AND refunded=0",
      )
      .get(sub, now, now)?.t || 0,
  );
}
function lookup(db: DB, id: unknown, user?: User) {
  const row = db.prepare("SELECT * FROM memberships WHERE id=?").get(subId.parse(id)) as unknown as
    Subscription | undefined;
  check(
    row && (!user || user.role === "admin" || user.id === row.person),
    "Subscription unavailable.",
    404,
  );
  return row;
}
export function memberships(db: DB, user: User) {
  const admin = user.role === "admin";
  const rows = db
    .prepare(
      "SELECT m.*,u.name FROM memberships m JOIN users u ON u.id=m.person" +
        (admin ? "" : " WHERE m.person=?") +
        " ORDER BY m.created DESC",
    )
    .all(...(admin ? [] : [user.id]));
  const history = db.prepare(
    "SELECT invoice,paid,amount,ends,refunded FROM member_payments WHERE membership=? ORDER BY paid DESC",
  );
  return rows.map((row) => {
    const through = paidThrough(db, String(row.id));
    return {
      id: row.id,
      person: row.person,
      name: row.name,
      status: row.status,
      ending: !!row.ending,
      through,
      plan: loadPass(db, String(row.plan), through > 0 && !admin),
      payments: history.all(row.id),
    };
  });
}
export function passDownload(db: DB, user: User, body: Record<string, unknown>) {
  check(user.role === "client", "Buyer access required.", 403);
  const m = lookup(db, body.subscription, user);
  const through = paidThrough(db, m.id);
  check(through > Date.now() + 1000, "Your membership has no active paid period.", 403);
  const product = z.string().uuid().parse(body.product);
  const result = db
    .prepare(
      "SELECT p.file FROM products p JOIN pass_plans a ON a.id=? WHERE p.id=? AND p.id IN (SELECT value FROM json_each(a.products))",
    )
    .get(m.plan, product);
  check(result, "This product isn't part of the pass.", 404);
  return { file: result.file, through };
}
async function configurePass(db: DB, user: User, input: Record<string, unknown>) {
  check(user.role === "admin", "Owner access required.", 403);
  const current = offeredPass(db);
  check(
    (input.previous ?? null) === (current?.id ?? null),
    "Plan changed. Refresh before editing.",
    409,
  );
  if (input.action === "closePass") {
    db.prepare("UPDATE pass_plans SET active=0 WHERE active=1").run();
    return;
  }
  const { price, cycles, products } = z
    .object({
      price: z.number().int().positive().max(100000),
      cycles: z.number().int().min(2).max(100),
      products: z.array(z.string().uuid()).min(1).max(50),
    })
    .parse(input);
  check(new Set(products).size === products.length, "Select unique products.");
  const valid = db.prepare(
    "SELECT 1 FROM products p LEFT JOIN library_settings l ON l.product=p.id WHERE p.id=? AND p.active=1 AND COALESCE(l.licensing,'none')='none'",
  );
  check(
    products.every((k) => valid.get(k)),
    "Choose published products that don't require a separate licence.",
  );
  check(gateway(db).webhook, "Configure Razorpay webhook verification before enabling renewals.");
  const plan = await (
    await provider(credentials(db), "plans", {
      period: "monthly",
      interval: 1,
      item: { name: "RK Studio Pass", amount: price * 100, currency: "INR" },
    })
  ).json();
  check(
    planId.safeParse(plan?.id).success &&
      plan.period === "monthly" &&
      plan.interval === 1 &&
      plan.item?.amount === price * 100 &&
      plan.item?.currency === "INR",
    "Razorpay plan verification failed.",
    502,
  );
  db.prepare("UPDATE pass_plans SET active=0 WHERE active=1").run();
  db.prepare(
    "INSERT INTO pass_plans(id,price,cycles,products,active,created) VALUES(?,?,?,?,1,?)",
  ).run(plan.id, price, cycles, JSON.stringify(products), Date.now());
}

async function start(db: DB, user: User, body: Record<string, unknown>) {
  check(user.role === "client", "Sign in with a buyer account.", 403);
  const pass = offeredPass(db);
  check(
    pass?.open &&
      body.plan === pass.id &&
      body.amount === pass.price &&
      body.cycles === pass.cycles,
    "Plan unavailable or changed. Refresh before subscribing.",
    409,
  );
  const keys = credentials(db);
  const rows = db
    .prepare("SELECT * FROM memberships WHERE person=? ORDER BY created DESC")
    .all(user.id) as unknown as Subscription[];
  const existing = rows.find((row) => !ended(row.status) || paidThrough(db, row.id) > 0);
  if (existing)
    check(
      existing.status === "created" && existing.plan === pass.id && !paidThrough(db, existing.id),
      "You already have a subscription. Refresh its status first.",
      409,
    );
  let id = existing?.id;
  if (!id) {
    const now = Date.now();
    check(
      rows.filter((row) => row.created > now - 3600000).length < 5,
      "Too many attempts. Try again later.",
      429,
    );
    const sub = await (
      await provider(keys, "subscriptions", {
        plan_id: pass.id,
        quantity: 1,
        total_count: pass.cycles,
        customer_notify: true,
        expire_by: Math.floor(now / 1000) + 86400,
      })
    ).json();
    check(
      subId.safeParse(sub?.id).success &&
        sub.status === "created" &&
        sub.plan_id === pass.id &&
        sub.total_count === pass.cycles,
      "Razorpay could not confirm this subscription.",
      502,
    );
    id = String(sub.id);
    db.prepare(
      "INSERT INTO memberships(id,person,plan,status,created,checked) VALUES(?,?,?,'created',?,?)",
    ).run(id, user.id, pass.id, now, now);
  }
  return {
    mandate: {
      key: keys.key,
      subscription: id,
      amount: pass.price * 100,
      cycles: pass.cycles,
      email: user.email,
      name: user.name,
    },
  };
}

// Association with a paid invoice is required. A mandate alone never grants a file.
async function verifyInvoice(
  db: DB,
  keys: Credentials,
  m: Subscription,
  price: number,
  input: unknown,
) {
  const i = z
    .object({
      id: invoiceId,
      subscription_id: subId,
      payment_id: paymentId,
      status: z.literal("paid"),
      amount_paid: second,
      currency: z.literal("INR"),
      billing_start: second,
      billing_end: second,
    })
    .parse(input);
  check(
    i.subscription_id === m.id && i.billing_end > i.billing_start && i.amount_paid === price * 100,
    "Invoice or subscription mismatch.",
    409,
  );
  const p = await (await provider(keys, "payments/" + i.payment_id)).json();
  check(
    p.id === i.payment_id &&
      p.invoice_id === i.id &&
      p.amount === i.amount_paid &&
      p.currency === "INR" &&
      Number.isSafeInteger(p.amount_refunded) &&
      p.amount_refunded >= 0 &&
      p.amount_refunded <= p.amount,
    "Payment did not match the invoice.",
    409,
  );
  if (p.status !== "refunded" && (p.status !== "captured" || p.captured !== true)) return false;
  const refund = p.status === "refunded" ? p.amount : p.amount_refunded;
  const row = db
    .prepare("SELECT membership,invoice FROM member_payments WHERE payment=?")
    .get(i.payment_id);
  if (row) {
    check(row.membership === m.id && row.invoice === i.id, "Payment already assigned.", 409);
    db.prepare("UPDATE member_payments SET refunded=MAX(refunded,?) WHERE payment=?").run(
      refund,
      i.payment_id,
    );
  } else {
    db.prepare(
      "INSERT INTO member_payments(payment,invoice,membership,starts,ends,amount,paid,refunded) VALUES(?,?,?,?,?,?,?,?)",
    ).run(
      i.payment_id,
      i.id,
      m.id,
      i.billing_start * 1000,
      i.billing_end * 1000,
      price,
      second.parse(p.created_at) * 1000,
      refund,
    );
  }
  return true;
}
async function refresh(db: DB, keys: Credentials, m: Subscription, ref?: string) {
  const plan = loadPass(db, m.plan)!;
  const current = await (await provider(keys, "subscriptions/" + m.id)).json();
  check(
    current?.id === m.id &&
      current.plan_id === m.plan &&
      current.total_count === plan.cycles &&
      current.quantity === 1,
    "Subscription mismatch.",
    409,
  );
  const status = z
    .enum([
      "created",
      "authenticated",
      "active",
      "pending",
      "halted",
      "cancelled",
      "completed",
      "expired",
      "paused",
    ])
    .parse(current.status);
  const rows = await (
    await provider(keys, "invoices?subscription_id=" + m.id + "&count=100")
  ).json();
  check(Array.isArray(rows?.items), "Can't verify subscription invoices.", 502);
  const invoices = rows.items
    .filter(
      (v: { status: string; subscription_id: string }) =>
        v.status === "paid" && v.subscription_id === m.id,
    )
    .sort(
      (a: { billing_end: number }, b: { billing_end: number }) => b.billing_end - a.billing_end,
    );
  const target = ref
    ? invoices.find((v: { payment_id: string }) => v.payment_id === ref)
    : invoices[0];
  const verified = target ? await verifyInvoice(db, keys, m, plan.price, target) : false;
  db.prepare("UPDATE memberships SET status=?,checked=? WHERE id=?").run(status, Date.now(), m.id);
  return verified;
}
export async function passAction(db: DB, user: User, body: Record<string, unknown>) {
  if (body.action === "configurePass" || body.action === "closePass") {
    await configurePass(db, user, body);
    return {};
  }
  if (body.action === "startPass") return start(db, user, body);
  const m = lookup(db, body.subscription, user);
  const keys = credentials(db, true);
  if (body.action === "cancelPass") {
    check(
      user.role === "client" && m.person === user.id && !ended(m.status) && !m.ending,
      "No renewal to cancel.",
      409,
    );
    const atEnd = m.status === "active";
    const sub = await (
      await provider(keys, "subscriptions/" + m.id + "/cancel", { cancel_at_cycle_end: atEnd })
    ).json();
    check(
      sub?.id === m.id &&
        sub.plan_id === m.plan &&
        (sub.status === "cancelled" || (atEnd && sub.status === "active")),
      "Razorpay could not confirm cancellation. Check status before retrying.",
      502,
    );
    db.prepare("UPDATE memberships SET ending=1,status=?,checked=? WHERE id=?").run(
      sub.status,
      Date.now(),
      m.id,
    );
    return {};
  }
  let ref: string | undefined;
  if (body.action === "confirmPass") {
    ref = paymentId.parse(body.razorpay_payment_id);
    check(
      user.role === "client" &&
        body.razorpay_subscription_id === m.id &&
        signature(keys.secret, ref + "|" + m.id, body.razorpay_signature),
      "Subscription signature could not be verified.",
      403,
    );
  }
  await refresh(db, keys, m, ref);
  return {};
}
export async function membershipEvent(
  db: DB,
  keys: Credentials,
  kind: string,
  raw: unknown,
  transaction: unknown,
) {
  if (
    !subId.safeParse(raw).success ||
    !db.prepare("SELECT 1 FROM memberships WHERE id=?").get(String(raw))
  )
    return;
  const m = lookup(db, raw);
  const charged = kind === "subscription.charged";
  const ready = await refresh(db, keys, m, charged ? paymentId.parse(transaction) : undefined);
  if (charged && !ready) throw new StudioError("Invoice not ready.", 503);
}
export async function passRefund(db: DB, keys: Credentials, ref: string) {
  const row = db.prepare("SELECT invoice,amount FROM member_payments WHERE payment=?").get(ref);
  if (!row) return false;
  const pay = await (await provider(keys, "payments/" + ref)).json();
  check(
    pay.id === ref &&
      pay.invoice_id === row.invoice &&
      pay.currency === "INR" &&
      pay.amount === Number(row.amount) * 100 &&
      Number.isSafeInteger(pay.amount_refunded) &&
      pay.amount_refunded > 0 &&
      pay.amount_refunded <= pay.amount,
    "Refund pending.",
    503,
  );
  db.prepare("UPDATE member_payments SET refunded=MAX(refunded,?) WHERE payment=?").run(
    pay.amount_refunded,
    ref,
  );
  return true;
}
