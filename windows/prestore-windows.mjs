import {readFileSync, writeFileSync, existsSync, mkdirSync} from "node:fs";
import {createHash} from "node:crypto";
const zip = readFileSync("PreStore-Windows-x64.zip");
const hash = createHash("sha256").update(zip).digest("hex");
if(hash !== "228a4d103b05caafe86a817cf3bfa747a169652571361133f164a6dc2d450e29") throw new Error("Windows package did not match tested binary");
const route="src/routes/download.tsx";
const name="PreStore-Windows-x64.zip";
let page=readFileSync(route,"utf-8");
const card = `
      <h1>Download PreStore</h1>
      <nav className="win-platforms" aria-label="Choose your device">
        <a href="#windows">Windows</a><a href="#android">Android</a>
      </nav>
      <section id="windows" className="win-app-card" aria-labelledby="win-title">
        <div className="win-app-title">
          <img src="/app/prestore-192.png" width="54" height="54" alt="" />
          <div><h2 id="win-title">PreStore for Windows</h2><span>Windows 10 &amp; 11 · x64 · v1.0</span></div>
        </div>
        <p>Open your presets, SmartMatch and AI Studio in a separate window. Requires internet and Microsoft Edge or Google Chrome.</p>
        <a className="ps-download-cta" href="/downloads/PreStore-Windows-x64.zip" download="PreStore-Windows-x64.zip"><Download aria-hidden="true" /> Download for Windows <ArrowRight aria-hidden="true" /></a>
        <small>ZIP · 10.7 KB · Unsigned Windows app</small>
        <p>Choose <strong>Extract All</strong>, open <strong>PreStore.exe</strong> and select <strong>Install and open</strong>. Choose <strong>Open once</strong> to try it first.</p>
        <details>
          <summary>Installation help &amp; file verification</summary>
          <p>If Windows blocks this unsigned app, keep your protection on and <a href="/?app=1">open PreStore online</a>.</p>
          <p>Keep the original download. To uninstall, run that copy again and choose <strong>Remove PreStore</strong>.</p>
          <small>ZIP SHA-256</small><code>${hash}</code>
        </details>
      </section>
      <h2 id="android" className="win-android-title"><Smartphone aria-hidden="true" /> PreStore for Android</h2>`;
const androidHead=/<span className="ps-kicker"><Smartphone[^>]*\/>\s*ANDROID APP<\/span>\s*<h1>PreStore APK &(?:amp;)? Updates<\/h1>/;
if(!androidHead.test(page) || !page.includes("/downloads/PreStore-v1.apk") || !existsSync("public/downloads/PreStore-v1.apk"))throw new Error("Check Android download before updating");
page=page.replace(androidHead,card).replace('title: "PreStore APK & Updates"','title: "Download PreStore for Windows and Android"').replace('Install in 3 steps','Install on Android');
writeFileSync(route,page);
mkdirSync("public/downloads",{recursive:true});
writeFileSync("public/downloads/"+name,zip);
writeFileSync("public/downloads/"+name+".sha256",hash+"  "+name+"\n");
const home="src/components/StoreHome.tsx";
const orig=readFileSync(home,"utf8");
const sections=/<nav className="ps-store-sections"[^>]*>[\s\S]*?<\/nav>/;
if(!sections.test(orig))throw Error("Store navigation changed");
writeFileSync(home,orig.replace(sections,nav=>nav.replace("</nav>",`<a className="win-store-link" href="/downloads/PreStore-Windows-x64.zip" download="PreStore-Windows-x64.zip" title="PreStore for Windows · 64-bit ZIP">
<svg aria-hidden="true" viewBox="0 0 20 20" width="17" height="17" fill="currentColor"><path d="M1 2.75 8.5 1.7v7.6H1zm8.9-1.2L19 .3v9H9.9zM1 10.7h7.5v7.6L1 17.25zm8.9 0H19v9l-9.1-1.25z"/></svg>
{language === "hi" ? "Windows ऐप" : "Get Windows app"}</a></nav>`)));
const profilePath="src/routes/profile.tsx";
let profile=readFileSync(profilePath,"utf8");
if(!profile.includes('to: "/download"') && profile.includes('{ to: "/support"')){
  profile=profile.replace('{ to: "/support"', '{ to: "/download", label: "Download for Windows & Android", icon: Package },\n  { to: "/support"');
  writeFileSync(profilePath,profile);
}
const css=`
.ps-store-sections .win-store-link{display:none!important}
@media(min-width:880px){
 html .store-home .ps-store-sections{grid-template-columns:repeat(3,minmax(0,1fr))!important}
 .ps-store-sections a.win-store-link{display:inline-flex!important;justify-content:center;align-items:center;gap:8px}
}
@media (display-mode:standalone){
 html .store-home .ps-store-sections{grid-template-columns:repeat(2,minmax(0,1fr))!important}
 .ps-store-sections a.win-store-link{display:none!important}
}

.ps-updates .win-platforms{display:flex;gap:.65rem;flex-wrap:wrap;margin:1rem 0}
.ps-updates .win-platforms a{font-weight:650;padding:10px 18px;border:1px solid color-mix(in srgb,currentColor 20%,transparent);border-radius:32px;text-decoration:none}
.ps-updates .win-platforms a:hover{background:color-mix(in srgb,#8255ff 12%,transparent)}
.ps-updates .win-app-card{padding:clamp(17px,3vw,28px);display:grid;grid-template-columns:minmax(0,1fr);gap:14px;margin:16px 0 28px;border:1px solid #9060ff47;border-radius:24px;background:linear-gradient(130deg,#935bfd18,#63caff13);scroll-margin-top:92px}
.ps-updates .win-app-title,.ps-updates .win-android-title{display:flex;align-items:center;gap:14px;scroll-margin-top:92px}
.ps-updates .win-app-title img{border-radius:14px;width:54px;height:54px;flex:none}
.ps-updates .win-app-title h2,.ps-updates .win-android-title{font-weight:730;line-height:1.22;letter-spacing:-.025em;font-size:clamp(20px,4vw,26px);margin:0}
.ps-updates .win-app-title span,.ps-updates .win-app-card small{font-size:13px;opacity:.84}
.ps-updates .win-app-card .ps-download-cta{display:inline-flex;align-items:center;justify-content:center;flex-wrap:wrap;gap:8px;width:fit-content;max-width:100%;text-align:center;color:white;background:linear-gradient(120deg,#6739d8,#4935ad);border-radius:16px;font-weight:650;padding:14px 18px;font-size:15px;line-height:1.4}
.ps-updates .win-app-card .ps-download-cta:hover{filter:brightness(1.12)}
.ps-updates .win-app-card .ps-download-cta svg{width:18px;height:18px}
.ps-updates .win-app-card p{line-height:1.55;margin:0;max-width:65ch}
.ps-updates .win-app-card details{border-top:1px solid #9777d048;padding-top:12px}
.ps-updates .win-app-card summary{font-size:14px;font-weight:600;cursor:pointer;padding:5px 0}
.ps-updates .win-app-card details p{margin:10px 0}
.ps-updates .win-app-card details a{text-decoration:underline}
.ps-updates .win-app-card code{display:block;font-size:12px;overflow-wrap:anywhere}
@media(max-width:380px){.ps-updates .win-app-card .ps-download-cta{font-size:14px;padding-inline:10px;width:100%}.ps-updates .win-app-card .ps-download-cta svg:last-child{display:none}}
`;
writeFileSync("src/styles.css",readFileSync("src/styles.css","utf8")+"\n"+css);
console.log("PreStore Windows package verified. Android download retained.");

