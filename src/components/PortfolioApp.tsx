import { useAppWindow } from "@/lib/installed";
import { Link, useRouterState } from "@tanstack/react-router";
import { motion } from "motion/react";
import { useEffect, useState } from "react";
import { Download, Sparkles, Package, House, ShoppingBag, UserRound } from "lucide-react";

const tabs = [
  { to: "/", label: "Home", icon: House },
  { to: "/store", label: "Store", icon: ShoppingBag },
  { to: "/library", label: "My Library", icon: Package },
  { to: "/ai-studio", label: "AI Studio", icon: Sparkles },
  { to: "/profile", label: "Profile", icon: UserRound },
] as const;

export function AppNavigation() {
  const standalone = useAppWindow();
  const [compact, setCompact] = useState(false);
  useEffect(() => {
    const updateDock = () => setCompact(window.scrollY > 220);
    updateDock();
    window.addEventListener("scroll", updateDock, { passive: true });
    return () => window.removeEventListener("scroll", updateDock);
  }, []);
  const path = useRouterState({ select: (state) => state.location.pathname });
  const active =
    path === "/finder" || path === "/ai-studio"
      ? "/ai-studio"
      : path === "/seller" || path === "/marketplace" || path.startsWith("/creator/") || path.startsWith("/product/") || path === "/wishlist"
        ? "/store"
        : path.startsWith("/work/") || path === "/showcase" || path === "/portfolio"
          ? "/profile"
        : path === "/free-resources"
          ? "/library"
          : tabs.some((tab) => tab.to === path)
            ? path
            : "/profile";
  return (
    <nav aria-label="App navigation" className="app-navigation fixed z-30" data-compact={compact}>
      {tabs.map(({ to, label, icon: Icon }) => (
        <Link
          key={to}
          to={to}
          search={{ app: !standalone && to === "/" ? 1 : undefined }}
          activeOptions={{ exact: true, includeSearch: false }}
          aria-current={active === to ? "page" : undefined}
          className="relative isolate flex h-16 flex-col items-center justify-center gap-1 text-center text-xs leading-tight font-medium text-muted-foreground data-[status=active]:text-primary"
          data-selected={active === to}
        >
          {active === to && (
            <motion.span
              aria-hidden="true"
              className="nav-highlight absolute -z-10"
              layoutId="active-app-tab"
              transition={{ type: "spring", stiffness: 385, damping: 34, mass: 0.85 }}
            />
          )}
          <Icon className="size-5" aria-hidden="true" />
          <span className="app-dock-label">{label}</span>
        </Link>
      ))}
    </nav>
  );
}

/** Android APK download; do not invoke the browser PWA install prompt. */
export function InstallApp() {
  return (
    <a
      href="/downloads/PreStore-v1.apk"
      download="PreStore-v1.apk"
      className="studio-install inline-flex min-h-11 items-center gap-1.5 rounded-full px-3 text-xs font-semibold text-primary lg:hidden"
      aria-label="Download PreStore APK for Android"
    >
      <Download aria-hidden="true" className="size-4" /> Download APK
    </a>
  );
}
