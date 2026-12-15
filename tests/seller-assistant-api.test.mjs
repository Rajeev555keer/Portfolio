import assert from "node:assert/strict";
import { test } from "node:test";
import { randomUUID } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { database } from "../src/server/studio-db.ts";
import { digest } from "../src/server/studio-auth.ts";
import { sellerAssistant } from "../src/server/seller-assistant.ts";
import { marketplace } from "../src/server/marketplace.ts";

const origin = "http://localhost:5173";
const input = { fileName:"cinematic_color_pack.cube", editor:"pr", brief:"Do not email testing@example.com about my pack" };
const dir = mkdtempSync(join(tmpdir(),"seller-ai-tests-"));
const previous = process.env.RK_STUDIO_TEST_FILE;
process.env.RK_STUDIO_TEST_FILE=join(dir,"studio.sqlite");
const sellerId = randomUUID(), pendingId=randomUUID(), adminId=randomUUID();
const sessionSeller="seller-session-testing-only", sessionPending="pending-session-testing-only", sessionAdmin="admin-session-testing-only";

function request(path,{method="POST",body=input,token=sessionSeller,originHeader=origin,header=true}={}){
  const headers={"Content-Type":"application/json",Origin:originHeader};
  if(header) headers[path.includes("seller-assistant")?"X-PreStore-Seller-AI":"X-PreStore-Marketplace"]="1";
  if(token) headers.Cookie="rk_sid="+token;
  return new Request(origin+path,{method,headers,body:method==="POST"?JSON.stringify(body):undefined});
}
async function callApi(opts){const res=await sellerAssistant(request("/api/seller-assistant",opts));return {status:res.status,data:await res.json()};}
async function callMarket(opts){const res=await marketplace(request("/api/marketplace",opts));return {status:res.status,data:await res.json()};}

test("server auth, draft generation, daily rate limits, marketplace moderation and publication gate", async ()=>{
  try{
    await database(async db=>{
      for(const [id,role] of [[sellerId,"client"],[pendingId,"client"],[adminId,"admin"]]){
        db.prepare("INSERT INTO users(id,email,name,role,enabled) VALUES(?,?,?,?,1)")
          .run(id,id+"@example.test","Test User",role);
      }
      for(const [token,person] of [[sessionSeller,sellerId],[sessionPending,pendingId],[sessionAdmin,adminId]]){
        db.prepare("INSERT INTO sessions(token,person,expires) VALUES(?,?,?)")
          .run(digest(token),person,Date.now()+3600000);
      }
      for(const [id,status] of [[sellerId,"approved"],[pendingId,"pending"]]){
        db.prepare("INSERT INTO sellers(person,sellerId,brand,bio,status,created,updated) VALUES(?,?,?,?,?,?,?)")
          .run(id,"PS-"+id.slice(0,8), "Demo Seller","Tests only, not production.",status,Date.now(),Date.now());
      }
      const id=randomUUID();
      db.prepare("INSERT INTO products(id,name,description,kind,tool,price,file,active,created) VALUES(?,?,?,?,?,?,?,0,?)")
        .run(id,"Pending Seller Asset","A sample digital editing asset awaiting moderation.","LUTs","pr",399,"assets/"+randomUUID()+"/sample.cube",Date.now());
      db.prepare("INSERT INTO seller_products(product,seller,status,created,updated) VALUES(?,?,'pending',?,?)")
        .run(id,sellerId,Date.now(),Date.now());
      return id;
    });
    assert.equal((await callApi({originHeader:"https://evil.example"})).status,403);
    assert.equal((await callApi({header:false})).status,403);
    assert.equal((await callApi({token:null})).status,401);
    assert.equal((await callApi({token:sessionPending})).status,403);
    assert.equal((await callApi({token:sessionAdmin})).status,403);
    assert.equal((await callApi({body:{...input,fileName:"malware.exe"}})).status,400);
    for(let i=0;i<8;i++){
      const r=await callApi({});
      assert.equal(r.status,200,JSON.stringify(r));
      assert.equal(r.data.suggestion.source,"starter");
      assert.equal(r.data.suggestion.description.includes("testing@example.com"),false);
      assert.equal(r.data.remaining,7-i);
      assert.ok(r.data.suggestion.tags.length<=8);
    }
    const blocked=await callApi({});
    assert.equal(blocked.status,429,JSON.stringify(blocked));
    assert.match(blocked.data.error,/Daily limit/i);
    const anonymousPublish=await callMarket({token:null,body:{action:"adminProduct",product:randomUUID(),status:"approved"}});
    assert.equal(anonymousPublish.status,401);
    const sellerPublish=await callMarket({body:{action:"adminProduct",product:randomUUID(),status:"approved"}});
    assert.equal(sellerPublish.status,403);
    const pendingPublish=await callMarket({token:sessionPending,body:{action:"sellerProduct",name:"Some product",description:"A valid product description with enough words.",kind:"LUTs",tool:"pr",price:399,file:"assets/"+randomUUID()+"/fake.cube",rights:true}});
    assert.equal(pendingPublish.status,403);
    await database(async db=>{
      const n=db.prepare("SELECT COUNT(*) AS n FROM products p JOIN seller_products sp ON sp.product=p.id WHERE sp.status='pending' AND p.active=0").get().n;
      assert.equal(n,1);
      const rate=db.prepare("SELECT uses FROM seller_ai_daily WHERE seller=?").get(sellerId)?.uses;
      assert.equal(rate,8);
    });
  } finally {
    if(previous===undefined)delete process.env.RK_STUDIO_TEST_FILE;
    else process.env.RK_STUDIO_TEST_FILE=previous;
    rmSync(dir,{recursive:true,force:true});
  }
});
