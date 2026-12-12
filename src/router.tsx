import { QueryClient } from "@tanstack/react-query";
import { createRouter } from "@tanstack/react-router";
import { routeTree } from "./routeTree.gen";

export const getRouter = () => {
  const queryClient = new QueryClient();

  const canWipe =
    typeof document !== "undefined" &&
    typeof document.startViewTransition === "function" &&
    window.CSS.supports("selector(:active-view-transition-type(page))");

  const router = createRouter({
    routeTree,
    context: { queryClient },
    scrollRestoration: true,
    scrollRestorationBehavior: "instant",
    defaultViewTransition: canWipe && {
      types: ({ fromLocation, pathChanged }) =>
        fromLocation &&
        pathChanged &&
        !window.matchMedia("(prefers-reduced-motion: reduce)").matches
          ? ["page"]
          : false,
    },
    defaultPreloadStaleTime: 0,
  });

  // Keep navigation fast on browsers without typed view transitions.
  if (typeof document !== "undefined" && !canWipe) {
    router.subscribe("onResolved", ({ fromLocation, pathChanged }) => {
      if (
        !fromLocation ||
        !pathChanged ||
        window.matchMedia("(prefers-reduced-motion: reduce)").matches
      )
        return;
      document.getElementById("main")?.animate?.(
        [
          { opacity: 0.35, translate: "0 12px" },
          { opacity: 1, translate: "0 0" },
        ],
        { duration: 320, easing: "cubic-bezier(0.22, 1, 0.36, 1)" },
      );
    });
  }

  return router;
};
