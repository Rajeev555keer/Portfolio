import { createFileRoute } from "@tanstack/react-router";
import { validateLicence } from "../server/library";

export const Route = createFileRoute("/api/licence")({
  server: { handlers: { POST: ({ request }) => validateLicence(request) } },
});
