import type { ReferralToken } from "./programmes";
const key = "rk.referral.v1";
export function referralToken(): ReferralToken | undefined {
  try {
    const v = JSON.parse(localStorage.getItem(key) || "null");
    if (typeof v?.token === "string" && /^[A-Z0-9]{12}$/.test(v.code) && v.expires > Date.now())
      return v;
    if (v) localStorage.removeItem(key);
  } catch {
    /* Browser storage is optional. */
  }
}
export function setReferral(v?: ReferralToken) {
  if (v) localStorage.setItem(key, JSON.stringify(v));
  else localStorage.removeItem(key);
}
