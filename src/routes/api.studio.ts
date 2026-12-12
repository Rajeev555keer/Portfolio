import { createFileRoute } from "@tanstack/react-router";
import { studio } from "../server/studio";

export const Route = createFileRoute("/api/studio")({
  server: {
    handlers: {
      GET: ({ request }) => studio(request),
      POST: ({ request }) => studio(request),
    },
  },
});
