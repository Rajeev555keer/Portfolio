import { exampleZip } from "./archive-fixture.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { randomUUID } from "node:crypto";
const blobFake = String.raw`
let bytes; let version=0;
export class BlobPreconditionFailedError extends Error{}
export async function get(path,opts){
 if (path.startsWith("assets/") || path.startsWith("demos/")) {
   const file = Buffer.alloc(2048);
   if (path.endsWith(".mp4")) file.write("ftyp",4);
   else file.set(Buffer.from("${exampleZip(2048).toString("base64")}","base64"));
   return {statusCode:200,stream:new Response(file).body,blob:{pathname:path}};
 }
 if(path!=="studio/v1.sqlite"||opts.access!=="private"||opts.useCache!==false)throw Error("wrong storage read");
 if(!bytes)return null;
 return {statusCode:200,stream:new Response(bytes).body,blob:{etag:"etag-"+version}};
}
export async function put(path,body,opts){
 if(path!=="studio/v1.sqlite"||opts.access!=="private"||opts.addRandomSuffix)throw Error("unsafe write");
 if(bytes && (!opts.allowOverwrite||opts.ifMatch!=="etag-"+version))throw new BlobPreconditionFailedError();
 bytes=Buffer.from(body);version++;return {pathname:path};
}
export const head=async path=>({pathname:path,size:2048,contentType:path.endsWith(".mp4")?"video/mp4":path.endsWith(".webm")?"video/webm":"application/octet-stream"});
export const issueSignedToken=async options=>options;
export const presignUrl=async (token,options)=>({presignedUrl:"https://example.test/private/"+options.pathname});
export const getDownloadUrl=url=>url+"?download=1";
export const generateClientTokenFromReadWriteToken=async options=>{
 if(options.allowOverwrite||!(options.pathname.startsWith("assets/")||options.pathname.startsWith("demos/")))throw Error("unsafe upload");
 return "test-upload-token";
};
`;
const hooks=registerHooks({
 resolve(spec,ctx,next){
  if(spec==="@vercel/blob"||spec==="@vercel/blob/client")return {shortCircuit:true,url:"data:text/javascript,"+encodeURIComponent(blobFake)};
  return next(spec,ctx);
 }
});
const {studio}=await import("../src/server/studio.ts");
const {marketplace,commissionSplit,recordSellerSale,reverseSellerSale,sellerCanAcceptPayments}=await import("../src/server/marketplace.ts");
const {experience}=await import("../src/server/store-experience.ts");
const {database}=await import("../src/server/studio-db.ts");
const {listings}=await import("../src/server/merchandise.ts");
hooks.deregister();
process.env.BLOB_READ_WRITE_TOKEN="test";
process.env.RK_OWNER_SETUP=randomUUID();
const origin="https://example.test";
async function call(handler,cookie="",body,status=200){
 const response=await handler(new Request(origin+(handler===studio?"/api/studio":"/api/marketplace"),{
  method:body?"POST":"GET",
  headers:{origin,cookie,"content-type":"application/json","x-rk-studio":"1","x-prestore-marketplace":"1"},
  body:body?JSON.stringify(body):undefined,
 }));
 assert.equal(response.status,status,(await response.clone().text()).slice(0,300));
 const data=await response.json();
 const auth=response.headers.get("set-cookie");
 if(auth)data.cookie=auth.split(";")[0];
 return data;
}
test("marketplace seller IDs, moderation, uploads, commission splits and refunds",async()=>{
 const admin=await call(studio,"",{action:"login",email:"market-owner@example.test",password:"password-market-owner-1234",code:process.env.RK_OWNER_SETUP});
 const adminCookie=admin.cookie;
 assert.equal(admin.workspace.user.role,"admin");
 const seller=await call(studio,"",{action:"register",programme:"seller",email:"seller-market@example.test",name:"Seller Market",password:"seller-password-long-12345"});
 assert.ok(seller.cookie,"seller registration must set an auth cookie");
 const sellerId=seller.workspace.user.id, sc=seller.cookie;
 const buyer=await call(studio,"",{action:"register",programme:"seller",email:"buyer-market@example.test",name:"Buyer Market",password:"buyer-password-long-12345"});
 const bc=buyer.cookie;
 assert.equal((await call(marketplace,sc)).seller,null);
 await call(marketplace,sc,{action:"sellerProduct"},403);
 await call(marketplace,sc,{action:"sellerApply",brand:"Film Creator",bio:"I make original editing presets for video creators and tutorials.",rights:true});
 const submitted=await call(marketplace,sc);
 assert.match(submitted.seller.sellerId,/^PS-[0-9A-F]{12}$/);
 assert.equal(submitted.seller.status,"pending");
 assert.equal(submitted.rate,10);
 assert.equal((await call(marketplace,bc)).seller,null);
 await call(marketplace,bc,{action:"adminRate",rate:45},403);
 await call(marketplace,bc,{action:"adminSeller",person:sellerId,status:"approved"},403);
 await call(marketplace,adminCookie,{action:"adminSeller",person:sellerId,status:"approved",note:""});
 const uploaded=await call(marketplace,sc,{action:"sellerUpload",name:"cinematic-lut-pack.zip"});
 assert.match(uploaded.path,/^assets\/[0-9a-f-]+\/cinematic-lut-pack\.zip$/);
 assert.equal(uploaded.token,"test-upload-token");
 await call(marketplace,bc,{action:"sellerProduct",name:"Stolen",description:"This file does not belong to this buyer.",kind:"LUTs",tool:"pr",price:499,file:uploaded.path,rights:true},403);
 const added=await call(marketplace,sc,{action:"sellerProduct",name:"Cinematic Film LUTs",description:"Original LUTs designed for Premiere Pro wedding and cinematic editing workflows.",kind:"LUTs",tool:"pr",price:499,file:uploaded.path,rights:true});
 const product=added.product;
 assert.equal(added.products.find(p=>p.id===product).status,"pending");
 assert.equal((await database(async db=>listings(db))).filter(p=>p.id===product).length,0);
 await call(marketplace,adminCookie,{action:"adminProduct",product,status:"approved",note:""},409);
 await call(marketplace,sc,{action:"adminProduct",product,status:"approved",scanConfirmed:true},403);
 assert.equal((await database(async db=>listings(db))).filter(p=>p.id===product).length,0);
 await call(marketplace,adminCookie,{action:"adminProduct",product,status:"approved",note:"",scanConfirmed:true});
 const available=await database(async db=>listings(db));
 const publicItem=available.find(p=>p.id===product);
 assert.equal(publicItem.sellerName,"Film Creator");
 assert.equal(publicItem.sellerOwner,publicItem.sellerId);
 assert.ok(publicItem.sellerId.startsWith("PS-"));
 assert.ok(!JSON.stringify(publicItem).includes(sellerId));
 assert.equal(publicItem.sellerPaymentReady,0);
 const c=commissionSplit(450,10);
 assert.deepEqual(c,{gross:450,commission:45,sellerAmount:405});
 await call(marketplace,adminCookie,{action:"adminRate",rate:15});
 assert.equal((await call(marketplace,sc)).rate,15);
 await database(async db=>{
  const job=randomUUID(),receipt=randomUUID();
  db.prepare("INSERT INTO jobs(id,client,title,stage,fee,original,product,finalFile,created,updated) VALUES(?,?,?,4,?,?,?,?,?,?)")
    .run(job,buyer.workspace.user.id,"Cinematic Film LUTs",450,499,product,uploaded.path,Date.now(),Date.now());
  db.prepare("INSERT INTO payments(id,job,amount,day,method,reference,created) VALUES(?,?,450,'2026-12-14','Razorpay','pay_test',?)").run(receipt,job,Date.now());
  const checkout = randomUUID();
  db.prepare("INSERT INTO pay_orders(id,client,provider,summary,amount,lines,created,state,payment,updated) VALUES(?,?,'order_test','LUT',450,'[]',?,'paid','pay_test',?)")
    .run(checkout,buyer.workspace.user.id,Date.now(),Date.now());
  db.prepare("INSERT INTO pay_lines VALUES(?,?)").run(receipt, checkout);
  recordSellerSale(db,receipt,product,sellerId,450,10);
  recordSellerSale(db,receipt,product,sellerId,450,10);
  const rows=db.prepare("SELECT * FROM seller_sales WHERE receipt=?").all(receipt);
  assert.equal(rows.length,1);
  assert.equal(rows[0].commission,45);
  assert.equal(rows[0].sellerAmount,405);
  reverseSellerSale(db,receipt);
  assert.equal(db.prepare("SELECT status FROM seller_sales WHERE receipt=?").get(receipt).status,"refunded");
 });
 const reviewUrl=origin+"/api/experience?product="+product;
 async function view(cookie="",body,qs=reviewUrl,expected=200){
   const response=await experience(new Request(qs,{
     method:body?"POST":"GET",
     headers:{origin,cookie,"content-type":"application/json","x-prestore-experience":"1"},
     body:body?JSON.stringify(body):undefined
   }));
   assert.equal(response.status,expected,(await response.clone().text()).slice(0,350));
   return response.json();
 }
 assert.equal((await view()).rating.count,0);
 await view(bc,{action:"review",product,rating:5,title:"Great editing LUTs",review:"Works beautifully in my Premiere Pro timeline with good color contrast."});
 assert.equal((await view()).rating.count,0,"unmoderated reviews must be private");
 await view(sc,{action:"review",product,rating:5,title:"Not a buyer",review:"Seller self review should never be allowed by this system."},reviewUrl,403);
 let moderation=await view(adminCookie,undefined,origin+"/api/experience?moderation=1");
 assert.equal(moderation.pending.length,1);
 await view(adminCookie,{action:"moderate",product,person:buyer.workspace.user.id,status:"published"});
 const after=await view();
 assert.equal(after.rating.count,1);
 assert.equal(after.rating.average,5);
 assert.equal(after.reviews[0].title,"Great editing LUTs");
 await view(sc,{action:"view",product,visitor:randomUUID()});
 const stats=await call(marketplace,sc);
 assert.equal(stats.analytics.products,1);
 assert.ok(stats.analytics.views30>=1);
 assert.equal(await database(async db=>sellerCanAcceptPayments(db,sellerId)),false);
 await call(marketplace,sc,{action:"sellerVerification",legalName:"Film Creator Business",businessType:"individual",consent:true});
 assert.equal((await call(marketplace,sc)).verification.status,"submitted");
 await call(marketplace,bc,{action:"adminVerification",seller:sellerId,status:"verified",note:"Checked with licensed identity partner",reference:"PROVIDER-TEST-001"},403);
 await call(marketplace,adminCookie,{action:"adminVerification",seller:sellerId,status:"verified",note:"Checked with licensed identity partner",reference:"PROVIDER-TEST-001"});
 assert.equal((await call(marketplace,sc)).verification.status,"verified");
 const paymentReady=await database(async db=>listings(db,true).find(p=>p.id===product));
 assert.equal(paymentReady.sellerPaymentReady,1);
 assert.equal("providerReference" in paymentReady,false);
 assert.equal("file" in paymentReady,false);
 assert.equal((await database(async db=>listings(db)))[0].sellerPaymentReady,0);
 const storefront=await view("",undefined,origin+"/api/experience?seller="+stats.seller.sellerId);
 assert.equal(storefront.seller.brand,"Film Creator");
 assert.equal(storefront.products.length,1);
 const demoUpload=await call(marketplace,sc,{action:"sellerDemoUpload",name:"sample.mp4"});
 assert.ok(demoUpload.path.endsWith(".mp4"));
 await call(marketplace,sc,{action:"sellerWithdraw",product});
 assert.equal((await database(async db=>listings(db))).filter(p=>p.id===product).length,0);
});
