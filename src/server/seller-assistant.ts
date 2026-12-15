import { z } from "zod";
import { authorize } from "./studio-auth.ts";
import { database, StudioError } from "./studio-db.ts";
import { generateSellerDraft } from "./seller-ai.ts";
import { inputSchema } from "../lib/seller-draft.ts";

const headers={ "Cache-Control":"private, no-store", "X-Content-Type-Options":"nosniff", "X-Robots-Tag":"noindex" };
const reply=(data:unknown,status=200)=>Response.json(data,{status,headers});
export async function sellerAssistant(req:Request){
 try{
  const url=new URL(req.url);
  const origin=req.headers.get("origin");
  if(req.method!=="POST" || origin!==url.origin ||
   req.headers.get("x-prestore-seller-ai")!=="1" ||
   !req.headers.get("content-type")?.startsWith("application/json"))
   return reply({error:"Invalid request."},403);
  if(Number(req.headers.get("content-length")??0)>4000) return reply({error:"Input too large."},413);
  const text=await req.text();
  if(text.length>4000) return reply({error:"Input too large."},413);
  const input=inputSchema.parse(JSON.parse(text));
  const counted=await database(db=>{
   const user=authorize(db,req);
   if(user.role!=="client" || !db.prepare(
      "SELECT 1 FROM sellers WHERE person=? AND status='approved'"
     ).get(user.id)) throw new StudioError("Approved seller account required.",403);
   const day=new Date().toISOString().slice(0,10);
   const count=Number(db.prepare("SELECT uses FROM seller_ai_daily WHERE seller=? AND day=?").get(user.id,day)?.uses??0);
   if(count>=8)throw new StudioError("Daily limit reached. You can still create listings manually.",429);
   db.prepare("INSERT INTO seller_ai_daily(seller,day,uses) VALUES(?,?,1) ON CONFLICT(seller,day) DO UPDATE SET uses=uses+1").run(user.id,day);
   db.prepare("DELETE FROM seller_ai_daily WHERE day<?").run(new Date(Date.now()-7*86400000).toISOString().slice(0,10));
   return Promise.resolve({remaining:7-count});
  });
  const suggestion=await generateSellerDraft(input);
  return reply({suggestion,remaining:counted.remaining});
 }catch(e){
  if(e instanceof StudioError) return reply({error:e.message},e.status);
  if(e instanceof z.ZodError || e instanceof SyntaxError) return reply({error:"Enter a filename and optional product details."},400);
  console.error("Seller AI unavailable",e instanceof Error?e.name:"unknown");
  return reply({error:"Unable to prepare suggestions. You can fill the form manually."},503);
 }
}
