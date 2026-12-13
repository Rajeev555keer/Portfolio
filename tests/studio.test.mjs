import test from "node:test";
import { registerHooks } from "node:module";
import assert from "node:assert/strict";
import { randomUUID, randomBytes, createHmac } from "node:crypto";
import { revenue, dayIST } from "../src/lib/studio.ts";

// Isolate the storage service. Run the real SQLite snapshot logic, passwords,
// sessions, ownership checks and dashboard queries against a disposable store.
const fake = `
let bytes;
let version=0;
export function resetStore(){bytes=undefined;version=0;}
export const snapshot=()=>bytes;
export class BlobPreconditionFailedError extends Error{}
export async function get(path,options){
  if(!path.endsWith(".sqlite") || options.access!=="private" || options.useCache!==false)throw Error("unsafe database read");
  if(!bytes)return null;
  return {statusCode:200,stream:new Response(bytes).body,blob:{etag:"etag-"+version}};
}
export async function put(path,body,options){
  if(options.access!=="private"||options.addRandomSuffix)throw Error("unsafe write");
  if(bytes && (!options.allowOverwrite || options.ifMatch!=="etag-"+version))throw new BlobPreconditionFailedError();
  bytes=Buffer.from(body);version++;
}
export const head=async path=>({pathname:path,size:150,contentType:path.endsWith(".mp4")?"video/mp4":"application/octet-stream"});
export const issueSignedToken=async opts=>opts;
export const presignUrl=async (token,opts)=>{
 if(opts.access!=="private"||token.pathname!==opts.pathname||token.operations.join()!=="get"||token.validUntil<=Date.now())throw Error();
 return {presignedUrl:"https://example.org/"+opts.pathname};
};
export const getDownloadUrl=url=>url+"?download=1";
export const generateClientTokenFromReadWriteToken=async opts=>{
 if(opts.allowOverwrite||!(opts.pathname.startsWith("assets/")||opts.pathname.startsWith("demos/")))throw Error();
 return "scoped-to-"+opts.pathname;
};
`;
const hooks = registerHooks({
  resolve(name, context, next) {
    if (name === "@vercel/blob" || name === "@vercel/blob/client")
      return { shortCircuit: true, url: "data:text/javascript," + encodeURIComponent(fake) };
    return next(name, context);
  },
});
const { studio } = await import("../src/server/studio.ts");
const { resetStore, snapshot } = await import("@vercel/blob");
const { validateLicence } = await import("../src/server/library.ts");
const { receiveWebhook } = await import("../src/server/checkout.ts");
hooks.deregister();
const startCode = randomUUID(),
  password = randomUUID();
process.env.RK_OWNER_SETUP = startCode;
process.env.BLOB_READ_WRITE_TOKEN = "test-only";
delete process.env.RK_STUDIO_TEST_FILE;
const origin = "https://example.test";
const root = origin + "/api/studio";
async function request(cookie = "", body, params = "", status = 200) {
  const res = await studio(
    new Request(root + params, {
      method: body ? "POST" : "GET",
      headers: { cookie, origin, "content-type": "application/json", "x-rk-studio": "1" },
      body: body ? JSON.stringify(body) : undefined,
    }),
  );
  assert.equal(res.status, status, (await res.clone().text()).slice(0, 80));
  assert.match(res.headers.get("cache-control"), /no-store/);
  if (status === 302) return res.headers.get("location");
  const data = await res.json();
  const header = res.headers.get("set-cookie");
  if (header) {
    assert.match(header, /HttpOnly/);
    assert.match(header, /Secure/);
    data.cookie = header.split(";")[0];
  }
  return data;
}
const login = (email, code, status) =>
  request("", { action: "login", email, password, code }, "", status);
