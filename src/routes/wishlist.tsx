import { createFileRoute } from "@tanstack/react-router";
import StoreHome from "@/components/StoreHome";
export const Route = createFileRoute("/wishlist")({
  head: () => ({
    meta: [{ title: "Wishlist — Rajeev Keer" }, { name: "robots", content: "noindex" }],
  }),
  component: () => <StoreHome saved />,
});
