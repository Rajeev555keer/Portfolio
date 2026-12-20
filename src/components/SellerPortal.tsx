import { SellerAvatar } from "@/components/SellerAvatar";
import { SellerProfileEditor } from "@/components/SellerProfileEditor";
import type { SellerProfile } from "@/lib/seller-profile";
import { GoogleSignIn } from "./studio/GoogleSignIn";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link } from "@tanstack/react-router";
import { ArrowLeft, ArrowRight, Sparkles, BadgeCheck, CircleAlert, CircleCheck, Download, Eye, EyeOff, FileUp, Package, RefreshCw, ShieldCheck, ShoppingBag, Store, Wallet } from "lucide-react";
import { usePreferences } from "@/lib/app-preferences";
import { LanguageToggle } from "./AppSettings";
import { tr } from "@/lib/prestore-i18n";
import { announceAccountChange, requestStudio } from "@/lib/studio-api";
import { money } from "@/lib/studio";
import SellerOtp from "./SellerOtp";
import { SellerInsights, SellerTrustAdmin } from "./SellerTrust";
import type { SellerDraft } from "@/lib/seller-draft";

type Seller = SellerProfile & { status:"pending"|"approved"|"rejected"|"suspended"; note:string };
type SellerProduct = { id:string; active:number; name:string; description:string; kind:string; tool:string; price:number; status:string; note:string; views30?:number; salesCount?:number };
type SellerSale = {receipt:string; name:string; gross:number; rate:number; commission:number; sellerAmount:number; status:string; payoutReference:string; settled:number};
type SellerApplication = { person:string; sellerId:string;brand:string;bio:string;status:string;note:string;email:string;name:string };
type ReviewProduct = { product:string; seller:string;name:string;brand:string;description:string;kind:string;tool:string;price:number;status:string;note:string };
type AdminSale = {receipt:string;seller:string;product:string;brand:string;name:string;gross:number;commission:number;sellerAmount:number;status:string;settled:number;orderState:string};
type MarketState = {
  user:null|{id:string;role:"admin"|"client";name:string;email:string;canUpload:boolean;canPublish:boolean;canCreateSeller:boolean};
  otpChannels:("email"|"sms")[];
  smsTrial?:boolean;
  googleEnabled?:boolean;
  rate:number;
  smallUploadLimit?:number;
  seller?:Seller|null;
  verification?:{businessType:string;status:"submitted"|"verified"|"needs_changes";note:string;submitted:number;verifiedAt:number}|null;
  analytics?:{products:number;views30:number;sales:number;commissionTotal:number}|null;
  products?:SellerProduct[];
  sales?:SellerSale[];
  admin?:{sellers:SellerApplication[];products:ReviewProduct[];sales:AdminSale[];verifications:{seller:string;sellerId:string;brand:string;legalName:string;businessType:string;status:string;note:string;submitted:number;providerReference:string}[]};
  published?:boolean;product?:string;token?:string;path?:string;type?:string;reviewUrl?:string;uploadUrl?:string;storage?:string;
  error?:string;
};
const kinds = ["Plugin","Presets","LUTs","Templates","Transitions","Overlays","Motion Graphics","Sound Effects","Fonts","Stock Footage"];
const editorLabels:{[k:string]:string}={pr:"Premiere Pro",ae:"After Effects",dr:"DaVinci Resolve",cc:"CapCut"};
const fields:{[k:string]:string}={pending:"Pending review",approved:"Approved",rejected:"Rejected",suspended:"Suspended",withdrawn:"Withdrawn",refunded:"Refunded",earned:"Earned"};
const endpoint="/api/marketplace";
async function send(body?:Record<string,unknown>):Promise<MarketState> {
  const response=await fetch(endpoint,{
    cache:"no-store", credentials:"same-origin",
    ...(body?{method:"POST",headers:{"Content-Type":"application/json","X-PreStore-Marketplace":"1"},body:JSON.stringify(body)}:{})
  });
  const data:MarketState=await response.json();
  if(!response.ok)throw new Error(data.error||"Unable to open seller marketplace.");
  return data;
}
export default function SellerPortal(){
  const { language } = usePreferences();
  const [reviewedProduct,setReviewedProduct]=useState("");
  const [passwordMode,setPasswordMode] = useState(false);
  const [showPassword,setShowPassword] = useState(false);
  const [data,setData]=useState<MarketState|null>(null);
  const [error,setError]=useState("");
  const [notice,setNotice]=useState("");
  const [busy,setBusy]=useState(false);
  const [progress,setProgress]=useState(0);
  const [file,setFile]=useState<File|null>(null);
  const [demo,setDemo]=useState<File|null>(null);
  const [register,setRegister]=useState(false);
  const [rateInput,setRateInput]=useState("10");
  const [aiBusy,setAiBusy]=useState(false);
  const [aiMessage,setAiMessage]=useState("");
  const [aiRange,setAiRange]=useState<{min:number;max:number}|null>(null);
  const productForm=useRef<HTMLFormElement>(null);
  const active=useRef(true);
  const fieldFile=useRef<HTMLInputElement>(null);
  const feedback=useRef<HTMLParagraphElement>(null);
  useEffect(()=>{
    if(error||notice)feedback.current?.scrollIntoView({block:"nearest"});
  },[error,notice]);
  useEffect(()=>{
    active.current=true;
    void reload();
    const refreshAccount=(event:StorageEvent)=>{
      if(event.key==="rk.account.changed")window.location.reload();
    };
    window.addEventListener("storage",refreshAccount);
    return()=>{
      active.current=false;
      window.removeEventListener("storage",refreshAccount);
    };
  },[]);
  async function reload(){
    try{const result=await send();if(active.current){setData(result);setRateInput(String(result.rate));setError("")}}
    catch(e){if(active.current)setError(e instanceof Error?e.message:"Unable to load seller dashboard.")}
  }
  async function run(body:Record<string,unknown>,message:string){
    setBusy(true);setError("");setNotice("");
    try{const result=await send(body);setData(result);setRateInput(String(result.rate));setNotice(message);return result}
    catch(e){setError(e instanceof Error?e.message:"Action failed.");return null}
    finally{setBusy(false)}
  }
  async function changedAccount(){
    setReviewedProduct("");
    announceAccountChange();
    setRegister(false);setShowPassword(false);setPasswordMode(false);setNotice("");
    await reload();
  }
  async function signOut(){
    setBusy(true);
    try{
      await requestStudio({action:"logout"});
      setFile(null);setDemo(null);setProgress(0);setAiMessage("");setAiRange(null);
      setData(null);await changedAccount();
    }catch{setError(language==="hi"?"लॉगआउट नहीं हो पाया।":"Unable to sign out.")}
    finally{setBusy(false)}
  }
  function handleAccount(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    if(busy)return;
    const form=new FormData(event.currentTarget);
    const password=String(form.get("password")??"");
    if(password.length<12||password.length>160){
      setError(tr(language,"sellerPasswordLength"));
      return;
    }
    if(register && form.get("password")!==form.get("confirmPassword")){
      setError(tr(language,"sellerMismatch"));
      return;
    }
    setBusy(true);setError("");
    requestStudio({
      action:register?"register":"login",programme:"seller",
      ...(register?{name:form.get("name")}:{}),email:String(form.get("email")??"").trim(),password
    }).then(async result=>{
      if(!result.workspace)throw new Error("Unable to sign in.");
      await changedAccount();
    }).catch(e=>setError(e instanceof Error&&e.message!=="Check the form fields and try again."
      ? e.message:tr(language,"sellerCheckAccount")))
      .finally(()=>setBusy(false));
  }
  async function suggestProduct(selectedFile:File|null=file){
    if(!selectedFile){setError("Select your product file before generating suggestions.");return}
    const form=productForm.current;
    if(!form)return;
    const fields=new FormData(form);
    setAiBusy(true);setAiMessage("");setAiRange(null);setError("");
    try{
      const response=await fetch("/api/seller-assistant",{
        method:"POST",credentials:"same-origin",cache:"no-store",
        headers:{"Content-Type":"application/json","X-PreStore-Seller-AI":"1"},
        body:JSON.stringify({fileName:selectedFile.name,editor:fields.get("tool"),brief:fields.get("aiBrief")||""}),
      });
      const result: {suggestion?:SellerDraft;source?:string;remaining?:number;error?:string} = await response.json();
      if(!response.ok || !result.suggestion)throw Error(result.error||"Unable to generate a draft.");
      const draft=result.suggestion;
      (form.elements.namedItem("name") as HTMLInputElement).value=draft.title;
      (form.elements.namedItem("description") as HTMLTextAreaElement).value=draft.description;
      (form.elements.namedItem("kind") as HTMLSelectElement).value=draft.category;
      (form.elements.namedItem("price") as HTMLInputElement).value=String(draft.price);
      (form.elements.namedItem("tags") as HTMLInputElement).value=draft.tags.join(", ");
      setAiRange({min:draft.priceMin,max:draft.priceMax});
      setAiMessage(tr(language,"sellerAiSuccess")+" "+(result.remaining!==undefined?result.remaining+" "+tr(language,"sellerAiRemaining")+".":""));
    }catch(e){setError(e instanceof Error?e.message:"AI suggestions are unavailable. Enter details manually.")}
    finally{setAiBusy(false)}
  }
  function uploadPrivateFile(selectedFile:File,uploadUrl?:string){
    return new Promise<string>((resolve,reject)=>{
      const xhr=new XMLHttpRequest();
      xhr.open(uploadUrl?"PUT":"POST",uploadUrl||endpoint);
      xhr.setRequestHeader("Content-Type","application/octet-stream");
      if(!uploadUrl){
        xhr.setRequestHeader("X-PreStore-Marketplace","1");
        xhr.setRequestHeader("X-PreStore-Filename",encodeURIComponent(selectedFile.name));
        xhr.responseType="json";
      }
      xhr.upload.onprogress=(event)=>{if(event.lengthComputable)setProgress(Math.round(event.loaded/event.total*100))};
      xhr.onerror=xhr.onabort=()=>reject(Error(tr(language,"sellerUploadFailed")));
      xhr.onload=()=>{
        if(xhr.status<200||xhr.status>=300){
          reject(Error((!uploadUrl&&xhr.response?.error)||tr(language,"sellerUploadFailed")));
        }else if(uploadUrl)resolve("");
        else if(typeof xhr.response?.path==="string"&&xhr.response.path.startsWith("b2:"))resolve(xhr.response.path);
        else reject(Error(tr(language,"sellerUploadFailed")));
      };
      xhr.send(selectedFile);
    });
  }
  async function uploadProductFile(selected:File){
    if(selected.size<=(data?.smallUploadLimit??0))return uploadPrivateFile(selected);
    const session=await send({action:"sellerUpload",name:selected.name,size:selected.size});
    if(!session.path)throw new Error("Upload permission was not issued.");
    if(session.storage==="b2" && session.uploadUrl){
      await uploadPrivateFile(selected,session.uploadUrl);
    }else if(session.token && session.storage!=="b2"){
      const {put}=await import("@vercel/blob/client");
      await put(session.path,selected,{
        access:"private",token:session.token,contentType:"application/octet-stream",
        multipart:selected.size>5*1024*1024,
        onUploadProgress:p=>setProgress(Math.round(p.percentage))
      });
    }else throw Error("Invalid private cloud upload permission.");
    return session.path;
  }
  async function createProduct(e:FormEvent<HTMLFormElement>){
    e.preventDefault();
    if(!file){setError("Choose a real editing product file before submitting.");return}
    const formElement=e.currentTarget;
    const form=new FormData(formElement);
    setBusy(true);setError("");setNotice("");setProgress(0);
    try{
      if(file.size>200*1024*1024||file.size===0)throw new Error("Choose a file between 1 byte and 200 MB.");
      if(demo&&(demo.size>30*1024*1024 || demo.size===0))throw new Error("Demo video must be under 30 MB.");
      const path=await uploadProductFile(file);
      let demoPath="";
      if(demo){
        const video=await send({action:"sellerDemoUpload",name:demo.name});
        if(!video.token||!video.path||!video.type)throw new Error("Demo upload permission unavailable.");
        const { put } = await import("@vercel/blob/client");
        await put(video.path,demo,{access:"private",token:video.token,contentType:video.type,multipart:demo.size>5*1024*1024});
        demoPath=video.path;
      }
      const created=await send({
        action:"sellerProduct",publishNow:data?.user?.canPublish===true,demo:demoPath, name:form.get("name"),description:form.get("description"),
        kind:form.get("kind"),tool:form.get("tool"),price:Number(form.get("price")),
        tags:String(form.get("tags")||"").split(",").map(x=>x.trim()).filter(Boolean),
        file:path,rights:form.get("rights")==="on"
      });
      setData(created);setNotice(tr(language,created.published?"sellerPublished":"sellerUploadNotice"));
      setFile(null);setDemo(null);setProgress(0);setAiMessage("");setAiRange(null);formElement.reset();
      if(fieldFile.current)fieldFile.current.value="";
    }catch(err){setProgress(0);setError(err instanceof Error?err.message:tr(language,"sellerUploadFailed"))}
    finally{setBusy(false)}
  }
  const seller=data?.seller,admin=data?.admin;
  const saleRows=data?.sales??[];
  const earnings=saleRows.filter(s=>s.status==="earned").reduce((sum,s)=>sum+s.sellerAmount,0);
  const settled=saleRows.filter(s=>s.status==="earned"&&s.settled).reduce((sum,s)=>sum+s.sellerAmount,0);
  return <main className="app-page ps-seller">
    <div className="ps-seller-top"><Link to="/marketplace"><ArrowLeft/> {tr(language,"sellerBack")}</Link><div className="ps-seller-toolbar"><LanguageToggle /><button type="button" onClick={()=>void reload()} aria-label={tr(language,"sellerRefresh")}><RefreshCw/></button></div></div>
    <header className="ps-market-head ps-seller-glass-header"><span className="ps-market-eyebrow"><Store/> {tr(language,"sellerEyebrow")}</span><h1>{tr(language,admin?"sellerAdminTitle":"sellerSellTitle")}</h1>
      <p>{tr(language,admin?"sellerAdminSubtitle":"sellerSellSubtitle")}</p></header>
    <div className="ps-market-split"><span><ShieldCheck/> {tr(language,"sellerTrust")}</span><span><Wallet/> {data?data.rate:10}% {tr(language,"sellerCommission")}</span></div>
    {error?<p ref={feedback} className="ps-market-alert" role="alert"><CircleAlert/>{error}</p>
      :notice&&<p ref={feedback} className="ps-market-success" role="status"><CircleCheck/>{notice}</p>}
    {!data&&!error&&<p role="status">{tr(language,"sellerLoading")}</p>}
    {data&&!data.user&&<>
      {data.googleEnabled&&<GoogleSignIn disabled={busy} onBusy={setBusy} onVerified={changedAccount}/>}
      {!passwordMode&&<SellerOtp disabled={busy} onBusy={setBusy} channels={data.otpChannels??[]} smsTrial={data.smsTrial} onVerified={changedAccount}/>}
      {!!data.otpChannels?.length&&<button type="button" className="ps-otp-link" disabled={busy}
        onClick={()=>{setPasswordMode(v=>!v);setShowPassword(false);setError("")}}>
        {passwordMode?(language==="hi"?"OTP से लॉगिन करें":"Use OTP instead"):(language==="hi"?"पासवर्ड से लॉगिन करें या अकाउंट बनाएं":"Sign in or register with a password")}
      </button>}
    </>}
    {data&&!data.user&&(passwordMode||!data.otpChannels?.length)&&<section className="ps-market-panel">
      <h2>{tr(language,"sellerAuthTitle")}</h2><p>{tr(language,"sellerAuthDescription")}</p>
      <div className="ps-market-buttons" role="group" aria-label={tr(language,"sellerAuthTitle")}><button type="button" aria-pressed={!register} onClick={()=>{setRegister(false);setShowPassword(false);setError("");}}>{tr(language,"sellerSignIn")}</button><button type="button" aria-pressed={register} onClick={()=>{setRegister(true);setShowPassword(false);setError("");}}>{tr(language,"sellerCreateAccount")}</button></div>
      <form onSubmit={handleAccount} className="ps-market-form">
        {register&&<label>{tr(language,"sellerName")}<input name="name" required minLength={2} maxLength={90} autoComplete="name"/></label>}
        <label>{tr(language,"sellerEmail")}<input name="email" type="email" inputMode="email" required maxLength={180} autoComplete="email"/></label>
        <label>{tr(language,"sellerPassword")}<span className="ps-password-row"><input name="password" type={showPassword?"text":"password"} required minLength={12} maxLength={160} autoComplete={register?"new-password":"current-password"}/><button type="button" aria-label={tr(language,showPassword?"sellerHidePassword":"sellerShowPassword")} aria-pressed={showPassword} onClick={()=>setShowPassword(v=>!v)}>{showPassword?<EyeOff/>:<Eye/>}</button></span></label>
        {register&&<><label>{tr(language,"sellerConfirmPassword")}<input name="confirmPassword" type={showPassword?"text":"password"} required minLength={12} maxLength={160} autoComplete="new-password"/></label><p className="ps-market-note">{tr(language,"sellerPassHint")}</p></>}
        <button disabled={busy} className="ps-market-primary">{busy?tr(language,"sellerWorking"):tr(language,register?"sellerCreateLogin":"sellerSignIn")}</button>
      </form><p className="ps-market-note">{tr(language,"sellerAccountNote")}</p>
    </section>}
    {data?.user?.role==="client"&&<div className="ps-otp-links">
      <small>{language==="hi"?"सेलर अकाउंट":"Seller account"}</small>
      <button type="button" disabled={busy||aiBusy} onClick={()=>void signOut()}>{language==="hi"?"लॉगआउट":"Sign out"}</button>
    </div>}
    {data?.user?.role==="client"&&!data.user.canPublish&&!data.user.canCreateSeller&&(!seller||seller.status==="pending"||seller.status==="approved")&&
      <SellerOtp key={data.user.id} current={data.user.email} channels={data.otpChannels??[]} smsTrial={data.smsTrial} onVerified={changedAccount}/>}
    {data?.user?.canCreateSeller&&!seller&&<section className="ps-market-panel">
      <h2>{language==="hi"?"अपनी सेलर ID बनाएं":"Create your Seller ID"}</h2>
      <p>{language==="hi"?"आपका OTP वेरिफ़ाई हो चुका है। इसी अकाउंट से प्रोडक्ट पब्लिश कर सकते हैं।":"Your OTP is verified. Use this account to publish your products."}</p>
      <form className="ps-market-form" onSubmit={e=>{
        e.preventDefault();
        void run({action:"openSeller",brand:new FormData(e.currentTarget).get("brand")},language==="hi"?"सेलर ID बन गई।":"Seller ID created.");
      }}>
        <label>{language==="hi"?"स्टोर का नाम (वैकल्पिक)":"Shop name (optional)"}<input name="brand" minLength={3} maxLength={65} autoComplete="organization" placeholder={tr(language,"sellerBrandHint")}/></label>
        <button className="ps-market-primary" disabled={busy}>{language==="hi"?"सेलर ID बनाएं":"Create Seller ID"} <ArrowRight/></button>
      </form>
    </section>}
    {data?.user?.role==="client"&&!data.user.canCreateSeller&&!seller&&<section className="ps-market-panel"><h2>{tr(language,"sellerApplyTitle")}</h2>
      <p>{tr(language,"sellerApplyDescription")}</p>
      <form className="ps-market-form" onSubmit={e=>{e.preventDefault();const f=new FormData(e.currentTarget);void run({action:"sellerApply",brand:f.get("brand"),bio:f.get("bio"),rights:f.get("rights")==="on"},tr(language,"sellerApplicationSent"))}}>
        <label>{tr(language,"sellerBrand")}<input name="brand" required minLength={3} maxLength={65} placeholder={tr(language,"sellerBrandHint")}/></label>
        <label>{tr(language,"sellerAbout")}<textarea name="bio" required minLength={20} maxLength={500} rows={4} placeholder={tr(language,"sellerBioHint")}/></label>
        <label className="ps-market-check"><input name="rights" type="checkbox" required/> {tr(language,"sellerRights")}</label>
        <button className="ps-market-primary" disabled={busy}>{tr(language,"sellerApplyButton")}</button>
      </form>
    </section>}
    {seller&&<><section className="ps-market-panel">
      <div className="ps-seller-identity"><div className="ps-shop-heading"><SellerAvatar seller={seller}/><div><h2>{seller.brand}</h2><small>{tr(language,"sellerYourId")} · {seller.sellerId}</small></div></div>
        <span className={"ps-market-status "+(data.user?.canPublish?"approved":seller.status)}>{data.user?.canPublish?tr(language,"sellerVerified"):language==="hi"?({pending:"समीक्षा जारी",approved:"मंज़ूर",rejected:"अस्वीकृत",suspended:"निलंबित"})[seller.status]:fields[seller.status]||seller.status}</span></div>
      {seller.bio&&<p className="ps-shop-bio">{seller.bio}</p>}
      <SellerProfileEditor key={seller.sellerId} seller={seller} disabled={busy||aiBusy}
        onSaved={next=>setData(current=>current?.seller?.sellerId===next.sellerId?{...current,seller:{...current.seller,...next}}:current)}/>
      {seller.note&&<p className="ps-market-note">Admin feedback: {seller.note}</p>}
      {(data.user?.canPublish||seller.status==="pending")&&<p>{tr(language,data.user?.canPublish?"sellerPendingUpload":"sellerPending")}</p>}
      {seller.status==="rejected"&&<p>{tr(language,"sellerRejected")}</p>}
      {seller.status==="suspended"&&<p>{tr(language,"sellerSuspended")}</p>}
    </section>
    {data.user?.canUpload&&<section className="ps-market-panel"><h2><FileUp/> {tr(language,"sellerUploadTitle")}</h2>
      <p>{tr(language,data.user.canPublish?"sellerPublishInfo":"sellerUploadDescription")} ({data.rate}% {tr(language,"sellerCommission")})</p>
      <form ref={productForm} className="ps-market-form" onSubmit={e=>void createProduct(e)}>
        <div className="ps-seller-step"><span>01</span><strong>{tr(language,"sellerStepFile")}</strong></div>
        <label className="ps-seller-file-field">{tr(language,"sellerFileLabel")}<input type="file" ref={fieldFile} disabled={busy||aiBusy} required accept=".zip,.rar,.7z,.cube,.prfpset,.mogrt,.ffx,.drfx,.pdf,.mp4,.webm,.mov" onChange={e=>{const picked=e.target.files?.[0]??null;setFile(picked);setAiRange(null);setAiMessage("");if(picked)void suggestProduct(picked)}}/>{file&&<span className="ps-selected-file" role="status">{tr(language,"sellerFileReady")}: {file.name} · {file.size<1024?file.size+" B":file.size<1024*1024?Math.ceil(file.size/1024)+" KB":(file.size/1024/1024).toFixed(1)+" MB"}</span>}</label>
        <div className="ps-market-panel ps-seller-ai-panel">
          <div className="ps-ai-glass-heading">
            <span className="ps-ai-glass-icon"><Sparkles aria-hidden="true" /></span>
            <div><h3>AI Seller Assistant</h3><small>Smart product draft</small></div>
            <span className="ps-ai-glass-label">AI</span>
          </div>
          <p className="ps-market-note">{tr(language,"sellerAiDescription")}</p><label>{tr(language,"sellerAiNotes")}<textarea name="aiBrief" maxLength={450} rows={3} placeholder={tr(language,"sellerBriefHint")}/></label>
          <button type="button" className="ps-ai-glass-action" disabled={busy||aiBusy||!file} onClick={()=>void suggestProduct()}><Sparkles aria-hidden="true"/>{tr(language,aiBusy?"sellerAiGenerating":"sellerAiGenerate")}</button>
          {aiRange&&<p role="status">{tr(language,"sellerAiPrice")}: {money(aiRange.min)}–{money(aiRange.max)}. {tr(language,"sellerAiNote")}</p>}
          {aiMessage&&<p role="status" className="ps-market-success">{aiMessage}</p>}
        </div>
        <div className="ps-seller-step"><span>02</span><strong>{tr(language,"sellerStepReview")}</strong></div>
        <label>{tr(language,"sellerProductName")}<input name="name" required minLength={4} maxLength={100} placeholder="Cinematic LUT Pack"/></label>
        <label>{tr(language,"sellerDescription")}<textarea name="description" required minLength={30} maxLength={1000} rows={4} placeholder={tr(language,"sellerDescriptionHint")}/></label>
        <div className="ps-market-columns"><label>{tr(language,"sellerCategory")}<select name="kind">{kinds.map(k=><option key={k} value={k}>{k}</option>)}</select></label>
        <label>{tr(language,"sellerEditor")}<select name="tool">{Object.entries(editorLabels).map(([key,label])=><option value={key} key={key}>{label}</option>)}</select></label></div>
        <label>{tr(language,"sellerPrice")}<input type="number" name="price" min="29" max="50000" step="1" required defaultValue={499}/></label>
        <label>{tr(language,"sellerTags")}<input name="tags" maxLength={240} placeholder="cinematic, color grading, reels"/></label>
        <label>{tr(language,"sellerDemo")}<input type="file" disabled={busy} accept=".mp4,.webm,video/mp4,video/webm" onChange={e=>setDemo(e.target.files?.[0]??null)}/></label>
        {progress>0&&<div className="ps-upload-progress" role="status"><span>{progress===100?tr(language,"sellerSaving"):tr(language,"sellerUploadProgress")+" "+progress+"%"}</span><progress value={progress} max={100}/></div>}
        <label className="ps-market-check"><input type="checkbox" name="rights" required/> {tr(language,"sellerProductRights")}</label>
        <button className="ps-market-primary" disabled={busy||aiBusy||!file}>{tr(language,busy?"sellerSaving":data.user.canPublish?"sellerPublish":"sellerSubmit")}<ArrowRight/></button>
      </form></section>}
    <SellerInsights verification={data?.verification} analytics={data?.analytics} products={data?.products??[]} run={run} busy={busy}/>
    <div className="ps-market-stats"><div><small>Earned (all verified sales)</small><strong>{money(earnings)}</strong></div><div><small>Marked externally paid</small><strong>{money(settled)}</strong></div><div><small>Unsettled</small><strong>{money(earnings-settled)}</strong></div></div>
    <section className="ps-market-panel"><h2><Package/> {tr(language,"sellerProductList")}</h2>
      {!(data.products??[]).length?<p>{tr(language,"sellerNoProducts")}</p>:
      (data.products??[]).map(p=><article className="ps-market-item" key={p.id}><div>{p.status==="approved"&&!!p.active?<Link to="/product/$productId" params={{productId:p.id}}><strong>{p.name} ↗</strong></Link>:<strong>{p.name}</strong>}<p>{editorLabels[p.tool]||p.tool} · {p.kind} · {money(p.price)}</p>{p.note&&<small>{p.note}</small>}</div>
        <div><span className={"ps-market-status "+p.status}>{p.status==="approved"?tr(language,p.active?"sellerLive":"sellerHidden"):fields[p.status]||p.status}</span>{data.user?.canUpload&&(p.status==="approved"||p.status==="pending")&&<button type="button" disabled={busy} onClick={()=>void run({action:"sellerWithdraw",product:p.id},"Product withdrawn from marketplace.")}>Withdraw</button>}</div></article>)}</section>
    <section className="ps-market-panel"><h2><Wallet/> {tr(language,"sellerEarnings")}</h2>
      <p>Commission is calculated on the final discounted purchase price. This is a ledger—not an automatic payout. Refunds reverse earnings.</p>
      {!saleRows.length?<p>No verified sales yet.</p>:saleRows.map(s=><div className="ps-market-item" key={s.receipt}><div><strong>{s.name}</strong><p>Sale {money(s.gross)} · Commission ({s.rate}%) {money(s.commission)}</p><small>{s.status==="refunded"?"Refunded":s.settled?"Paid outside PreStore":"Awaiting manual settlement"}</small></div><strong>{money(s.sellerAmount)}</strong></div>)}
    </section></>}
    {admin&&<><SellerTrustAdmin verifications={admin.verifications??[]} run={run} busy={busy}/><section className="ps-market-panel"><div className="ps-market-title"><h2><Wallet/> Marketplace commission</h2></div><p>Applies to new purchases only. Past commission records keep their original rate.</p>
      <form className="ps-market-rate" onSubmit={e=>{e.preventDefault();void run({action:"adminRate",rate:Number(rateInput)},"Commission rate updated for future sales.")}}>
        <input aria-label="Marketplace commission percent" type="number" min={1} max={50} step={1} value={rateInput} onChange={e=>setRateInput(e.target.value)}/><span>%</span><button disabled={busy}>Save rate</button></form></section>
      <section className="ps-market-panel"><h2><BadgeCheck/> Seller applications</h2>
      {!admin.sellers.length?<p>No seller applications.</p>:admin.sellers.map(s=><article className="ps-market-item" key={s.person}><div><strong>{s.brand}</strong><small>{s.sellerId} · {s.name}</small><p>{s.bio}</p><small>{s.note||s.status}</small></div><div className="ps-market-admin-actions">
      {s.status!=="approved"&&<button disabled={busy} onClick={()=>void run({action:"adminSeller",person:s.person,status:"approved",note:""},"Seller approved.")}>Approve</button>}
      {s.status!=="rejected"&&<button disabled={busy} onClick={()=>void run({action:"adminSeller",person:s.person,status:"rejected",note:"Application did not meet seller requirements."},"Seller rejected.")}>Reject</button>}
      {(s.status==="approved"||s.status==="pending")&&<button disabled={busy} onClick={()=>void run({action:"adminSeller",person:s.person,status:"suspended",note:"Account paused for review."},"Seller suspended.")}>Suspend</button>}
      </div></article>)}</section>
      <section className="ps-market-panel"><h2><FileUp/> Product moderation</h2>
      {!admin.products.length?<p>No seller products submitted.</p>:admin.products.map(p=><article key={p.product} className="ps-market-item"><div><strong>{p.name}</strong><small>By {p.brand}</small><p>{p.description}</p><small>{p.kind} · {editorLabels[p.tool]} · {money(p.price)} · {fields[p.status]||p.status}</small></div><div className="ps-market-admin-actions">
      <button type="button" disabled={busy} onClick={async()=>{const res=await run({action:"adminReviewFile",product:p.product},"Private review link ready.");if(res?.reviewUrl)window.open(res.reviewUrl,"_blank","noopener,noreferrer")}}>Review file</button>
      {p.status!=="withdrawn"&&p.status!=="approved"&&<>
        <label style={{display:"flex",gap:8,alignItems:"center",maxWidth:300}}>
          <input type="checkbox" style={{width:18,height:18,flexShrink:0}} disabled={busy}
            checked={reviewedProduct===p.product} onChange={e=>setReviewedProduct(e.target.checked?p.product:"")}/>
          {language==="hi"?"मैंने फ़ाइल जाँची है और एंटीवायरस स्कैन में कोई चेतावनी नहीं मिली।":"I reviewed this file and the antivirus scan showed no alerts."}
        </label>
        <button type="button" disabled={busy||reviewedProduct!==p.product} onClick={()=>{
          setReviewedProduct("");
          void run({action:"adminProduct",product:p.product,status:"approved",scanConfirmed:reviewedProduct===p.product,note:""},"Product approved and published.");
        }}>Publish</button>
      </>}
      {p.status!=="withdrawn"&&p.status!=="rejected"&&<button type="button" disabled={busy} onClick={()=>void run({action:"adminProduct",product:p.product,status:"rejected",note:"Please submit an original, compatible editing file."},"Product rejected.")}>Reject</button>}
      </div></article>)}</section>
      <section className="ps-market-panel"><h2><Wallet/> Seller commission & settlement</h2>
      <p>Mark a payout only after you actually pay the seller outside PreStore and verify the transaction. Eligible sales must be 7+ days old and not refunded.</p>
      {!admin.sales.length?<p>No seller sales yet.</p>:admin.sales.map(s=><article key={s.receipt} className="ps-market-item"><div><strong>{s.brand}: {s.name}</strong><p>Sale {money(s.gross)} · Your commission {money(s.commission)}</p><small>Seller share {money(s.sellerAmount)} · {s.status} · {s.settled?"Settled":"Not settled"}</small></div>
      {s.status==="earned"&&!s.settled&&s.orderState==="paid"&&<form className="ps-market-settle" onSubmit={e=>{e.preventDefault();const f=new FormData(e.currentTarget);void run({action:"adminSettle",receipt:s.receipt,reference:f.get("reference")},"Manual payout recorded.")}}><input name="reference" minLength={6} required placeholder="Actual payout reference"/><button disabled={busy}>Mark paid</button></form>}
      </article>)}</section></>}
    <p className="ps-market-disclaimer">{tr(language,"sellerDisclaimer")}</p>
  </main>;
}
