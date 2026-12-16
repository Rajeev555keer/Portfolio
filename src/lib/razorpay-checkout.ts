import { site } from "@/data/site";
import { money } from "@/lib/studio";
export type PaymentWindow = new (options: Record<string, unknown>) => { open: () => void };
declare global {
  interface Window {
    Razorpay?: PaymentWindow;
  }
}
let loader: Promise<PaymentWindow> | undefined;
export function loadGateway() {
  if (window.Razorpay) return Promise.resolve(window.Razorpay);
  if (!loader)
    loader = new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = "https://checkout.razorpay.com/v1/checkout.js";
      script.async = true;
      const fail = () => {
        clearTimeout(timer);
        loader = undefined;
        script.remove();
        reject(new Error("Razorpay could not load. Check your connection and retry."));
      };
      const timer = setTimeout(fail, 20000);
      script.onload = () => {
        clearTimeout(timer);
        if (window.Razorpay) resolve(window.Razorpay);
        else fail();
      };
      script.onerror = fail;
      document.head.appendChild(script);
    });
  return loader;
}

export async function launchMembership(pass: import("@/lib/programmes").Mandate) {
  const Gateway = await loadGateway();
  return new Promise<Record<string, string> | null>((resolve) => {
    const instance = new Gateway({
      key: pass.key,
      subscription_id: pass.subscription,
      name: site.name,
      description:
        "Studio Pass · " +
        money(pass.amount / 100) +
        " monthly · up to " +
        pass.cycles +
        " payments",
      prefill: {
        name: pass.name,
        ...(pass.email.includes("@") ? { email: pass.email } : { contact: pass.email }),
      },
      theme: { color: "#6243df" },
      handler: (v: Record<string, string>) =>
        resolve({
          razorpay_subscription_id: v.razorpay_subscription_id,
          razorpay_signature: v.razorpay_signature,
          razorpay_payment_id: v.razorpay_payment_id,
        }),
      modal: { ondismiss: () => resolve(null) },
    });
    instance.open();
  });
}
