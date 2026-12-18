import { SellerAvatar } from "./SellerAvatar";
import { useEffect, useState } from "react";
import { Link, useParams } from "@tanstack/react-router";
import { ArrowLeft, Film, Package, ShieldCheck, Star, Store } from "lucide-react";
import { money } from "@/lib/studio";
type Product={id:string;name:string;kind:string;tool:string;price:number;description:string;demo:number;ratingCount:number;avgRating:number};
type Data={seller:{sellerId:string;brand:string;bio:string;avatar:string;joined:number;reviewStatus:string};products:Product[];error?:string};
export default function CreatorStorefront(){
 const {sellerId}=useParams({from:"/creator/$sellerId"});
 const [data,setData]=useState<Data|null>(null);
 const [error,setError]=useState("");
 useEffect(()=>{
  let active=true;
  setData(null);setError("");
  fetch("/api/experience?seller="+encodeURIComponent(sellerId),{credentials:"same-origin",cache:"no-store"})
   .then(async response=>{const result:Data=await response.json();if(!response.ok)throw Error(result.error||"Creator unavailable.");return result})
   .then(result=>{if(active)setData(result)}).catch(e=>{if(active)setError(e instanceof Error?e.message:"Creator unavailable.")});
  return()=>{active=false};
 },[sellerId]);
 return <main className="app-page ps-creator-storefront">
  <Link className="ps-creator-back" to="/marketplace"><ArrowLeft/> Seller Marketplace</Link>
  {error&&<p className="ps-market-alert" role="alert">{error}</p>}
  {!data&&!error&&<p role="status">Opening creator storefront…</p>}
  {data&&<><div className="ps-creator-cover"><span><Store/> PRESTORE CREATORS</span><div className="ps-creator-avatar"><SellerAvatar seller={data.seller}/></div></div>
   <header className="ps-creator-profile"><p className="ps-premium-eyebrow"><ShieldCheck/> {data.seller.reviewStatus}</p><h1>{data.seller.brand}</h1>
   {data.seller.bio&&<p className="ps-shop-bio">{data.seller.bio}</p>}<div className="ps-creator-meta"><span><Package/> {data.products.length} live products</span><span>Seller ID {data.seller.sellerId}</span></div>
   <p className="ps-premium-note">Creators publish their own listings. Contact verification is separate from identity and payment checks.</p></header>
   <section className="ps-creator-products"><h2>Products by {data.seller.brand}</h2>
   {data.products.length?data.products.map(p=><Link to="/product/$productId" params={{productId:p.id}} key={p.id} className="ps-creator-product">
    <div className="ps-creator-product-icon"><Film/></div><div><strong>{p.name}</strong><small>{p.kind} · {p.description.slice(0,105)}</small><span>{p.ratingCount>0?<><Star/> {p.avgRating} ({p.ratingCount} reviews)</>:"New product · No reviews yet"}</span></div><b>{money(p.price)}</b>
   </Link>):<p>No published products yet.</p>}</section>
  </>}
 </main>;
}
