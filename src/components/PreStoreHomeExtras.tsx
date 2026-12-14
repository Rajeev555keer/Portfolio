import { Link } from "@tanstack/react-router";
import { BookOpen, ChevronRight, Search, ShoppingBag, Sparkles } from "lucide-react";
export function QuickStartHome({ publishedCount }: { publishedCount: number }) {
  return (
    <section className="ps-quickstart" aria-label="Start shopping">
      <div className="ps-quickstart-intro">
        <span className="ps-kicker"><Sparkles aria-hidden="true" /> PRESTORE</span>
        <h2>Find your perfect edit.</h2>
        <p>Presets, plugins and free LUTs—all in one place.</p>
      </div>
      <nav className="ps-quick-actions" aria-label="Quick actions">
        <Link to="/store"><ShoppingBag aria-hidden="true" /><span><strong>Browse Store</strong><small>{publishedCount ? publishedCount + " available packs" : "Discover editing tools"}</small></span><ChevronRight /></Link>
        <Link to="/ai-studio"><Sparkles aria-hidden="true" /><span><strong>Try with AI</strong><small>Preview on your footage</small></span><ChevronRight /></Link>
        <Link to="/finder" search={{tab:"install"}}><BookOpen aria-hidden="true" /><span><strong>Install help</strong><small>CapCut, Premiere & DaVinci</small></span><ChevronRight /></Link>
      </nav>
      <Link className="ps-find-link" to="/store"><Search aria-hidden="true" /> Search products in Hindi or English <ChevronRight aria-hidden="true" /></Link>
    </section>
  );
}
