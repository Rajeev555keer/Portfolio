import test from "node:test";
import { registerHooks } from "node:module";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { revenue, dayIST } from "../src/lib/studio.ts";

// Isolate the storage service. Run the real SQLite snapshot logic, passwords,
// sessions, ownership checks and dashboard queries against a disposable store.
const fake = `
let bytes;
let version=0;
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
 if(opts.allowOverwrite||!opts.pathname.startsWith("assets/"))throw Error();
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
    "upload",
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