// The public portfolio and the installed storefront use different layouts.
const navbarPath = "src/components/Navbar.tsx";
const heroPath = "src/components/Hero.tsx";
const navbar = readFileSync(navbarPath, "utf8");
const hero = readFileSync(heroPath, "utf8");
const slot = "<InstallApp />";
const afterActions = /(\s*<\/div>\s*<\/div>\s*<EditingLab\s*\/>)/;
if (navbar.split(slot).length !== 2 || !afterActions.test(hero)) {
  throw Error("Review portfolio download placement before publishing");
}
const component = `import { Download } from "lucide-react";

export function WindowsDownload({ placement }: { placement: "nav" | "hero" }) {
  return (
    <a
      href="/downloads/PreStore-Windows-x64.zip"
      download="PreStore-Windows-x64.zip"
      className={"rk-win-download rk-win-" + placement}
      aria-label="Download PreStore for Windows (64-bit ZIP)"
      title="Download PreStore for Windows 10 or 11 · 64-bit ZIP"
    >
      <Download size={17} strokeWidth={2.25} aria-hidden="true" />
      <span>Download <span className="rk-win-product">PreStore </span>for Windows</span>
    </a>
  );
}
`;
writeFileSync("src/components/WindowsDownload.tsx", component);
const include = 'import { WindowsDownload } from "./WindowsDownload";\n';
writeFileSync(navbarPath, include + navbar.replace(slot, slot+'\n            <WindowsDownload placement="nav" />'));
writeFileSync(heroPath, include + hero.replace(afterActions,match=>match.replace("</div>",'</div>\n          <WindowsDownload placement="hero" />')));
const downloadCss = `
.rk-win-download {
  align-items: center;
  justify-content: center;
  gap: .5rem;
  min-height: 42px;
  padding: .65rem 1rem;
  border-radius: 999px;
  color: var(--primary);
  background: color-mix(in srgb, var(--primary) 9%, var(--background));
  border: 1px solid color-mix(in srgb, var(--primary) 30%, transparent);
  font-size: .86rem;
  line-height: 1.25;
  font-weight: 650;
  text-decoration: none;
  transition: background .18s, border-color .18s;
}
.rk-win-download:hover { background: color-mix(in srgb, var(--primary) 16%, var(--background)); border-color: var(--primary) }
.rk-win-download:focus-visible { outline: 3px solid var(--primary); outline-offset: 3px }
.rk-win-download svg { flex-shrink: 0 }
.rk-win-nav { display: none; white-space: nowrap }
.rk-win-nav .rk-win-product { display: none }
.rk-win-hero { display: inline-flex; max-width: 100%; margin-top: 1rem; min-height: 46px }
@media (min-width:64rem) {
  .rk-win-hero { display: none }
  .rk-win-nav { display: inline-flex }
  .studio-nav li a { white-space: nowrap; padding-inline: clamp(.38rem,.72vw,.65rem) }
}
@media (min-width:64rem) and (max-width:72rem) {
  .studio-nav li a { font-size:.8rem; padding-inline:.38rem }
  .studio-nav .rk-win-nav { font-size:.79rem; padding-inline:.75rem; gap:.38rem }
  .studio-nav .studio-hire { padding-inline:.9rem; white-space:nowrap }
}
@media (max-width:365px) {
  .rk-win-hero { font-size:.79rem; padding-inline:.75rem }
}
`;
writeFileSync("src/styles.css",readFileSync("src/styles.css","utf8")+"\n"+downloadCss);
console.log("Direct PreStore ZIP links added to the desktop header, mobile home and store.");
