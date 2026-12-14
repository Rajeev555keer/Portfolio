import { createFileRoute } from "@tanstack/react-router";
import { experience } from "../server/store-experience";
export const Route = createFileRoute("/api/experience")({
  server: { handlers: { GET: ({ request }) => experience(request), POST: ({ request }) => experience(request) } },
});
