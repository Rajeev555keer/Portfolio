import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowRight, Download, Info, ShieldCheck, Smartphone, RefreshCw } from "lucide-react";
import { AppReleaseNotices } from "@/components/PreStoreNotices";
export const Route = createFileRoute("/download")({
  head: () => ({ meta: [{ title: "PreStore APK & Updates" }] }),
  component: DownloadPage,
});
export const APK_URL = "/downloads/PreStore-v1.apk";
function DownloadPage() {
  return (
    <section className="app-page store-home ps-updates">
      <span className="ps-kicker"><Smartphone aria-hidden="true" /> ANDROID APP</span>
      <h1>PreStore APK & Updates</h1>
      <p>Install PreStore as an Android app. The app opens the live PreStore website, so store features update online.</p>
      <div className="ps-download-card">
        <span className="ps-version"><ShieldCheck aria-hidden="true" /> PreStore v1.0 · 981 KB</span>
        <a className="ps-download-cta" href={APK_URL} download="PreStore-v1.apk"><Download aria-hidden="true" /> Download APK <ArrowRight aria-hidden="true" /></a>
        <small>File is hosted on this website. Android may ask permission to install an app from this source.</small>
      </div>
      <div className="ps-update-note">
        <h2><RefreshCw aria-hidden="true" /> How updates work</h2>
        <p>New products and design changes appear when you reopen this internet-connected app. A new native APK is only needed if the Android wrapper changes.</p>
        <p><strong>Important for v1.0:</strong> PreStore v1.0 was signed with a different certificate from the permanent v2 key. A future v2 APK cannot directly update a v1 installation; a one-time uninstall and reinstall may be required. Before uninstalling, ensure purchases and important account data are recoverable. Future versions signed with the same permanent v2 key can update in place.</p>
        <p>New APK releases will be listed here only after signing and verification.</p>
      </div>
      <AppReleaseNotices />
      <div className="ps-install-steps"><h2>Install in 3 steps</h2>
        <ol><li>Tap Download APK above.</li><li>Open <strong>My Files → Downloads → PreStore-v1.apk</strong>.</li><li>Review Android's security warning, then select Install if you trust this file.</li></ol>
      </div>
      <Link className="ps-nav-link" to="/support"><Info aria-hidden="true" /> Need download help? <ArrowRight aria-hidden="true" /></Link>
    </section>
  );
}
