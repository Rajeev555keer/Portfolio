import { createFileRoute } from "@tanstack/react-router";
import StoreHome from "@/components/StoreHome";
export const Route = createFileRoute("/marketplace")({
  head: () => ({ meta: [{ title: "Seller Marketplace | PreStore" }, { name: "description", content: "Buy approved digital editing presets, LUTs, plugins and templates from independent creators." }] }),
  component: () => <StoreHome catalogue marketplace />,
});
