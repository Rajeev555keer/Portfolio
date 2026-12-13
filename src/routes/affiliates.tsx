import { createFileRoute } from "@tanstack/react-router";
import { Programmes } from "@/components/Programmes";
export const Route = createFileRoute("/affiliates")({
  head: () => ({ meta: [{ title: "Affiliate programme — Rajeev Keer" }] }),
  component: () => <Programmes affiliate />,
});
