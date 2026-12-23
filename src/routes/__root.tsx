import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Outlet,
  Link,
  createRootRouteWithContext,
  retainSearchParams,
  useRouter,
  useRouterState,
  useHydrated,
  HeadContent,
  Scripts,
  type ErrorComponentProps,
} from "@tanstack/react-router";
import { useEffect, type ReactNode } from "react";
import { MotionConfig } from "motion/react";
import { Analytics } from "@vercel/analytics/react";

import appCss from "../styles.css?url";
import { reportLovableError } from "../lib/lovable-error-reporting";
import { InstalledContext, useAppWindow, useInstalled } from "@/lib/installed";
import { AppPreferences, useAppPreferences } from "@/lib/app-preferences";
import { AppNavigation } from "@/components/PortfolioApp";
import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";
import { Ambient } from "@/components/Ambient";
import { ScrollProgress } from "@/components/ScrollProgress";
import { CustomCursor } from "@/components/CustomCursor";
import { WhatsAppButton } from "@/components/WhatsAppButton";
import { site } from "@/data/site";

function NotFoundComponent() {
  return (
    <div className="flex min-h-[80vh] items-center justify-center px-4 pt-24">
      <div className="max-w-md text-center">
        <p className="font-mono text-[11px] tracking-[0.28em] text-primary uppercase">Error 404</p>
        <h1 className="mt-4 text-[clamp(4rem,18vw,8rem)] leading-none font-semibold">
          <span className="text-gradient">404</span>
        </h1>
        <h2 className="mt-4 text-xl font-semibold">This cut didn't make the final edit.</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          The page you're looking for doesn't exist or has been moved.
        </p>
        <div className="mt-8 flex flex-wrap justify-center gap-3">
          <Link
            to="/"
            className="inline-flex min-h-11 items-center justify-center rounded-full bg-primary px-6 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Go home
          </Link>
          <Link
            to="/portfolio"
            className="glass inline-flex min-h-11 items-center justify-center rounded-full px-6 text-sm font-medium transition-colors hover:text-primary"
          >
            See portfolio
          </Link>
        </div>
      </div>
    </div>
  );
}

/** Structured data so search engines know who the site belongs to. */
const personJsonLd = JSON.stringify({
  "@context": "https://schema.org",
  "@type": "Person",
  name: site.name,
  jobTitle: site.role,
  url: site.url,
  image: `${site.url}/og-image.jpg`,
  email: `mailto:${site.email}`,
  telephone: site.phone.replace(/\s/g, ""),
  address: { "@type": "PostalAddress", addressCountry: "IN" },
  sameAs: [site.instagram, site.youtube],
  knowsAbout: ["Video editing", "Reels and Shorts", "YouTube thumbnails", "Motion graphics"],
});

function ErrorComponent({ error, reset }: ErrorComponentProps) {
  console.error(error);
  const router = useRouter();
  useEffect(() => {
    reportLovableError(error, { boundary: "tanstack_root_error_component" });
  }, [error]);

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-xl font-semibold tracking-tight text-foreground">
          This page didn't load
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Something went wrong on our end. You can try refreshing or head back home.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <button
            onClick={() => {
              router.invalidate();
              reset();
            }}
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Try again
          </button>
          <a
            href="/"
            className="inline-flex items-center justify-center rounded-md border border-input bg-background px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-accent"
          >
            Go home
          </a>
        </div>
      </div>
    </div>
  );
}

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  validateSearch: (search: Record<string, unknown>): { app?: 1 } =>
    search.app === 1 || search.app === "1" ? { app: 1 } : {},
  search: { middlewares: [retainSearchParams(["app"])] },
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { title: "Rajeev Keer — Video Editor & Graphic Designer" },
      {
        name: "description",
        content:
          "Cinematic videos, viral reels, YouTube content and professional graphics by Rajeev Keer.",
      },
      { name: "author", content: "Rajeev Keer" },
      { name: "apple-mobile-web-app-title", content: "PreStore" },
      { name: "mobile-web-app-capable", content: "yes" },
      { property: "og:site_name", content: "Rajeev Keer" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
    links: [
      { rel: "preconnect", href: "https://fonts.googleapis.com" },
      {
        rel: "preconnect",
        href: "https://fonts.gstatic.com",
        crossOrigin: "anonymous",
      },
      {
        rel: "stylesheet",
        href: "https://fonts.googleapis.com/css2?family=Space+Grotesk:wght@400;500;600;700&family=DM+Sans:opsz,wght@9..40,400;9..40,500;9..40,600;9..40,700&family=JetBrains+Mono:wght@400;500&display=swap",
      },
      {
        rel: "stylesheet",
        href: appCss,
      },
      { rel: "manifest", href: "/manifest.webmanifest" },
      { rel: "apple-touch-icon", href: "/app/prestore-180.png", sizes: "180x180" },
      { rel: "icon", href: "/app/prestore-32.png", type: "image/png", sizes: "32x32" },
    ],
  }),
  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
  errorComponent: ErrorComponent,
});

