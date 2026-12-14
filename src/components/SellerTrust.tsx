import { useEffect, useState, type FormEvent } from "react";
import { BadgeCheck, BarChart3, CircleAlert, ShieldCheck, Star, TrendingUp, Wallet } from "lucide-react";
import { money } from "@/lib/studio";
type Verification={businessType:string;status:"submitted"|"verified"|"needs_changes";note:string;submitted:number;verifiedAt:number}|null|undefined;
type Analytics={products:number;views30:number;sales:number;commissionTotal:number}|null|undefined;
type Product={id:string;name:string;views30?:number;salesCount?:number;status:string};
type Run=(body:Record<string,unknown>,message:string)=>Promise<unknown>;
export function SellerInsights({verification,analytics,products,run,busy}:{verification:Verification;analytics:Analytics;products:Product[];run:Run;busy:boolean}){
 const [name,setName]=useState("");
 const [kind,setKind]=useState("individual");
 const max=Math.max(1,...products.map(p=>p.views30||0));
 return <><section className="ps-market-panel ps-insights">
  <div className="ps-premium-section-heading"><h2><BarChart3/> Creator analytics</h2><span className="ps-premium-mark">Last 30 days</span></div>
  <div className="ps-insight-grid">
   <div><small>Product views</small><strong>{Number(analytics?.views30||0).toLocaleString("en-IN")}</strong><span>Unique daily visits</span></div>
   <div><small>Published + draft</small><strong>{Number(analytics?.products||0)}</strong><span>All listings</span></div>
   <div><small>Verified sales</small><strong>{Number(analytics?.sales||0)}</strong><span>Non-refunded</span></div>
   <div><small>PreStore fee collected</small><strong>{money(Number(analytics?.commissionTotal||0))}</strong><span>Recorded ledger</span></div>
  </div>
  {products.length>0&&<div className="ps-insight-bars">{products.slice(0,8).map(p=><div key={p.id}><div><strong>{p.name}</strong><span>{p.views30||0} views · {p.salesCount||0} sales</span></div><div className="ps-insight-track"><span style={{width:Math.max(2,((p.views30||0)/max)*100)+"%"}}/></div></div>)}</div>}
  <p className="ps-premium-note">Views count anonymous, deduplicated product opens per day. No fake sales or estimated income. Conversion rates require real checkout data.</p>
 </section>
 <section className="ps-market-panel">
  <h2><ShieldCheck/> Seller identity review</h2>
  <p>Seller account approval and identity/payment verification are separate. Submit basic legal details; do not upload ID cards, bank information or passwords here.</p>
  <span className={"ps-market-status "+(verification?.status==="verified"?"approved":"pending")}>{verification?.status==="verified"?"Provider verification recorded":verification?.status==="submitted"?"Verification submitted":verification?.status==="needs_changes"?"Changes requested":"Not submitted"}</span>
  {verification?.note&&<p className="ps-premium-note">{verification.note}</p>}
  {(!verification||verification.status==="needs_changes")&&<form className="ps-market-form" onSubmit={e=>{e.preventDefault();void run({action:"sellerVerification",legalName:name,businessType:kind,consent:true},"Verification request submitted for external checks.")}}>
    <label>Legal name / registered business<input required minLength={3} maxLength={120} value={name} onChange={e=>setName(e.target.value)} autoComplete="organization"/></label>
    <label>Seller type<select value={kind} onChange={e=>setKind(e.target.value)}><option value="individual">Individual creator</option><option value="registered_business">Registered business</option></select></label>
    <p className="ps-premium-note">You consent to PreStore reviewing your application and contacting you for identity verification through an approved external provider.</p>
    <button className="ps-market-primary" disabled={busy}>Submit for verification</button>
  </form>}
  <p className="ps-premium-note">Third-party checkout and automated payouts remain unavailable until provider onboarding, verified tax/identity records and settlement policies are complete.</p>
 </section></>;
}
type Row={product:string;person:string;rating:number;title:string;body:string;productName:string;updated:number};
type AdminVerification={seller:string;sellerId:string;brand:string;legalName:string;businessType:string;status:string;note:string;submitted:number;providerReference:string};
async function requestReviews(body?:Record<string,unknown>){
 const url=body?"/api/experience":"/api/experience?moderation=1";
 const response=await fetch(url,{credentials:"same-origin",cache:"no-store",...(body?{method:"POST",headers:{"Content-Type":"application/json","X-PreStore-Experience":"1"},body:JSON.stringify(body)}:{})});
 const data=await response.json() as {pending:Row[];error?:string};
 if(!response.ok)throw Error(data.error||"Moderation unavailable.");
 return data;
}
export function SellerTrustAdmin({verifications,run,busy}:{verifications:AdminVerification[];run:Run;busy:boolean}){
 const [reviews,setReviews]=useState<Row[]>([]);
 const [error,setError]=useState("");
 const [notice,setNotice]=useState("");
 const [loading,setLoading]=useState(false);
 useEffect(()=>{let active=true;requestReviews().then(x=>{if(active)setReviews(x.pending||[])}).catch(e=>{if(active)setError(e instanceof Error?e.message:"Moderation unavailable.")});return()=>{active=false}},[]);
 async function moderate(item:Row,status:"published"|"hidden"){
  setLoading(true);setError("");setNotice("");
  try{const result=await requestReviews({action:"moderate",product:item.product,person:item.person,status});
   setReviews(result.pending||[]);setNotice(status==="published"?"Verified review published.":"Review hidden.");}
  catch(e){setError(e instanceof Error?e.message:"Moderation failed.")}
  finally{setLoading(false)}
 }
 return <>
  <section className="ps-market-panel"><h2><ShieldCheck/> External seller verification</h2>
   <p>Account approval is NOT identity verification. Mark as verified only after completing checks with your approved KYC/payment provider. Store the external provider reference, not sensitive documents.</p>
   {!verifications.length?<p>No verification submissions yet.</p>:verifications.map(v=><div className="ps-market-item" key={v.seller}><div><strong>{v.brand}</strong><small>{v.sellerId} · {v.businessType}</small><p>Legal name: {v.legalName}</p><small>Request: {v.status} {v.note?" · "+v.note:""}</small></div>
    {v.status==="submitted"&&<div className="ps-trust-admin-actions">
      <form onSubmit={e=>{e.preventDefault();const f=new FormData(e.currentTarget);void run({action:"adminVerification",seller:v.seller,status:"verified",reference:String(f.get("reference")),note:String(f.get("note"))},"External verification recorded.")}}>
       <label>Provider reference<input name="reference" required minLength={8} maxLength={120} placeholder="Verified provider ID"/></label>
       <label>Verification note<input name="note" required minLength={15} maxLength={350} placeholder="Provider, scope and completed check"/></label>
       <button disabled={busy}>Record verified</button>
      </form>
      <button disabled={busy} onClick={()=>void run({action:"adminVerification",seller:v.seller,status:"needs_changes",note:"Complete the required external provider KYC checks.",reference:""},"Requested verification changes.")}>Request changes</button>
    </div>}</div>)}
  </section>
  <section className="ps-market-panel"><h2><Star/> Verified review moderation</h2>
   <p>Review submissions are restricted to verified purchasers and remain private until approved. Do not approve spam or personal information.</p>
   {error&&<p className="ps-market-alert" role="alert"><CircleAlert/>{error}</p>}
   {notice&&<p className="ps-market-success" role="status">{notice}</p>}
   {!reviews.length?<p>No pending customer reviews.</p>:reviews.map(item=><article key={item.product+item.person} className="ps-market-item">
    <div><strong>{item.productName}</strong><small>{item.rating} / 5 stars · buyer confirmed</small><p>{item.title}</p><p>{item.body}</p></div>
    <div className="ps-market-admin-actions"><button disabled={loading} onClick={()=>void moderate(item,"published")}>Publish</button><button disabled={loading} onClick={()=>void moderate(item,"hidden")}>Hide</button></div>
   </article>)}
  </section>
 </>;
}
