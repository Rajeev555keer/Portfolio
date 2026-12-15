import { createFileRoute } from "@tanstack/react-router";
import { randomUUID } from "node:crypto";
import { get, head, put, del } from "@vercel/blob";
import { database } from "../server/studio-db.ts";
// Temporary Preview-only diagnostic. Does not read the customer database.
async function smoke() {
  const headers = {"Cache-Control":"private, no-store","X-Robots-Tag":"noindex"};
  if (process.env.VERCEL_ENV !== "preview" || process.env.B2_STORAGE_ENABLED !== "1" || !process.env.BLOB_STORE_ID)
    return Response.json({error:"Unavailable"},{status:404,headers});
  const path = "smoke/" + randomUUID() + ".txt";
  const checks: Record<string,boolean|string> = {};
  let phase = "put-first", wrote = false;
  try {
    const first = await put(path,"first",{access:"private",addRandomSuffix:false,allowOverwrite:false,contentType:"text/plain"});
    wrote = true;
    checks.firstEtagPresent = Boolean(first.etag);
    phase = "get-first";
    const obj = await get(path,{access:"private",useCache:false});
    if (!obj) throw Error("Test file missing after creation");
    checks.firstEtagMatch = first.etag === obj.blob.etag;
    checks.firstContentMatch = (await new Response(obj.stream).text()) === "first";
    phase = "head-first";
    const metadata = await head(path);
    checks.headEtagMatch = metadata.etag === obj.blob.etag;
    phase = "put-cas";
    const second = await put(path,"second",{access:"private",addRandomSuffix:false,allowOverwrite:true,ifMatch:obj.blob.etag,contentType:"text/plain"});
    checks.casSucceeded = Boolean(second.etag);
    phase = "get-second";
    const updated = await get(path,{access:"private",useCache:false});
    checks.updatedContents = Boolean(updated && await new Response(updated.stream).text() === "second");
    phase = "database-one-write";
    // Disposable, non-PII row in the isolated preview database for a real DB save test.
    await database(async db => {
      db.prepare("INSERT INTO attempts(bucket,hits,until) VALUES(?,1,0)").run("storage-smoke-" + randomUUID());
    });
    checks.databaseSave = true;
    return Response.json({status:"ok",checks},{headers});
  } catch (error) {
    return Response.json({status:"failed",phase,checks,cause:error instanceof Error?error.name:"unknown"},{headers});
  } finally {
    if(wrote) try {await del(path)} catch { /* avoid leaking internal file paths */ }
  }
}
export const Route=createFileRoute("/api/storage-smoke")({server:{handlers:{GET:()=>smoke()}}});