test("one-use owner and invitations, private projects, delivery, receipts, orders and revocation", async () => {
  assert.equal((await request()).workspace, null);
  const invalid = await studio(new Request(root, { method: "POST", body: "{}" }));
  assert.equal(invalid.status, 403);
  await login("wrong@example.org", randomUUID(), 401);
  const owner = await login("owner@example.org", startCode);
  const admin = owner.cookie;
  assert.equal(owner.workspace.user.role, "admin");
  await login("other@example.org", startCode, 401);
  const create = async (name) => {
    const email = name + "@example.org";
    const result = await request(admin, { action: "invite", name, email });
    const value = await login(email, result.invite);
    assert.equal(value.workspace.user.role, "client");
    await login(email, result.invite, 401);
    return { id: value.workspace.user.id, email, cookie: value.cookie };
  };
  const a = await create("first"),
    b = await create("second");
  for (const action of [
    "client",
    "product",
    "release",
    "assignLicence",
    "upload",
    "verifyGateway",
    "invite",
    "order",
    "coupon",
    "payment",
    "project",
    "void",
    "resolve",
    "toggle",
  ]) {
    await request(a.cookie, { action }, "", 403);
  }
  const project = {
    action: "project",
    client: a.id,
    stage: 2,
    title: "Private edit",
    due: "",
    fee: 500,
    notes: "internal note",
    imported: randomUUID(),
  };
  const newJob = (await request(admin, project)).workspace.jobs[0];
  const ref = "?job=" + newJob.id;
  const own = (await request(a.cookie)).workspace;
  assert.equal(own.jobs.length, 1);
  assert.ok(!JSON.stringify(own).includes(project.notes));
  assert.deepEqual(own.clients, []);
  assert.equal((await request(b.cookie)).workspace.jobs.length, 0);
  await request(b.cookie, { action: "revision", job: newJob.id, message: "Change" }, "", 404);
  await request(b.cookie, null, ref, 404);
  await request("", null, ref, 401);
  const rev = (
    await request(a.cookie, { action: "revision", job: newJob.id, message: "Fix 00:23" })
  ).workspace.revisions[0];
  assert.equal((await request(b.cookie)).workspace.revisions.length, 0);
  await request(admin, { action: "resolve", id: rev.id });
  assert.ok((await request(a.cookie)).workspace.revisions[0].resolved);
  const update = { ...project, id: newJob.id, imported: undefined, version: 1 };
  await request(admin, update, "", 409);
  await request(admin, project, "", 409);
  const v = await request(admin, { action: "upload", name: "final cut.mp4" });
  const f = await request(admin, { action: "upload", name: "sources.zip" });
  await request(admin, { ...update, stage: 2, preview: v.path, delivery: f.path, version: 2 });
  await request(a.cookie, null, ref, 404);
  assert.ok((await request(a.cookie, null, ref + "&part=preview", 302)).endsWith(v.path));
  await request(admin, { ...update, stage: 4, version: 3 });
  assert.ok((await request(a.cookie, null, ref, 302)).endsWith(f.path + "?download=1"));
  await request(b.cookie, null, ref, 404);
  const pay = {
    action: "payment",
    id: randomUUID(),
    job: newJob.id,
    amount: 200,
    day: dayIST(),
    method: "UPI",
    reference: "private reference",
  };
  const partial = (await request(admin, pay)).workspace;
  assert.equal(revenue(partial, 7).due, 300);
  assert.equal(revenue(partial, 7).today, 200);
  await request(admin, pay, "", 400);
  await request(admin, { ...pay, id: randomUUID(), amount: 301 }, "", 400);
  assert.equal((await request(a.cookie)).workspace.payments[0].reference, "");
  assert.equal((await request(b.cookie)).workspace.payments.length, 0);
  await request(admin, { action: "coupon", code: "EDIT25", percent: 25, expires: dayIST() });
  assert.equal((await request("", { action: "discount", code: "edit25" })).percent, 25);
  const product = (
    await request(admin, {
      action: "product",
      name: "Cut",
      price: 1000,
      kind: "Plugin",
      tool: "pr",
      file: f.path,
      description: "Pack",
    })
  ).workspace.products[0];
  const listed = await request("", null, "?catalog=1");
  assert.equal(listed.products.length, 1);
  assert.ok(!JSON.stringify(listed).includes(f.path));
  const order = await request(admin, {
    action: "order",
    client: a.id,
    product: product.id,
    coupon: "Edit25",
  });
  const orderUrl = "?job=" + order.order;
  await request(a.cookie, null, orderUrl, 404);
  const id = randomUUID();
  const full = (await request(admin, { ...pay, id, job: order.order, amount: 750 })).workspace;
  assert.equal(revenue(full, 30).products, 750);
  assert.equal(revenue(full, 30).total, 950);
  await request(a.cookie, null, orderUrl, 302);
  await request(b.cookie, null, orderUrl, 404);
  await request(admin, { action: "void", id, job: order.order });
  await request(a.cookie, null, orderUrl, 404);
  assert.equal(revenue((await request(admin)).workspace, 7).total, 200);
  await request(admin, { action: "toggle", id: product.id, kind: "product", active: false });
  assert.deepEqual((await request("", null, "?catalog=1")).products, []);
  await request(admin, { action: "toggle", kind: "coupon", code: "EDIT25", active: false });
  await request("", { action: "discount", code: "EDIT25" }, "", 400);
  await request(admin, { action: "client", name: "First", id: a.id, enabled: false });
  await request(a.cookie, null, "", 401);
  await login(a.email, undefined, 401);
  await request(b.cookie, { action: "logout" });
  await request(b.cookie, null, "", 401);
  assert.equal((await login(b.email)).workspace.user.id, b.id);
});
test("IST sales boundaries include the correct local midnight", () => {
  assert.equal(dayIST(Date.parse("2026-12-12T18:29:59Z")), "2026-12-12");
  assert.equal(dayIST(Date.parse("2026-12-12T18:30:00Z")), "2026-12-13");
});

