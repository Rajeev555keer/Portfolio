import { createFileRoute } from "@tanstack/react-router";
import { marketplace } from "../server/marketplace";
export const Route = createFileRoute("/api/marketplace")({
  server: {
    handlers: {
      GET: ({ request }) => marketplace(request),
      POST: ({ request }) => marketplace(request),
    },
  },
});
