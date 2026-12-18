import type { SellerProfile } from "@/lib/seller-profile";

export function SellerAvatar({ seller }: { seller: Pick<SellerProfile, "brand" | "avatar"> }) {
  const words = seller.brand.trim().split(/\s+/);
  const initials =
    words.length > 1
      ? [words[0], words[words.length - 1]].map((word) => Array.from(word)[0]).join("")
      : Array.from(words[0]).slice(0, 2).join("");
  return (
    <span className="ps-shop-avatar" aria-hidden="true">
      {seller.avatar ? (
        <img src={`data:image/jpeg;base64,${seller.avatar}`} alt="" />
      ) : (
        initials.toUpperCase() || "PS"
      )}
    </span>
  );
}