test("Razorpay checkout, retries, signed capture, private delivery, refunds and project payment", async (t) => {
  resetStore();
  process.env.RK_PAYMENT_ENCRYPTION_KEY = randomBytes(32).toString("base64");
  const owner = await login("manager@example.org", startCode);
  let admin = owner.cookie;
  const guest = {
    action: "register",
    name: "New buyer",
    email: "newbuyer@example.org",
    password: randomUUID(),
  };
  await request("", guest, "", 403);
  const key = "rzp_live_" + randomBytes(8).toString("hex"),
    secret = randomUUID(),
    webhook = randomUUID();
  const config = { action: "gateway", key, secret, webhook, password };
  const mac = (s, m) => createHmac("sha256", s).update(m).digest("hex");
  const orders = [];
  const payments = [];
  t.mock.method(globalThis, "fetch", async (url, options) => {
    assert.equal(
      options.headers.Authorization,
      "Basic " + Buffer.from(key + ":" + secret).toString("base64"),
    );
    const path = url.replace("https://api.razorpay.com/v1/", "");
    if (path === "orders?count=1") return Response.json({ entity: "collection", items: [] });
    if (path === "orders") {
      const o = JSON.parse(options.body);
      assert.equal(o.currency, "INR");
      assert.equal(o.partial_payment, false);
      const result = { ...o, id: "order_demo" + orders.length, status: "created" };
      orders.push(result);
      return Response.json(result);
    }
    if (path.startsWith("orders/"))
      return Response.json({ items: payments.filter((p) => p.order_id === path.split("/")[1]) });
    if (path.startsWith("payments/"))
      return Response.json(payments.find((p) => p.id === path.split("/")[1]));
    throw new Error("Unexpected provider request");
  });
  await request(admin, { ...config, password: randomUUID() }, "", 403);
  await request(admin, { ...config, key: "rzp_test_example123456" }, "", 400);
  const connected = await request(admin, config);
  admin = connected.cookie;
  assert.equal(connected.workspace.paymentsOnline, true);
  const verified = await request(admin, { action: "verifyGateway" });
  assert.equal(verified.workspace.gateway.lastCapture, null);
  assert.equal(orders.length, 0);
  for (const value of [secret, webhook, key]) {
    assert.ok(!snapshot().includes(value));
    assert.ok(!JSON.stringify(connected).includes(value));
  }
  const file = (await request(admin, { action: "upload", name: "download.zip" })).path;
  for (const price of [200, 300])
    await request(admin, {
      action: "product",
      name: "Pack " + price,
      price,
      kind: price === 200 ? "Plugin" : "Presets",
      licensing: price === 200 ? "automatic" : "none",
      tool: "pr",
      description: "Test",
      file,
    });
  const catalog = await request("", null, "?catalog=1");
  assert.equal(catalog.paymentsOnline, true);
  assert.equal(catalog.gateway, undefined);
  await request(admin, { action: "coupon", code: "DEMO20", percent: 20, expires: dayIST() });
  const customer = await request("", guest),
    buyer = customer.cookie;
  await request("", guest, "", 409);
  assert.equal(customer.workspace.user.role, "client");
  assert.equal(customer.workspace.gateway, undefined);
  await request(buyer, config, "", 403);
  const purchase = {
    action: "checkout",
    amount: 400,
    products: catalog.products.map((p) => p.id),
    coupon: "demo20",
  };
  await request("", purchase, "", 401);
  await request(admin, purchase, "", 403);
  await request(buyer, { ...purchase, amount: 1 }, "", 409);
  await request(
    buyer,
    { ...purchase, products: [purchase.products[0], purchase.products[0]] },
    "",
    400,
  );
  await request(buyer, { ...purchase, coupon: "EXPIRED" }, "", 400);
  const checkout = (await request(buyer, purchase)).checkout;
  assert.equal(checkout.amount, 40000);
  assert.equal((await request(buyer, purchase)).checkout.order, checkout.order);
  assert.equal(orders.length, 1);
  const payment = {
    id: "pay_demo0001",
    order_id: checkout.order,
    amount: 40000,
    currency: "INR",
    amount_refunded: 0,
    status: "authorized",
    captured: false,
    created_at: Math.floor(Date.now() / 1000),
  };
  payments.push(payment);
  const confirm = {
    action: "confirm",
    id: checkout.id,
    razorpay_order_id: checkout.order,
    razorpay_payment_id: payment.id,
    razorpay_signature: mac(secret, checkout.order + "|" + payment.id),
  };
  await request(buyer, { ...confirm, razorpay_signature: "0".repeat(64) }, "", 403);
  await request(buyer, { ...confirm, razorpay_order_id: "order_other" }, "", 403);
  assert.equal((await request(buyer, confirm)).status, "authorized");
  assert.equal((await request(buyer)).workspace.jobs.length, 0);
  assert.equal((await request(buyer)).workspace.library.length, 0);
  assert.equal((await request(buyer)).workspace.openOrders[0].digital, 1);
  payment.captured = true;
  payment.status = "captured";
  payment.amount = 1;
  await request(buyer, confirm, "", 409);
  payment.amount = 40000;
  payment.currency = "USD";
  await request(buyer, confirm, "", 409);
  payment.currency = "INR";
  const hook = async (pay, event = "payment.captured", tamper = false) => {
    const body = JSON.stringify({
      event,
      payload: { payment: { entity: pay }, refund: { entity: { payment_id: pay.id } } },
    });
    return (
      await receiveWebhook(
        new Request(origin + "/api/razorpay", {
          method: "POST",
          headers: { "x-razorpay-signature": mac(webhook, body) },
          body: body + (tamper ? " " : ""),
        }),
      )
    ).status;
  };
  assert.equal(await hook(payment, "payment.captured", true), 403);
  assert.equal((await request(buyer)).workspace.payments.length, 0);
  assert.equal(await hook(payment), 204);
  assert.equal(await hook(payment, "order.paid"), 204);
  assert.equal((await request(buyer, confirm)).status, "paid");
  const full = (await request(buyer)).workspace;
  assert.equal(full.payments.length, 2);
  assert.equal(revenue(full, 7).today, 400);
  assert.equal(full.openOrders.length, 0);
  assert.equal(full.library.length, 2);
  const plugin = full.library.find((item) => item.kind === "Plugin");
  const preset = full.library.find((item) => item.kind === "Presets");
  assert.equal(preset.licence, "none");
  await request(buyer, { action: "licence", job: preset.job }, "", 404);
  const productId = full.jobs.find((j) => j.id === plugin.job).product;
  const lookup = { action: "licence", job: plugin.job };
  const licence = (await request(buyer, lookup)).licence;
  assert.match(licence, /^RK-(?:[A-F0-9]{8}-){3}[A-F0-9]{8}$/);
  assert.equal(await checkKey(productId, licence), true);
  assert.equal(await checkKey(randomUUID(), licence), false);
  assert.ok(full.jobs.every((j) => j.stage === 4 && j.paid === j.fee));
  await request(buyer, purchase, "", 409);
  const fileQuery = "?job=" + full.jobs[0].id;
  await request(buyer, null, fileQuery, 302);
  await request(
    admin,
    { action: "void", job: full.payments[0].job, id: full.payments[0].id },
    "",
    409,
  );
  const project = {
    action: "project",
    stage: 1,
    fee: 6500,
    title: "Client film",
    due: "",
    notes: "",
    client: customer.workspace.user.id,
  };
  await request(admin, project, "", 400);
  const invite = await request(admin, {
    action: "invite",
    name: "Other",
    email: "other@example.org",
  });
  const other = await login("other@example.org", invite.invite);
  await request(other.cookie, { action: "checkPayment", id: checkout.id }, "", 404);
  await request(other.cookie, null, fileQuery, 404);
  await request(other.cookie, lookup, "", 404);
  await request(
    other.cookie,
    { action: "libraryDownload", job: plugin.job, release: plugin.releases[0].id },
    "",
    404,
  );
  const task = (
    await request(admin, { ...project, client: other.workspace.user.id })
  ).workspace.jobs.find((j) => !j.product);
  await request(admin, {
    action: "payment",
    id: randomUUID(),
    job: task.id,
    amount: 500,
    day: dayIST(),
    method: "UPI",
    reference: "",
  });
  const balance = { action: "checkout", job: task.id, amount: 6000 };
  await request(buyer, balance, "", 404);
  const work = (await request(other.cookie, balance)).checkout;
  assert.equal(work.amount, 600000);
  const p2 = { ...payment, order_id: work.order, id: "pay_demo0002", amount: work.amount };
  payments.push(p2);
  const done = {
    action: "confirm",
    id: work.id,
    razorpay_order_id: work.order,
    razorpay_payment_id: p2.id,
    razorpay_signature: mac(secret, work.order + "|" + p2.id),
  };
  assert.equal((await request(other.cookie, done)).status, "paid");
  assert.equal(
    (await request(other.cookie, { action: "checkPayment", id: work.id })).status,
    "paid",
  );
  assert.equal((await request(other.cookie)).workspace.jobs[0].stage, 1);
  assert.equal(revenue((await request(admin)).workspace, 7).total, 6900);
  admin = (await request(admin, { action: "gateway", enabled: false, password })).cookie;
  assert.equal((await request("", null, "?catalog=1")).paymentsOnline, false);
  await request(other.cookie, balance, "", 503);
  payment.status = "refunded";
  payment.amount_refunded = payment.amount;
  assert.equal(await hook(payment, "refund.processed"), 204);
  assert.equal(await hook(payment), 204);
  await request(buyer, null, fileQuery, 404);
  const refunded = (await request(buyer)).workspace;
  assert.equal(refunded.library.length, 0);
  assert.equal(refunded.jobs.length, 2);
  assert.ok(refunded.payments.every((p) => p.voided));
  assert.equal(await checkKey(productId, licence), false);
  await request(buyer, lookup, "", 404);
  await request(
    buyer,
    { action: "libraryDownload", job: plugin.job, release: plugin.releases[0].id },
    "",
    404,
  );
  assert.equal(revenue((await request(admin)).workspace, 7).total, 6500);
  assert.equal(
    (await request(admin, { action: "gateway", enabled: true, password })).workspace.paymentsOnline,
    true,
  );
});

