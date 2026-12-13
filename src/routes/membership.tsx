import { createFileRoute } from "@tanstack/react-router";
import { Programmes } from "@/components/Programmes";
export const Route = createFileRoute("/membership")({
  head: () => ({ meta: [{ title: "Studio Pass — Rajeev Keer" }] }),
  component: () => <Programmes />,
});
