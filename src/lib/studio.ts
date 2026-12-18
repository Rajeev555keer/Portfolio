import type { Tool } from "./store";

export type Person = {
  id: string;
  name: string;
  email: string;
  shopper?: number;
  enabled: number;
  joined: number;
  inviteUntil: number;
};
export type Job = {
  id: string;
  client: string;
  title: string;
  stage: number;
  fee: number;
  original: number;
  due: string;
  product: string;
  coupon: string;
  created: number;
  updated: number;
  version: number;
  paid: number;
  preview: number;
  delivery: number;
  keyAssigned?: number;
  attached?: number;
  notes?: string;
  imported?: string;
};
export type Revision = {
  id: string;
  job: string;
  message: string;
  created: number;
  resolved: number;
};
export type Receipt = {
  checkout?: string;
  id: string;
  job: string;
  amount: number;
  day: string;
  method: string;
  reference: string;
  voided: number;
  created: number;
};
export type Listing = {
  id: string;
  name: string;
  price: number;
  kind: "Plugin" | "Presets" | "LUTs" | "Templates" | "Transitions" | "Overlays" | "Motion Graphics" | "Sound Effects" | "Fonts" | "Stock Footage";
  tool: Tool;
  description: string;
  contents: string;
  compatibility: string;
  bytes: number;
  format?: string;
  demo: number;
  version: string;
  licensing: Licensing;
  active: number;
  created: number;
  sellerName?: string;
  sellerId?: string;
  sellerOwner?: string;
  sellerPaymentReady?: number;
};
export type Licensing = "none" | "automatic" | "provided";
export type ManagedProduct = Listing & {
  version: string;
  guide: string;
  licensing: Licensing;
  revision: number;
};
export type ProductRelease = { id: number; version: string; notes: string; created: number };
export type LibraryItem = {
  job: string;
  tool: Tool;
  kind: Listing["kind"];
  guide: string;
  format: string;
  licence: "none" | "pending" | "ready";
  releases: ProductRelease[];
  requested: number | null;
  hasUpdate: boolean;
};
export type Discount = { code: string; percent: number; expires: string; active: number };
export type Checkout = {
  id: string;
  order: string;
  key: string;
  amount: number;
  name: string;
  email: string;
  description: string;
};
export type PaymentState = "pending" | "authorized" | "paid" | "refunded" | "review";
export type Workspace = {
  googleLinked?: boolean;
  sellerProfile?: import("./seller-profile").SellerProfile;
  programmes: import("./programmes").Programmes;
  paymentsOnline: boolean;
  gateway?: { enabled: boolean; hint: string; webhook: boolean; lastCapture: number | null };
  openOrders: {
    id: string;
    client: string;
    amount: number;
    created: number;
    summary: string;
    digital: number;
    state: PaymentState;
  }[];
  user: { id: string; role: "admin" | "client"; name: string; email: string };
  clients: Person[];
  jobs: Job[];
  payments: Receipt[];
  revisions: Revision[];
  products: ManagedProduct[];
  library: LibraryItem[];
  coupons: Discount[];
};
export const money = (amount: number) => "₹" + amount.toLocaleString("en-IN");
export const dayIST = (time = Date.now()) =>
  new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Kolkata" }).format(time);
export const when = (day: string | number) =>
  new Date(typeof day === "number" ? day : day + "T00:00:00+05:30").toLocaleDateString("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "numeric",
    month: "short",
    year: "numeric",
  });
export const paymentStatus = (j: Job) =>
  j.fee === 0 ? "No charge" : j.paid >= j.fee ? "Paid" : j.paid ? "Part paid" : "Unpaid";
export function revenue(data: Workspace, days: number, now = Date.now()) {
  const receipts = data.payments.filter((p) => !p.voided);
  const totals = new Map<string, number>();
  const byJob = new Map(data.jobs.map((j) => [j.id, j]));
  let products = 0,
    projects = 0;
  for (const r of receipts) {
    totals.set(r.day, (totals.get(r.day) ?? 0) + r.amount);
    if (byJob.get(r.job)?.product) products += r.amount;
    else projects += r.amount;
  }
  let subscriptions = 0;
  for (const item of data.programmes.memberships.flatMap((m) => m.payments)) {
    const day = dayIST(item.paid);
    const amount = item.amount - item.refunded / 100;
    subscriptions += amount;
    totals.set(day, (totals.get(day) ?? 0) + amount);
  }
  const series = Array.from({ length: days }, (_, i) => {
    const day = dayIST(now - (days - i - 1) * 86400000);
    return { day, amount: totals.get(day) ?? 0 };
  });
  return {
    series,
    products,
    projects,
    subscriptions,
    total: projects + products + subscriptions,
    today: totals.get(dayIST(now)) ?? 0,
    due: data.jobs.reduce((s, j) => s + j.fee - j.paid, 0),
    range: series.reduce((s, row) => s + row.amount, 0),
  };
}