async function checkKey(product, key) {
  const response = await validateLicence(
    new Request(origin + "/api/licence", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ product, key }),
    }),
  );
  assert.equal(response.status, 200);
  const value = await response.json();
  assert.deepEqual(Object.keys(value), ["valid"]);
  return value.valid;
}

test("Library follows the buyer across devices, including releases, guides, keys and payment reversals", async () => {
  resetStore();
  const admin = (await login("seller@example.org", startCode)).cookie;
  const email = "library@example.org";
  const customer = await request(admin, { action: "invite", name: "Customer", email });
  const mobile = await login(email, customer.invite);
  const pc = await login(email);
  assert.notEqual(pc.cookie, mobile.cookie);
  const guide = "Private installation instructions";
  const first = (await request(admin, { action: "upload", name: "pack.zip" })).path;
  const listing = {
    action: "product",
    kind: "Plugin",
    file: first,
    description: "Typography",
    name: "Motion",
    price: 200,
    tool: "pr",
    version: "1.0",
    licensing: "automatic",
    guide,
  };
  const item = (await request(admin, listing)).workspace.products[0];
  const client = mobile.workspace.user.id;
  const job = (await request(admin, { action: "order", client, product: item.id })).order;
  const reveal = { action: "licence", job };
  const pay = {
    action: "payment",
    id: randomUUID(),
    job,
    amount: 50,
    method: "UPI",
    reference: "",
    day: dayIST(),
  };
  await request(admin, pay);
  assert.equal((await request(mobile.cookie)).workspace.library.length, 0);
  await request(pc.cookie, reveal, "", 404);
  await request(pc.cookie, { action: "libraryDownload", job, release: 1 }, "", 404);
  const paid = { ...pay, id: randomUUID(), amount: 150 };
  await request(admin, paid);
  const library = async (cookie = pc.cookie) => (await request(cookie)).workspace.library;
  const entry = (await library())[0];
  assert.equal(entry.guide, guide);
  assert.equal(entry.hasUpdate, false);
  assert.equal(entry.licence, "ready");
  assert.equal(entry.requested, null);
  const { licence } = await request(mobile.cookie, reveal);
  assert.equal((await request(pc.cookie, reveal)).licence, licence);
  assert.equal(await checkKey(item.id, licence), true);
  await request(admin, reveal, "", 403);
  const download = { action: "libraryDownload", job, release: entry.releases[0].id };
  assert.ok((await request(pc.cookie, download)).downloadUrl.endsWith(first + "?download=1"));
  assert.equal((await library(mobile.cookie))[0].requested, download.release);
  const second = (await request(admin, { action: "upload", name: "pack-update.zip" })).path;
  const update = {
    action: "release",
    product: item.id,
    revision: item.revision,
    guide: "Updated steps",
    licensing: "automatic",
    file: second,
    notes: "Updated files for buyers",
    version: "1.1",
  };
  await request(admin, { ...update, version: "1.0" }, "", 409);
  await request(admin, update);
  await request(admin, update, "", 409);
  const changed = (await library())[0];
  assert.equal(changed.hasUpdate, true);
  assert.equal(changed.guide, update.guide);
  assert.equal(changed.releases[0].notes, update.notes);
  assert.deepEqual(
    changed.releases.map((r) => r.version),
    ["1.1", "1.0"],
  );
  await request(pc.cookie, download, "", 409);
  await request(admin, { action: "toggle", kind: "product", id: item.id, active: false });
  const latest = { ...download, release: changed.releases[0].id };
  for (const { cookie } of [mobile, pc]) {
    assert.ok((await request(cookie, latest)).downloadUrl.endsWith(second + "?download=1"));
    assert.ok((await request(cookie, null, "?job=" + job, 302)).endsWith(second + "?download=1"));
    assert.equal((await library(cookie))[0].hasUpdate, false);
    assert.equal((await request(cookie, reveal)).licence, licence);
  }
  for (const data of [
    await request(pc.cookie),
    await request(admin),
    await request("", null, "?catalog=1"),
  ]) {
    for (const hidden of [first, second, licence])
      assert.ok(!JSON.stringify(data).includes(hidden));
  }
  assert.equal((await library(admin)).length, 0);
  await request(admin, { action: "void", id: paid.id, job });
  await request(pc.cookie, latest, "", 404);
  await request(mobile.cookie, reveal, "", 404);
  assert.equal(await checkKey(item.id, licence), false);
  assert.equal((await library()).length, 0);
  await request(admin, { ...listing, kind: "Presets" }, "", 400);
  const supplied = (
    await request(admin, { ...listing, name: "External", licensing: "provided" })
  ).workspace.products.find((p) => p.name === "External");
  const order = (await request(admin, { action: "order", client, product: supplied.id })).order;
  const key = randomUUID();
  const assign = { action: "assignLicence", key, job: order };
  await request(admin, assign, "", 404);
  await request(admin, { ...pay, id: randomUUID(), job: order, amount: 200 });
  assert.equal((await library())[0].licence, "pending");
  await request(pc.cookie, { action: "licence", job: order }, "", 409);
  await request(admin, assign);
  await request(admin, assign, "", 409);
  assert.equal((await library())[0].licence, "ready");
  assert.equal((await request(pc.cookie, { action: "licence", job: order })).licence, key);
  const catalog = JSON.stringify(await request("", null, "?catalog=1"));
  for (const hidden of [first, guide, key, licence]) assert.ok(!catalog.includes(hidden));
  await request(pc.cookie, { action: "logout" });
  await request(pc.cookie, { action: "licence", job: order }, "", 401);
  assert.equal((await request(mobile.cookie, { action: "licence", job: order })).licence, key);
});

