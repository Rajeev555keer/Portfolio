import { Link, useRouterState } from "@tanstack/react-router";
import { motion } from "motion/react";
import {
  Download,
  Film,
  FolderOpen,
  House,
  IndianRupee,
  Send,
} from "lucide-react";
import { useEffect, useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";

type InstallEvent = Event & { prompt: () => Promise<unknown> };

const tabs = [
  { to: "/", label: "Home", icon: House },
  { to: "/portfolio", label: "Portfolio", icon: Film },
  { to: "/free-resources", label: "Free Resources", icon: FolderOpen },
  { to: "/pricing", label: "Pricing", icon: IndianRupee },
  { to: "/start", label: "Hire me", icon: Send },
] as const;

export function AppNavigation() {
  const path = useRouterState({ select: (state) => state.location.pathname });
  return (
    <nav
      aria-label="App navigation"
      className="app-navigation fixed inset-x-0 bottom-0 z-30 border-t border-border bg-background/95 backdrop-blur-xl"
    >
      {tabs.map(({ to, label, icon: Icon }) => (
        <Link
          key={to}
          to={to}
          activeOptions={{ exact: true }}
          className="relative isolate flex h-16 flex-col items-center justify-center gap-1 text-center text-xs leading-tight font-medium text-muted-foreground data-[status=active]:text-primary"
          data-project={
            to === "/portfolio" && path.startsWith("/work/")
              ? "active"
              : undefined
          }
        >
          {(path === to ||
            (to === "/portfolio" && path.startsWith("/work/"))) && (
            <motion.span
              aria-hidden="true"
              className="absolute inset-x-1 inset-y-1.5 -z-10 rounded-2xl bg-primary/10"
              layoutId="active-app-tab"
              transition={{ type: "spring", stiffness: 440, damping: 35 }}
            />
          )}
          <Icon className="size-5" aria-hidden="true" />
          {label}
        </Link>
      ))}
    </nav>
  );
}

export function InstallApp() {
  const [platform, setPlatform] = useState<"ios" | "android" | null>(null);
  const [prompt, setPrompt] = useState<InstallEvent | null>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (import.meta.env.PROD && "serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch((error) => {
        console.warn("Offline fallback unavailable", error);
      });
    }
    const standalone = window.matchMedia("(display-mode: standalone)");
    if (
      standalone.matches ||
      ("standalone" in navigator && navigator.standalone)
    ) {
      document.documentElement.dataset.standalone = "true";
      return () => {
        delete document.documentElement.dataset.standalone;
      };
    }

    const ios =
      /iPhone|iPad|iPod/i.test(navigator.userAgent) ||
      (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    if (ios) setPlatform("ios");
    else if (/android/i.test(navigator.userAgent)) setPlatform("android");

    function ready(event: Event) {
      // Leave the browser's own desktop install UI intact.
      if (
        !/android/i.test(navigator.userAgent) ||
        window.matchMedia("(min-width: 64rem)").matches
      )
        return;
      event.preventDefault();
      setPrompt(event as InstallEvent);
    }
    function installed() {
      setPrompt(null);
      setPlatform(null);
      setOpen(false);
    }
    window.addEventListener("beforeinstallprompt", ready);
    window.addEventListener("appinstalled", installed);
    return () => {
      window.removeEventListener("beforeinstallprompt", ready);
      window.removeEventListener("appinstalled", installed);
    };
  }, []);

  if (!platform) return null;

  async function install() {
    if (prompt) {
      setPrompt(null);
      try {
        await prompt.prompt();
        return;
      } catch {
        // A prompt can expire. Keep the manual steps available.
      }
    }
    setOpen(true);
  }

  return (
    <>
      <button
        type="button"
        onClick={install}
        className="studio-install inline-flex min-h-11 items-center gap-1.5 rounded-full px-3 text-xs font-semibold text-primary lg:hidden"
      >
        <Download aria-hidden="true" className="size-4" /> Install
      </button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[90dvh] w-[calc(100%-2rem)] max-w-sm gap-5 overflow-y-auto rounded-3xl bg-card p-6 sm:rounded-3xl">
          <div className="flex items-center gap-3 pr-5">
            <img
              src="/app/rk-192.png"
              width={48}
              height={48}
              className="rounded-xl"
              alt=""
            />
            <div>
              <DialogTitle>Install Rajeev Keer</DialogTitle>
              <DialogDescription className="mt-1">
                {platform === "ios"
                  ? "Safari on iPhone or iPad"
                  : "Chrome on Android"}
              </DialogDescription>
            </div>
          </div>
          <ol className="list-decimal space-y-3 border-t border-border pt-5 pl-5 text-sm leading-relaxed marker:text-primary [&>li]:pl-1">
            {platform === "ios" ? (
              <>
                <li>
                  Open this page in Safari and tap <strong>Share</strong>. It
                  may be under <strong>More (…)</strong>.
                </li>
                <li>
                  Choose <strong>Add to Home Screen</strong>.
                </li>
                <li>
                  Turn on <strong>Open as Web App</strong> if shown, then tap{" "}
                  <strong>Add</strong>.
                </li>
              </>
            ) : (
              <>
                <li>
                  Open this page in Chrome and tap <strong>More (⋮)</strong>.
                </li>
                <li>
                  Choose <strong>Install and create shortcut</strong> or{" "}
                  <strong>Add to Home screen</strong>.
                </li>
                <li>
                  Tap <strong>Install</strong> and confirm.
                </li>
              </>
            )}
          </ol>
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="min-h-12 rounded-full bg-primary text-sm font-semibold text-primary-foreground"
          >
            Got it
          </button>
        </DialogContent>
      </Dialog>
    </>
  );
}
