import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Link } from "@tanstack/react-router";
import { BadgeCheck, ChevronRight, Film, MessageSquare, ShieldCheck, Sparkles, Star, ThumbsUp } from "lucide-react";
import { money } from "@/lib/studio";
import { findPresets } from "@/lib/preset-finder";
import { freePacks } from "@/lib/free-packs";
import { software, type Pack } from "@/lib/store";

type Review={rating:number;title:string;body:string;updated:number};
type ReviewPayload={reviews:Review[];rating:{count:number;average:number};canReview:boolean;mine?:{rating:number;title:string;body:string;status:string}|null;notice?:string;error?:string};
const reviewsEndpoint="/api/experience";
async function requestReviews(product:string,body?:Record<string,unknown>):Promise<ReviewPayload>{
  const res=await fetch(body?reviewsEndpoint:reviewsEndpoint+"?product="+encodeURIComponent(product),{
    credentials:"same-origin",cache:"no-store",
    ...(body?{method:"POST",headers:{"Content-Type":"application/json","X-PreStore-Experience":"1"},body:JSON.stringify(body)}:{})
  });
  const data=await res.json() as ReviewPayload;
  if(!res.ok)throw new Error(data.error||"Unable to load reviews.");
  return data;
}
export function VerifiedReviews({product}:{product:string}){
  const [data,setData]=useState<ReviewPayload|null>(null);
  const [error,setError]=useState("");
  const [notice,setNotice]=useState("");
  const [busy,setBusy]=useState(false);
  useEffect(()=>{
    let active=true;
    requestReviews(product).then(result=>{if(active)setData(result)}).catch(e=>{if(active)setError(e instanceof Error?e.message:"Reviews unavailable.")});
    return()=>{active=false};
  },[product]);
  async function submit(e:FormEvent<HTMLFormElement>){
    e.preventDefault();
    const f=new FormData(e.currentTarget);
    setBusy(true);setError("");
    try{
      const result=await requestReviews(product,{
        action:"review",product,rating:Number(f.get("rating")),
        title:String(f.get("title")),review:String(f.get("review"))
      });
      setData(result);setNotice(result.notice||"Review sent for moderation.");
    }catch(e){setError(e instanceof Error?e.message:"Unable to submit review.")}
    finally{setBusy(false)}
  }
  return <section className="ps-premium-reviews" aria-labelledby="ps-review-heading">
    <div className="ps-premium-section-heading"><div><span className="ps-premium-eyebrow"><ShieldCheck/> PURCHASE VERIFIED</span><h2 id="ps-review-heading">Customer reviews</h2></div>
      <div className="ps-review-score"><Star/>{data?.rating.count?data.rating.average.toFixed(1):"New"}<small>{data?.rating.count?data.rating.count+" reviews":"No reviews yet"}</small></div></div>
    <p className="ps-premium-helper">Only customers with confirmed, non-refunded purchases can submit reviews. Reviews are moderated before appearing here.</p>
    {error&&<p className="ps-market-alert" role="alert">{error}</p>}
    {notice&&<p className="ps-market-success" role="status">{notice}</p>}
    {!data&&!error&&<p role="status">Loading reviews…</p>}
    {data?.reviews.map((review,i)=><article key={i} className="ps-review-card">
      <div className="ps-review-stars">{Array.from({length:5},(_,n)=><Star key={n} fill={n<review.rating?"currentColor":"none"}/>)}
      <span><BadgeCheck/> Verified purchase</span></div>
      <h3>{review.title}</h3><p>{review.body}</p>
      <small>{new Date(review.updated).toLocaleDateString("en-IN",{month:"short",year:"numeric"})}</small>
    </article>)}
    {data&&!data.reviews.length&&<div className="ps-premium-empty"><MessageSquare/><strong>No published reviews yet</strong><p>Be the first verified buyer to share a useful review.</p></div>}
    {data?.mine&&<div className="ps-review-my-status">Your review: <strong>{data.mine.status==="published"?"Published":data.mine.status==="pending"?"Pending moderation":"Not published"}</strong></div>}
    {data?.canReview&&<form className="ps-market-form ps-premium-review-form" onSubmit={submit}><h3><ThumbsUp/> Share your purchase experience</h3>
      <label>Rating<select name="rating" defaultValue="5">{[5,4,3,2,1].map(r=><option key={r} value={r}>{r} star{r!==1?"s":""}</option>)}</select></label>
      <label>Title<input required name="title" minLength={4} maxLength={90} placeholder="What did you like?"/></label>
      <label>Your experience<textarea name="review" required minLength={20} maxLength={800} rows={4} placeholder="How did the preset or plugin work in your editor?"/></label>
      <button className="ps-market-primary" disabled={busy}>{busy?"Submitting…":"Submit verified review"}</button>
    </form>}
    {!data?.canReview&&<p className="ps-premium-helper">Purchase this product and sign in to write a verified review.</p>}
  </section>;
}

export function SmartRecommendations({items,seed}:{items:Pack[];seed?:Pack}){
  const [prompt,setPrompt]=useState("");
  const [editor,setEditor]=useState<""|"pr"|"ae"|"dr"|"cc">("");
  const [free,setFree]=useState(false);
  const available=useMemo(()=>[...items,...freePacks].filter(p=>p.published||!!p.grade),[items]);
  const matched=useMemo(()=>{
    if(!prompt.trim()&&!editor&&!free){
      const seedText=seed?[seed.name,seed.kind,seed.description].join(" "):"cinematic editing LUT presets";
      const result=findPresets(available,seedText,"",false);
      return result.filter(x=>x.pack.id!==seed?.id);
    }
    return findPresets(available,prompt,editor,free).filter(x=>x.pack.id!==seed?.id);
  },[available,editor,free,prompt,seed]);
  return <section className="ps-ai-discovery" aria-labelledby="ps-ai-head">
    <div className="ps-premium-section-heading"><div><span className="ps-premium-eyebrow"><Sparkles/> SMART DISCOVERY</span><h2 id="ps-ai-head">Find your next edit</h2></div><span className="ps-premium-mark">Hindi + English</span></div>
    <p className="ps-premium-helper">Search real, available products by editing style, software and budget. Results explain why they match.</p>
    <label className="ps-ai-prompt"><Sparkles/><input aria-label="Describe the editing product you need" type="search" value={prompt} onChange={e=>setPrompt(e.target.value)} placeholder="Shaadi LUT under ₹500, cinematic, transitions…"/></label>
    <div className="ps-ai-choices"><label>Editor<select value={editor} onChange={e=>setEditor(e.target.value as typeof editor)}><option value="">All software</option>{Object.entries(software).map(([key,value])=><option key={key} value={key}>{value}</option>)}</select></label>
      <label className="ps-ai-free"><input type="checkbox" checked={free} onChange={e=>setFree(e.target.checked)}/> Free only</label></div>
    <div className="ps-ai-results">{matched.length?matched.map(({pack,why})=><Link className="ps-ai-result" key={pack.id} to={pack.grade?"/store":"/product/$productId"} params={pack.grade?undefined:{productId:pack.id}}>
      <span className="ps-ai-result-symbol"><Film/></span><span><strong>{pack.name}</strong><small>{why} · {pack.kind}</small></span>
      <span className="ps-ai-result-price">{pack.price?money(pack.price):"Free"}</span><ChevronRight/></Link>):<div className="ps-premium-empty"><Sparkles/><strong>No exact product match</strong><p>Try a different editor, budget or style. We won't invent products.</p></div>}</div>
    <small className="ps-premium-note">Recommendations use transparent on-device text matching—not generated products or fabricated ratings.</small>
  </section>;
}
