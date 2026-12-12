import { createFileRoute } from "@tanstack/react-router";
import { receiveWebhook } from "../server/checkout";
export const Route = createFileRoute("/api/razorpay")({
  server: { handlers: { POST: ({ request }) => receiveWebhook(request) } },
});