function RootShell({ children }: { children: ReactNode }) {
  // Shared routes such as / and /portfolio keep their website layout outside the app.
  const appRoute = useRouterState({
    select: ({ location }) =>
      location.pathname.startsWith("/product/") ||
      location.pathname.startsWith("/creator/") ||
      [
        "/store",
        "/marketplace",
        "/seller",
        "/library",
        "/profile",
        "/refunds",
        "/support",
        "/wishlist",
        "/membership",
        "/affiliates",
        "/finder",
        "/ai-studio",
        "/reel-creator",
        "/download",
      ].includes(location.pathname) ||
      location.search.app === 1,
  });
  const standalone = useAppWindow();
  const installed = standalone || appRoute;
  const hydrated = useHydrated();
  const preferences = useAppPreferences(installed && hydrated);
  const viewport = "width=device-width, initial-scale=1";
  return (
    <html
      lang={preferences.language}
      data-standalone={installed ? "true" : undefined}
      data-app-theme={installed ? (preferences.dark ? "dark" : "light") : undefined}
    >
      <head>
        <meta name="viewport" content={installed ? `${viewport}, viewport-fit=cover` : viewport} />
        <HeadContent />
        {installed && (
          <link
            rel="preload"
            as="font"
            type="font/woff2"
            href="/fonts/inter-latin.woff2"
            crossOrigin="anonymous"
          />
        )}
        {!installed && (
          <meta
            name="theme-color"
            media="not ((display-mode: standalone) or ((display-mode: fullscreen) and (any-pointer: coarse)))"
            content="#0b1117"
          />
        )}
        <meta
          name="theme-color"
          content={installed ? (preferences.dark ? "#09090d" : "#f7f7f9") : "#ffffff"}
        />
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: personJsonLd }} />
      </head>
      <body>
        <InstalledContext.Provider value={installed}>
          <AppPreferences.Provider value={preferences}>{children}</AppPreferences.Provider>
        </InstalledContext.Provider>
        <Scripts />
      </body>
    </html>
  );
}

function RootComponent() {
  const { queryClient } = Route.useRouteContext();
  const installed = useInstalled();

  useEffect(() => {
    if (import.meta.env.PROD && "serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch((error) => {
        console.warn("Offline fallback unavailable", error);
      });
    }
  }, []);

  return (
    <QueryClientProvider client={queryClient}>
      <MotionConfig reducedMotion="user">
        {!installed && <Ambient />}
        {!installed && <ScrollProgress />}
        {!installed && <CustomCursor />}
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:fixed focus:top-4 focus:left-4 focus:z-[100] focus:rounded-full focus:bg-primary focus:px-4 focus:py-2 focus:text-primary-foreground"
        >
          Skip to content
        </a>
        {!installed && <Navbar />}
        <main id="main" className={installed ? "relative app-main" : "relative"}>
          {/* Required: nested routes render here. Removing <Outlet /> breaks all child routes. */}
          <Outlet />
        </main>
        {installed ? (
          <AppNavigation />
        ) : (
          <>
            <Footer />
            <WhatsAppButton />
          </>
        )}
        {/* Cookieless page-view stats; needs Web Analytics enabled on the Vercel project. */}
        <Analytics />
      </MotionConfig>
    </QueryClientProvider>
  );
}
