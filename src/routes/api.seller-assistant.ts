import { createFileRoute } from "@tanstack/react-router";
import { sellerAssistant } from "../server/seller-assistant";

export const Route = createFileRoute("/api/seller-assistant")({
  server: { handlers: { POST: ({ request }) => sellerAssistant(request) } },
});
