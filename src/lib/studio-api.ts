import type { Workspace, Listing, Checkout, PaymentState } from "./studio";

type Reply = {
  clientId?: string;
  challenge?: string;
  nonce?: string;
  ok?: boolean;
  offers?: import("./programmes").Offers;
  mandate?: import("./programmes").Mandate;
  referral?: import("./programmes").ReferralToken;
  workspace?: Workspace | null;
  checkout?: Checkout;
  status?: PaymentState;
  previous?: boolean;
  id?: string;
  paymentsOnline?: boolean;
  sellerCheckoutEnabled?: boolean;
  invite?: string;
  order?: string;
  products?: Listing[];
  wishlist?: string[];
  percent?: number;
  downloadUrl?: string;
  licence?: string;
  path?: string;
  token?: string;
  type?: string;
  error?: string;
};
export class StudioFailure extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}
export function announceAccountChange() {
  try {
    localStorage.setItem("rk.account.changed", crypto.randomUUID());
  } catch {
    // The authenticated session is held in the server cookie.
  }
}

export async function requestStudio(
  body?: Record<string, unknown>,
  catalog = false,
): Promise<Reply> {
  const response = await fetch("/api/studio" + (catalog ? "?catalog=1" : ""), {
    cache: "no-store",
    credentials: "same-origin",
    ...(body
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json", "X-RK-Studio": "1" },
          body: JSON.stringify(body),
        }
      : {}),
  });
  if (!response.headers.get("content-type")?.includes("application/json"))
    throw new StudioFailure("Cannot reach the studio. Try again.", 503);
  const reply: Reply = await response.json();
  if (!response.ok)
    throw new StudioFailure(reply.error ?? "Request failed. Please retry.", response.status);
  if (body?.action === "logout" && typeof window !== "undefined") {
    try {
      window.google?.accounts?.id?.disableAutoSelect();
    } catch {
      /* The session is already revoked. */
    }
  }
  return reply;
}

export function mediaUrl(job: string, part: "preview" | "delivery") {
  return "/api/studio?job=" + encodeURIComponent(job) + "&part=" + part;
}

export async function uploadAsset(file: File, notify: (progress: number) => void, demo = false) {
  if (!file.size || file.size > 512 * 1024 ** 2)
    throw new Error("Choose a nonempty file up to 512 MB.");
  const { put } = await import("@vercel/blob/client");
  const { token, path, type } = await requestStudio({ action: "upload", name: file.name, demo });
  if (!token || !path) throw new Error("Upload unavailable");
  try {
    const item = await put(path, file, {
      access: "private",
      token,
      contentType: type,
      multipart: file.size > 5 * 1024 * 1024,
      onUploadProgress: (e) => notify(Math.round(e.percentage)),
    });
    return item.pathname;
  } catch {
    throw new Error("Upload failed. Check the file and connection, then try again.");
  }
}
