import { createFileRoute } from "@tanstack/react-router";
import { answer } from "../server/assistant";

export const Route = createFileRoute("/api/assistant")({
  server: { handlers: { POST: ({ request }) => answer(request) } },
});
