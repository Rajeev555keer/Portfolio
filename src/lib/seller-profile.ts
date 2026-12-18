export const avatarSide = 160;
export const avatarLimit = 16_000;
export const bannerWidth = 768;
export const bannerHeight = 256;
export const bannerLimit = 64_000;

export type SellerProfile = {
  sellerId: string;
  brand: string;
  bio: string;
  avatar: string;
  username: string;
  banner: string;
  instagram: string;
  youtube: string;
  followers: number;
  productCount: number;
  updated: number;
  canEdit: boolean;
  isPublic: boolean;
};

export function defaultUsername(sellerId: string) {
  return "creator_" + sellerId.slice(3).toLowerCase();
}

export function normalizeUsername(input: string) {
  return input.trim().replace(/^@/, "").toLowerCase();
}

export function validUsername(name: string, sellerId: string) {
  return (
    name === defaultUsername(sellerId) ||
    (/^[a-z0-9][a-z0-9_]{2,23}$/.test(name) &&
      !/^creator_[0-9a-f]{12}$/.test(name) &&
      ![
        "admin",
        "administrator",
        "prestore",
        "support",
        "prestore_support",
        "prestore_admin",
      ].includes(name))
  );
}

// Accept a handle or a profile URL. Rebuild links on the two allowed hosts,
// excluding tracking parameters and links to unrelated posts or redirects.
export function socialLink(site: "instagram" | "youtube", raw: string): string | null {
  const input = raw.trim();
  if (!input) return "";
  if (input.length > 300 || /[\s\\]/u.test(input)) return null;
  const host = site + ".com";
  let value = input;
  if (/^(?:https?:\/\/|(?:www\.|m\.)?(?:instagram|youtube)\.com\/)/i.test(input)) {
    try {
      const url = new URL(/^https?:/i.test(input) ? input : "https://" + input);
      if (
        url.username ||
        url.password ||
        url.port ||
        ![host, "www." + host, "m." + host].includes(url.hostname)
      )
        return null;
      value = decodeURIComponent(url.pathname.slice(1).replace(/\/$/, ""));
      if (
        site === "youtube" &&
        /^(?:channel\/UC[\w-]{22}|(?:c|user)\/[\p{L}\p{N}._-]{1,80})$/u.test(value) &&
        !value.endsWith("/.") &&
        !value.endsWith("/..")
      )
        return "https://www.youtube.com/" + value;
      if (site === "youtube" && !value.startsWith("@")) return null;
    } catch {
      return null;
    }
  }
  const handle = value.replace(/^@/, "");
  if (site === "instagram") {
    if (
      !/^[a-z\d_](?:[a-z\d_.]{0,28}[a-z\d_])?$/i.test(handle) ||
      handle.includes("..") ||
      /^(?:p|reel|reels|stories|accounts|direct|explore|about)$/i.test(handle)
    )
      return null;
    return "https://www.instagram.com/" + handle.toLowerCase() + "/";
  }
  return /^[\p{L}\p{N}][\p{L}\p{M}\p{N}._-]{1,28}[\p{L}\p{M}\p{N}]$/u.test(handle)
    ? "https://www.youtube.com/@" + handle
    : null;
}
