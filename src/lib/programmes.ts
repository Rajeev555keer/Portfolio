export const monthlyPrice = 199;
export const affiliateRate = 10;
export type MemberProduct = {
  id: string;
  name: string;
  guide?: string;
  version?: string;
  tool: string;
};
export type Pass = {
  id: string;
  price: number;
  cycles: number;
  products: MemberProduct[];
  open: boolean;
};
export type Membership = {
  id: string;
  status: string;
  ending: boolean;
  person: string;
  name?: string;
  plan: Pass;
  through: number;
  payments: { invoice: string; paid: number; amount: number; ends: number; refunded: number }[];
};
export type Partner = {
  person: string;
  code: string;
  status: "pending" | "approved" | "paused";
  channel: string;
  name?: string;
  joined: number;
};
export type ReferralSale = {
  partner: string;
  checkout: string;
  date: number;
  amount: number;
  percent: number;
  commission: number;
  state: string;
  paid: number;
  reference?: string;
};
export type Offers = { plan: Pass | null; affiliates: { enabled: boolean; percent: number } };
export type Programmes = Offers & {
  memberships: Membership[];
  partners: Partner[];
  referrals: ReferralSale[];
};
export type Mandate = {
  key: string;
  subscription: string;
  amount: number;
  email: string;
  name: string;
  cycles: number;
};
export type ReferralToken = { token: string; expires: number; code: string };
export const ended = (state: string) => ["completed", "cancelled", "expired"].includes(state);
export const commissionMoney = (paise: number) =>
  "₹" +
  (paise / 100).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
