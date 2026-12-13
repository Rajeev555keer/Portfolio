import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowLeft } from "lucide-react";
import { InstallApp } from "@/components/PortfolioApp";
import StoreHome from "@/components/StoreHome";
import { pageMeta } from "@/data/site";
import { useAppWindow } from "@/lib/installed";

export const Route = createFileRoute("/store")({
  head: () =>
    pageMeta({
      title: "Editing plugins & presets — Rajeev Keer",
      description:
        "Explore Rajeev Keer’s plugins, editing presets and free LUTs. Compare looks, check editing prices and open your purchases.",
      path: "/store",
    }),
  component: Store,
});

function Store() {
  const standalone = useAppWindow();
  return (
    <>
      {!standalone && (
        <nav aria-label="Store links" className="store-links">
          <Link to="/" search={{ app: undefined }}>
            <ArrowLeft /> Website
          </Link>
          <Link to="/contact" search={{ app: 1 }}>
            Contact
          </Link>
          <InstallApp />
        </nav>
      )}
      <StoreHome catalogue />
    </>
  );
}
