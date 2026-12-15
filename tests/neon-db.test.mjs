import assert from "node:assert/strict";
import { test } from "node:test";
import { randomUUID } from "node:crypto";
import { executeNeonSnapshot } from "../src/server/neon-db.ts";

const schema = `
PRAGMA foreign_keys=ON;
CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY,email TEXT,name TEXT,role TEXT);
CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY,person TEXT,expires INTEGER);
CREATE TABLE IF NOT EXISTS sellers(person TEXT PRIMARY KEY,sellerId TEXT,status TEXT);
CREATE TABLE IF NOT EXISTS products(id TEXT PRIMARY KEY,active INTEGER,file TEXT);
CREATE TABLE IF NOT EXISTS seller_products(product TEXT PRIMARY KEY,seller TEXT,status TEXT);
`;

// Simulates the PostgreSQL BEGIN/COMMIT/ROLLBACK boundary. In production Neon
// enforces this boundary and the advisory/row locks against concurrent writers.
class FakePostgres {
  image = null;
  committed = { users: [], sellers: [], products: [], seller_products: [], sessions: [] };
  working = null;
  queries = [];
  async query(statement, params = []) {
    this.queries.push(statement);
    if (statement === "BEGIN") {
      assert.equal(this.working, null);
      this.working = { image:this.image, projections:structuredClone(this.committed) };
    } else if (statement === "COMMIT") {
      this.image = this.working.image;
      this.committed = this.working.projections;
      this.working = null;
    } else if (statement === "ROLLBACK") {
      this.working = null;
    } else if (statement.startsWith("SELECT image FROM prestore_state")) {
      return { rows:[{image:this.image}] };
    } else if (statement.startsWith("UPDATE prestore_state")) {
      this.working.image = Buffer.from(params[0]);
    } else if (statement.includes("DELETE FROM prestore_seller_products")) {
      for (const key of Object.keys(this.working.projections)) this.working.projections[key] = [];
    } else if (statement.startsWith("INSERT INTO prestore_") && params.length) {
      const match = /^INSERT INTO prestore_(users|sessions|sellers|products|seller_products)\(/.exec(statement);
      assert.ok(match,"Projection insert target must be known");
      this.working.projections[match[1]] = JSON.parse(params[0]);
    }
    return {rows:[]};
  }
}

test("seller accounts, sessions, listing approvals and B2 references commit atomically",async()=>{
  const sql = new FakePostgres();
  const user=randomUUID(), product=randomUUID();
  const asset="b2:assets/"+randomUUID()+"/sample.cube";
  await executeNeonSnapshot(sql,schema,async db=>{
    db.prepare("INSERT INTO users VALUES(?,?,?,?)").run(user,"seller@example.invalid","Seller","client");
    db.prepare("INSERT INTO sessions VALUES(?,?,?)").run("tokenhash",user,9999999999999);
    db.prepare("INSERT INTO sellers VALUES(?,?,?)").run(user,"PS-TEST-1","pending");
    db.prepare("INSERT INTO products VALUES(?,?,?)").run(product,0,asset);
    db.prepare("INSERT INTO seller_products VALUES(?,?,?)").run(product,user,"pending");
  });
  assert.ok(sql.image?.length > 0);
  assert.deepEqual(sql.committed.users.map(x=>x.email),["seller@example.invalid"]);
  assert.equal(sql.committed.sessions[0].person,user);
  assert.equal(sql.committed.products[0].file,asset);
  assert.equal(sql.committed.seller_products[0].status,"pending");
  assert.ok(sql.queries.some(q=>q.includes("pg_advisory_xact_lock")));
  assert.ok(sql.queries.some(q=>q.includes("FOR UPDATE")));
  await executeNeonSnapshot(sql,schema,async db=>{
    db.prepare("UPDATE sellers SET status='approved' WHERE person=?").run(user);
    db.prepare("UPDATE seller_products SET status='approved' WHERE product=?").run(product);
    db.prepare("UPDATE products SET active=1 WHERE id=?").run(product);
  });
  assert.equal(sql.committed.sellers[0].status,"approved");
  assert.equal(sql.committed.seller_products[0].status,"approved");
  assert.equal(sql.committed.products[0].active,1);
  assert.equal(sql.committed.products[0].file,asset);
});

test("errors rollback database snapshots and seller changes",async()=>{
  const sql = new FakePostgres();
  const user=randomUUID();
  await executeNeonSnapshot(sql,schema,async db=>{
    db.prepare("INSERT INTO users VALUES(?,?,?,?)").run(user,"safe@example.invalid","Safe","client");
  });
  const before=Buffer.from(sql.image);
  await assert.rejects(()=>executeNeonSnapshot(sql,schema,async db=>{
    db.prepare("INSERT INTO users VALUES(?,?,?,?)").run(randomUUID(),"bad@example.invalid","Bad","client");
    throw new Error("simulate transaction failure");
  }),/simulate transaction failure/);
  assert.deepEqual(sql.image,before);
  assert.deepEqual(sql.committed.users.map(x=>x.email),["safe@example.invalid"]);
  assert.equal(sql.working,null);
});