test("public listing has a separate video, data stays private, wishlist follows the account", async () => {
  resetStore();
  const owner = await login("shop@example.org", startCode);
  const admin = owner.cookie;
  const invite = await request(admin, {
    action: "invite",
    name: "Client",
    email: "buyer@example.org",
  });
  const user = (await login("buyer@example.org", invite.invite)).cookie;
  const guestList = await request("", null, "?catalog=1");
  assert.equal(guestList.wishlist, undefined);
  const save = { action: "wishlist", ids: ["amber-film"], save: true };
  await request("", save, "", 401);
  await request(user, save);
  await request(user, save);
  const otherDevice = (await login("buyer@example.org")).cookie;
  assert.deepEqual((await request(otherDevice, null, "?catalog=1")).wishlist, save.ids);
  assert.deepEqual((await request(admin, null, "?catalog=1")).wishlist, []);
  assert.deepEqual((await request(otherDevice, { ...save, save: false })).wishlist, []);
  const file = (await request(admin, { action: "upload", name: "private.zip" })).path;
  const video = (await request(admin, { action: "upload", name: "secret.mp4" })).path;
  await request(admin, { action: "upload", demo: true, name: "leak.zip" }, "", 400);
  const demo = (await request(admin, { action: "upload", demo: true, name: "preview.mp4" })).path;
  const listing = {
    action: "product",
    name: "Color",
    description: "Six looks",
    price: 149,
    kind: "LUTs",
    tool: "pr",
    contents: "6 LUTs",
    compatibility: "33-point cube",
    guide: "Buyer content",
    file,
    demo,
  };
  await request(admin, { ...listing, demo: video }, "", 400);
  await request(admin, { ...listing, file: demo }, "", 400);
  const published = (await request(admin, listing)).workspace.products[0];
  const path = "?demo=" + published.id;
  const pub = await request("", null, "?catalog=1");
  assert.equal(pub.products.length, 1);
  assert.equal(pub.products[0].bytes, 150);
  assert.equal(pub.products[0].format, "ZIP");
  assert.equal(pub.products[0].demo, 1);
  assert.equal(pub.products[0].contents, "6 LUTs");
  for (const part of [file, video, demo, "Buyer content"])
    assert.ok(!JSON.stringify(pub).includes(part));
  assert.equal(await request("", null, path, 302), "https://example.org/" + demo);
  await request(admin, { action: "toggle", kind: "product", id: published.id, active: false });
  await request("", null, path, 404);
  await request(admin, { action: "toggle", kind: "product", id: published.id, active: true });
  await request(admin, {
    action: "release",
    product: published.id,
    revision: published.revision,
    demo: "",
    version: "1.0",
  });
  await request("", null, path, 404);
  assert.equal((await request("", null, "?catalog=1")).products[0].bytes, 150);
});

