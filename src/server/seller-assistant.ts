import { parseFields, readBytes, sameOrigin } from "./request-safety.ts";
import { z } from "zod";
import { sellerSession } from "./seller-otp.ts";
import { database, StudioError } from "./studio-db.ts";
import { generateSellerDraft } from "./seller-ai.ts";
import { inputSchema } from "../lib/seller-draft.ts";

const headers={ "Cache-Control":"private, no-store", "X-Content-Type-Options":"nosniff", "X-Robots-Tag":"noindex" };
const reply=(data:unknown,status=200)=>Response.json(data,{status,headers});
export async function sellerAssistant(req:Request){
 try{
  sameOrigin(req, "x-prestore-seller-ai");
  const input = inputSchema.parse(parseFields(await readBytes(req, 4000)));
  const counted=await database(db=>{
   const user=sellerSession(db,req);
   if(!user.canUpload) throw new StudioError("Verify by OTP or wait for seller approval.",403);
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
