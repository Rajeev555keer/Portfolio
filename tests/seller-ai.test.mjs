import assert from "node:assert/strict";
import { test } from "node:test";
import {
  inputSchema, guessCategory, smartDraft, cleanTags, suggestedRange, sanitizeAIDraft
} from "../src/lib/seller-draft.ts";
import { generateSellerDraft, suggestWithModel } from "../src/server/seller-ai.ts";

const input = {
  fileName: "Cinematic_LUT_Pack.cube", editor: "pr", brief: "Custom cinematic color looks"
};
const response = (value) => Response.json(value);
const aiData = {
  title: "Cinematic LUT Collection",
  description: "Creator-submitted color-grading LUT collection. Confirm file contents, licence and editor compatibility before purchase.",
  category: "LUTs",
  tags: ["color grading", "cinematic", "Premiere Pro"],
};

test("validates allowed file formats, editor, brief and strict JSON input", () => {
  assert.equal(inputSchema.parse(input).editor, "pr");
  for (const bad of [
    { ...input, fileName: "malware.exe" },
    { ...input, editor: "unknown" },
    { ...input, brief: "x".repeat(451) },
    { ...input, admin: true },
    { ...input, fileName: "a.zip" },
  ]) assert.equal(inputSchema.safeParse(bad).success, false);
});

test("recognizes categories and produces bounded INR starter prices", () => {
  assert.equal(guessCategory("Cinematic_LUT_Pack.cube", ""), "LUTs");
  assert.equal(guessCategory("lower_thirds.mogrt", ""), "Motion Graphics");
  assert.equal(guessCategory("color_presets.prfpset", ""), "Presets");
  assert.equal(guessCategory("stock_video.mp4", ""), "Stock Footage");
  const draft = smartDraft(input);
  assert.equal(draft.category, "LUTs");
  assert.ok(draft.title.length >= 4 && draft.title.length <= 100);
  assert.ok(draft.description.includes("Confirm compatibility"));
  assert.ok(draft.price >= draft.priceMin && draft.price <= draft.priceMax);
  assert.deepEqual(suggestedRange("LUTs").priceMin, 99);
});

test("cleans tags and limits them to eight distinct search phrases", () => {
  const tags = cleanTags(["LUTs", "luts", "cinematic!", ...Array.from({length: 20},(_,i)=>"topic"+i)]);
  assert.equal(tags.length, 8);
  assert.equal(tags[0], "luts");
  assert.ok(tags.every(x=>x.length <= 24 && !x.includes("!")));
});

test("rejects invalid or unsafe model-supplied claims", () => {
  const good = sanitizeAIDraft(aiData, input);
  assert.equal(good.category, "LUTs");
  assert.equal(good.priceMin, 99);
  assert.ok(good.tags.includes("premiere pro"));
  assert.throws(()=>sanitizeAIDraft({ ...aiData, title:"https://example.com" },input));
  assert.throws(()=>sanitizeAIDraft({ ...aiData, description:"100% compatible: guaranteed results" },input));
  assert.throws(()=>sanitizeAIDraft({ ...aiData, category:"Other" },input));
  assert.throws(()=>sanitizeAIDraft({ ...aiData, price:1 },input));
});

test("accepts free AI model and ignores model prices in favor of deterministic ranges", async () => {
  const calls=[];
  const send=async (url,init)=>{
    calls.push({url:String(url),init});
    if(String(url).endsWith("/models"))return response({
      data:[{id:"nvidia/nemotron-3.5-lightning-free",pricing:{input:"0",output:"0"}}],
    });
    return response({choices:[{finish_reason:"stop",message:{content:JSON.stringify(aiData)}}]});
  };
  const suggestion=await suggestWithModel(input,"test-only-token",send);
  assert.equal(suggestion.title,aiData.title);
  assert.equal(suggestion.category,"LUTs");
  assert.equal(suggestion.priceMin,99);
  assert.equal(calls.length,2);
  assert.equal(calls[1].init.method,"POST");
  assert.ok(JSON.parse(calls[1].init.body).messages.some(x=>x.role==="system"));
});

test("rejects paid model substitutions and malformed AI responses", async () => {
  const paid=async ()=>response({data:[{id:"nvidia/nemotron-3.5-lightning-free",pricing:{input:"1",output:"0"}}]});
  await assert.rejects(()=>suggestWithModel(input,"test-only-token",paid),/free model unavailable/);
  const malformed=async (url)=>String(url).endsWith("/models") ?
    response({data:[{id:"nvidia/nemotron-3.5-lightning-free",pricing:{input:"0",output:"0"}}]}) :
    response({choices:[{finish_reason:"stop",message:{content:"not JSON"}}]});
  await assert.rejects(()=>suggestWithModel(input,"test-only-token",malformed),/invalid JSON/);
});

test("private notes are not submitted to external model or included in fallback listing", async () => {
  const privateEmail="seller-secret@example.com";
  const result=await generateSellerDraft({...input,brief:"Please contact "+privateEmail});
  assert.equal(result.source,"starter");
  assert.equal(result.note.includes("not sent to AI"),true);
  assert.equal(result.description.includes(privateEmail),false);
});