test("a private draft can only be reviewed and published by the owner", async () => {
  resetStore();
  const owner = await login("creator@example.org", startCode);
  const admin = owner.cookie;
  const invite = await request(admin, {
    action: "invite",
    name: "Jane",
    email: "jane@example.org",
  });
  const user = (await login("jane@example.org", invite.invite)).cookie;
  process.env.RK_COLOR_STUDIO_V1 = "mock";
  for (const part of ["status", "demo", "file"]) {
    await request("", null, "?draft=" + part, 401);
    await request(user, null, "?draft=" + part, 403);
  }
  assert.equal((await request(admin, null, "?draft=status")).ready, true);
  assert.match(await request(admin, null, "?draft=demo", 302), /demos\//);
  assert.match(await request(admin, null, "?draft=file", 302), /assets\//);
  const listing = {
    action: "product",
    name: "RK Color Studio",
    description: "Looks",
    price: 149,
    kind: "LUTs",
    tool: "pr",
    useDraft: true,
  };
  await request(user, listing, "", 403);
  await request(admin, { ...listing, price: 0 }, "", 400);
  assert.deepEqual((await request("", null, "?catalog=1")).products, []);
  const product = (await request(admin, listing)).workspace.products[0];
  assert.equal(product.demo, 1);
  assert.equal((await request(admin, null, "?draft=status")).ready, false);
  await request(admin, listing, "", 409);
  delete process.env.RK_COLOR_STUDIO_V1;
});
